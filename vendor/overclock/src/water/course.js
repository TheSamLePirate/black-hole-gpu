// Where a river runs and how high it stands: from a place and a discharge
// down over the ground, the way water finds it.
//
//   const c = await riverCourse(ground, {from: [x, z], flow: 3})
//   c.x, c.z, c.s, c.level, c.bed, c.left, c.right, c.speed    station by station
//
// The way: water always takes the lowest place it can reach next. Downhill
// that is the bottom of the valley; in a hollow it fills it until it finds
// the lowest way out (Wilkinson and Willemsen's invasion percolation, 1983).
// Or `path` says where it goes: [x, z] all the way down, or [x, y, z] when
// whoever drew it also said how high the water stands (drawnCourse).
//
// The level: the standard step of open-channel hydraulics (Chow 1959) from
// the lower end up, through sections of the real ground: friction by
// Manning, deep behind a sill, critical over an edge, shallow and fast where
// it is steep. That is a good first guess of what the live water comes to
// (settle.js), and all that is needed far away from the eye or on a server.
//
// Only + - x / and square roots: every machine gets the same numbers.
import {pieces} from './ground.js'

const G=9.81
// x^(1/3) by Newton steps, x > 0, the same everywhere (Math.cbrt is not).
export function cubeRoot(x){
  if(!(x>0))return 0
  let y=1,k=x
  while(k>=8){k/=8;y*=2}
  while(k<1){k*=8;y*=.5}
  let r=1+(k-1)*.145                          // k in 1..8, root in 1..2
  for(let i=0;i<5;i++)r=(2*r+k/(r*r))/3
  return r*y
}
// How wide a river makes its bed (hydraulic geometry: Leopold and Maddock).
// x to the power of one fifth: depth grows with the flow to the power of
// three of them, speed with that of two.
export function fifthRoot(x){
  if(!(x>0))return 0
  let y=1,k=x
  while(k>=32){k/=32;y*=2}
  while(k<1){k*=32;y*=.5}
  let r=1+(k-1)*.04                           // k in 1..32, root in 1..2
  for(let i=0;i<7;i++){const r2=r*r;r=(4*r+k/(r2*r2))/5}
  return r*y
}
export const usualWidth=flow=>4.8*Math.sqrt(flow)

// ---------------------------------------------------------------- the way
// A heap of cells by level, then by age.
export function heap(){
  const level=[],cell=[]
  return {get size(){return level.length},
    push(l,c){
      let k=level.length;level.push(l);cell.push(c)
      while(k){const p=(k-1)>>1;if(level[p]<=l)break;level[k]=level[p];cell[k]=cell[p];k=p}
      level[k]=l;cell[k]=c
    },
    pop(){
      const top=[level[0],cell[0]],l=level.pop(),c=cell.pop(),n=level.length
      if(n){
        let k=0
        for(;;){let q=2*k+1;if(q>=n)break;if(q+1<n&&level[q+1]<level[q])q++;if(level[q]>=l)break;level[k]=level[q];cell[k]=cell[q];k=q}
        level[k]=l;cell[k]=c
      }
      return top
    }}
}

// Ground read in squares when first asked, for whoever wanders over it.
export const SIDE=32
export function groundCells(ground,cell,work=pieces(),options={}){
  const blocks=new Map()
  const g={cell,
    // Reads the squares over a box of cells.
    async need(i0,j0,i1,j1){
      for(let b=Math.floor(j0/SIDE);b<=Math.floor(j1/SIDE);b++)for(let a=Math.floor(i0/SIDE);a<=Math.floor(i1/SIDE);a++){
        const key=a+','+b
        if(!blocks.has(key))blocks.set(key,await ground.read({origin:[a*SIDE*cell,b*SIDE*cell],cell,width:SIDE,height:SIDE},work,options))
      }
    },
    has:(i,j)=>blocks.has(Math.floor(i/SIDE)+','+Math.floor(j/SIDE)),
    at(i,j){const a=Math.floor(i/SIDE),b=Math.floor(j/SIDE);return blocks.get(a+','+b)[(j-b*SIDE)*SIDE+i-a*SIDE]},
    // Between the middles of cells.
    height(x,z){
      const u=x/cell-.5,v=z/cell-.5,i=Math.floor(u),j=Math.floor(v),f=u-i,h=v-j
      return (g.at(i,j)*(1-f)+g.at(i+1,j)*f)*(1-h)+(g.at(i,j+1)*(1-f)+g.at(i+1,j+1)*f)*h
    }}
  return g
}

// Cells from the source to the end. ends(x, z, height): true where the river
// is done (another water, the edge of the world).
async function findWay(ground,{from,to,cell,close,ends,outside,longest,work,larger}){
  const g=groundCells(ground,cell,work,{larger}),W=1<<21,key=(i,j)=>(j+(1<<20))*W+i+(1<<20)
  const i0=Math.floor(from[0]/cell),j0=Math.floor(from[1]/cell),before=new Map(),q=heap(),steps=new Map()
  await g.need(i0-1,j0-1,i0+1,j0+1)
  q.push(g.at(i0,j0),key(i0,j0));before.set(key(i0,j0),null);steps.set(key(i0,j0),0)
  let last=key(i0,j0),far=0,count=0
  const source=g.at(i0,j0)
  while(q.size){
    const [low,k]=q.pop(),j=Math.floor(k/W)-(1<<20),i=k%W-(1<<20),x=(i+.5)*cell,z=(j+.5)*cell,s=steps.get(k)
    if(s>far){far=s;last=k}
    // Out of the world only where that is down: a source beside its edge
    // does not run out behind itself.
    if(outside(x,z)){if(!to&&low<source-.2){last=k;break}if(before.size>1)continue}
    if(to?Math.sqrt((x-to[0])**2+(z-to[1])**2)<close:ends(x,z,low)){last=k;break}
    if(!to&&s*cell>longest){last=k;break}
    if(++count>2e6)throw RangeError('No way down for the river from '+from+': give it a path or an end nearer by')
    await g.need(i-1,j-1,i+1,j+1)
    for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){
      const n=key(i+a,j+b)
      if(!a&&!b||before.has(n))continue
      before.set(n,k);steps.set(n,s+(a&&b?1.4142135623730951:1));q.push(g.at(i+a,j+b),n)
    }
    if(!(count&255))await work.turn()
  }
  const way=[]
  for(let k=last;k!==null;k=before.get(k))way.push([(k%W-(1<<20)+.5)*cell,(Math.floor(k/W)-(1<<20)+.5)*cell])
  way.reverse()
  way[0]=[...from];if(to)way.push([...to])
  return way
}

// Even stations along a line, rounded off over `round` metres.
export function evenly(line,step,round=0){
  let p=line
  for(let turn=0;turn<2;turn++){
    const at=[0];for(let k=1;k<p.length;k++)at.push(at[k-1]+Math.sqrt((p[k][0]-p[k-1][0])**2+(p[k][1]-p[k-1][1])**2))
    const total=at.at(-1),n=Math.max(2,Math.round(total/step)+1),out=[]
    for(let k=0,i=0;k<n;k++){
      const s=total*k/(n-1)
      while(i<p.length-2&&at[i+1]<s)i++
      const f=at[i+1]>at[i]?(s-at[i])/(at[i+1]-at[i]):0
      out.push([p[i][0]+(p[i+1][0]-p[i][0])*f,p[i][1]+(p[i+1][1]-p[i][1])*f])
    }
    if(turn||!round)return out
    // A mean over the neighbours, less at the ends, twice.
    const r=Math.max(1,Math.round(round/step));p=out
    for(let again=0;again<2;again++)p=p.map((_,k)=>{
      const m=Math.min(r,k,p.length-1-k);let x=0,z=0
      for(let q=-m;q<=m;q++){x+=p[k+q][0];z+=p[k+q][1]}
      return [x/(2*m+1),z/(2*m+1)]
    })
  }
}

// A smooth line through points: [[x, z, ...], ...] (Catmull and Rom, with
// tangents by the lengths of the pieces, so that close points beside far
// ones do not make loops). Whatever else a point says goes straight over.
export function through(points,step){
  if(points.length<3)return points
  const out=[],n=points.length,far=(a,b)=>Math.sqrt((a[0]-b[0])**2+(a[1]-b[1])**2)
  for(let k=0;k<n-1;k++){
    const a=points[k],b=points[k+1],l=far(a,b),before=k?points[k-1]:null,after=k<n-2?points[k+2]:null
    if(!(l>1e-6))continue
    // The slope at b between its neighbours a and c, in metres a metre.
    const slope=(p,q,r,i)=>{const u=far(p,q),v=far(q,r);return ((q[i]-p[i])/u*v+(r[i]-q[i])/v*u)/(u+v)}
    const at=i=>[before?slope(before,a,b,i):(b[i]-a[i])/l,after?slope(a,b,after,i):(b[i]-a[i])/l],tx=at(0),tz=at(1),m=Math.max(1,Math.ceil(l/step))
    for(let q=0;q<m;q++){
      const t=q/m,u=t*t*(3-2*t),v=t*(1-t)*(1-t)*l,w=-t*t*(1-t)*l
      const p=a.map((y,i)=>y+(b[i]-y)*t)
      p[0]=a[0]+(b[0]-a[0])*u+v*tx[0]+w*tx[1];p[1]=a[1]+(b[1]-a[1])*u+v*tz[0]+w*tz[1]
      out.push(p)
    }
  }
  out.push(points[n-1])
  return out
}
// A point of a path in any of the ways it may be given: [x, z, level, width].
const NaN_=Number.NaN
const pointOf=p=>Array.isArray(p)?p.length>2?[p[0],p[2],p[1],p[3]??NaN_]:[p[0],p[1],NaN_,NaN_]:[p.x,p.z,p.level??p.y??NaN_,p.width??NaN_]
// Whether a path says how high the water stands, all the way.
export const isDrawn=path=>!!path?.length&&path.every(p=>pointOf(p)[2]===pointOf(p)[2])

// -------------------------------------------------------------- the level
// One section across: heights every `step` metres, `mid` the lowest place
// near the line. wet(level) is what of it lies under a level.
function section(z,mid,step){
  return {bed:z[mid],
    wet(level){
      let area=0,carry=0,a=mid,b=mid
      const add=k=>{const h=level-z[k],r=cubeRoot(h);area+=h*step;carry+=h*r*r*step}
      if(level<=z[mid])return {area:0,carry:0,wide:0,left:0,right:0}
      add(mid)
      while(a>0&&z[a-1]<level)add(--a)
      while(b<z.length-1&&z[b+1]<level)add(++b)
      return {area,carry,wide:(b-a+1)*step,left:(mid-a+.5)*step,right:(b-mid+.5)*step,open:a===0||b===z.length-1}
    }}
}
const between=(f,lo,hi)=>{for(let k=0;k<34;k++){const m=.5*(lo+hi);if(f(m))hi=m;else lo=m}return hi}
// A bed like a bowl is two thirds as deep on average as in the middle, and
// measured here by its mean. What it carries at a width, a depth and a
// slope, times its roughness; and how deep it runs with a flow.
const carries=(w,d,s)=>{const r=cubeRoot(d);return w*d*r*r*Math.sqrt(s)}
const runs=(flow,w,s,rough)=>between(d=>carries(w,d,s)>=flow*rough,0,4+4*cubeRoot(flow))

// A river as somebody drew it, with the level of its water: path [[x, y, z],
// ...]. Its ground is not asked for anything, so it can be as long as the
// world. How fast it runs follows from its width, depth, fall and flow by
// Manning; flow or depth may be left out. What comes of it as well is how
// rough the bed must be for the live water to stand that high (`rough`,
// station by station): a drawn level holds whether the river is lazy or
// steep, as far as water can do it. Where it cannot, on a slide of rock, it
// lies lower and runs faster.
export const ROUGHEST=.11,SMOOTHEST=.028
export function drawnCourse({path,flow=null,width=null,depth=null,rough=.045}){
  if(!(flow>0)&&!(depth>0))throw RangeError('A river that is drawn needs a flow (cubic metres a second) or a depth')
  const points=path.map(pointOf),usual=width??(flow>0?usualWidth(flow):12*depth)
  for(const p of points)if(!(p[3]>0))p[3]=usual
  const mean=points.reduce((a,p)=>a+p[3],0)/points.length,step=Math.min(8,Math.max(1,mean/5))
  const line=even(through(points,step),step),n=line.length,list=()=>new Float64Array(n)
  const out={drawn:true,flow,width:mean,step:0,n,x:list(),z:list(),s:list(),tx:list(),tz:list(),bed:list(),level:list(),left:list(),right:list(),speed:list(),depth:list(),rough:list(),fall:list()}
  for(let k=0;k<n;k++){
    const a=line[Math.max(0,k-1)],b=line[Math.min(n-1,k+1)],l=Math.sqrt((b[0]-a[0])**2+(b[1]-a[1])**2)||1
    out.x[k]=line[k][0];out.z[k]=line[k][1];out.tx[k]=(b[0]-a[0])/l;out.tz[k]=(b[1]-a[1])/l
    out.level[k]=line[k][2];out.left[k]=out.right[k]=line[k][3]/2
    if(k)out.s[k]=out.s[k-1]+Math.sqrt((line[k][0]-line[k-1][0])**2+(line[k][1]-line[k-1][1])**2)
  }
  out.step=out.s[n-1]/(n-1)
  // How steep it is, over the length that water needs to notice.
  const reach=Math.max(1,Math.round(1.2*mean/out.step)),fall=out.fall
  for(let k=0;k<n;k++){const a=Math.max(0,k-reach),b=Math.min(n-1,k+reach);fall[k]=Math.max(0,(out.level[a]-out.level[b])/Math.max(out.s[b]-out.s[a],1e-6))}
  const sloped=Array.from(fall).filter(v=>v>2e-4).sort((a,b)=>a-b),usualFall=sloped.length?sloped[sloped.length>>1]:1e-3
  if(!(flow>0)){
    const all=[]
    for(let k=0;k<n;k++)if(fall[k]>2e-4)all.push(carries(line[k][3],depth*2/3,fall[k])/rough)
    all.sort((a,b)=>a-b)
    // (No more than its tight reaches can carry without racing.)
    flow=out.flow=all.length?all[Math.floor(.2*all.length)]:mean*depth*2/3*.3
  }
  // (Fast where it is steep, and so it was when it dug its bed.)
  for(let k=0;k<n;k++){
    const w=line[k][3],s=Math.max(fall[k],1e-6),mine=depth>0?depth*2/3:runs(flow,w,Math.max(fall[k],.25*usualFall),rough)
    const needs=carries(w,mine,s)/flow,given=Math.min(ROUGHEST,Math.max(SMOOTHEST,needs)),d=needs>ROUGHEST?runs(flow,w,s,ROUGHEST):mine
    out.rough[k]=given;out.depth[k]=d;out.bed[k]=out.level[k]-1.5*mine;out.level[k]-=1.5*(mine-d);out.speed[k]=flow/(w*d)
  }
  return out
}
// Where a bank is lower than the water as it was drawn, the bed is less rough
// and the water faster and lower, within reason. bank: metres it may stand to.
export function underBank(c,k,bank){
  const least=Math.min(c.rough[k],.06),want=(bank-c.bed[k])/1.5
  if(c.depth[k]<=want||least>=c.rough[k])return
  const w=c.left[k]+c.right[k],s=Math.max(c.fall[k],1e-6),rough=Math.max(least,want>0?carries(w,want,s)/c.flow:0),d=runs(c.flow,w,s,rough)
  c.level[k]-=1.5*(c.depth[k]-d);c.depth[k]=d;c.rough[k]=rough;c.speed[k]=c.flow/(w*d)
}
// Points along a line at even distances, with whatever they say.
function even(p,step){
  const at=[0];for(let k=1;k<p.length;k++)at.push(at[k-1]+Math.sqrt((p[k][0]-p[k-1][0])**2+(p[k][1]-p[k-1][1])**2))
  const total=at.at(-1),n=Math.max(3,Math.round(total/step)+1),out=[]
  if(!(total>0))throw RangeError('The path of a river needs two places')
  for(let k=0,i=0;k<n;k++){
    const s=total*k/(n-1)
    while(i<p.length-2&&at[i+1]<s)i++
    const f=at[i+1]>at[i]?(s-at[i])/(at[i+1]-at[i]):0
    out.push(p[i].map((y,q)=>y+(p[i+1][q]-y)*f))
  }
  return out
}
// A piece of a course, from one station to another.
export function partOf(c,a,b){
  const out={...c,n:b-a+1}
  for(const [name,list] of Object.entries(c))if(ArrayBuffer.isView(list))out[name]=list.slice(a,b+1)
  const s0=out.s[0];for(let k=0;k<out.n;k++)out.s[k]-=s0
  return out
}

// from: [x, z] of the source (or of where the river enters the world).
// flow: cubic metres a second. to: [x, z] of the end, or path: [[x, z], ...]
// all the way. ends(x, z, height), longest: where it stops without either.
// level: of the water it runs into, or null (it runs on), or a function of
// {x, z, bed} of its end that says so. width: metres, if not what such a
// river usually has. outside(x, z): true beyond the edge of the world.
export async function riverCourse(ground,{from,flow,to=null,path=null,width=usualWidth(flow),ends=()=>false,outside=()=>false,longest=1200,level=null,work=pieces(),rough=.056,uneven=1.2,eddies=.4}){
  if(!(flow>0))throw RangeError('A river needs a flow in cubic metres a second')
  const cell=Math.min(8,Math.max(.5,2**Math.round(Math.log2(width/4))))
  const way=path?through(path.map(p=>pointOf(p).slice(0,2)),cell):await findWay(ground,{from,to,cell,close:Math.max(1.5*cell,.6*width),ends,outside,longest,work,larger:width})
  const step=Math.max(cell,width/5),line=evenly(way,step,path?0:width*.8),n=line.length
  // Sections of the ground at right angles to the way.
  const across=Math.min(2,Math.max(.25,width/20)),half=Math.ceil(Math.max(2.6*width,10)/across),g=groundCells(ground,across,work,{larger:width*.6})
  const out={flow,width,step:0,n,x:new Float64Array(n),z:new Float64Array(n),s:new Float64Array(n),tx:new Float64Array(n),tz:new Float64Array(n),
    bed:new Float64Array(n),level:new Float64Array(n),left:new Float64Array(n),right:new Float64Array(n),speed:new Float64Array(n),depth:new Float64Array(n)}
  const sections=[]
  for(let k=0;k<n;k++){
    const a=line[Math.max(0,k-1)],b=line[Math.min(n-1,k+1)],l=Math.sqrt((b[0]-a[0])**2+(b[1]-a[1])**2)||1
    out.x[k]=line[k][0];out.z[k]=line[k][1];out.tx[k]=(b[0]-a[0])/l;out.tz[k]=(b[1]-a[1])/l
    if(k)out.s[k]=out.s[k-1]+Math.sqrt((line[k][0]-line[k-1][0])**2+(line[k][1]-line[k-1][1])**2)
    // To the left of the way is -, seen downstream: (tz, -tx) points left.
    const nx=-out.tz[k],nz=out.tx[k],i0=Math.floor((out.x[k]-half*across)/across)-2,j0=Math.floor((out.z[k]-half*across)/across)-2
    await g.need(i0,j0,i0+2*half+5,j0+2*half+5)
    const z=new Float64Array(2*half+1)
    for(let q=-half;q<=half;q++)z[q+half]=g.height(out.x[k]+nx*q*across,out.z[k]+nz*q*across)
    let mid=half
    const reach=Math.round(.6*width/across)
    for(let q=-reach;q<=reach;q++)if(z[half+q]<z[mid]-1e-9)mid=half+q
    const s=section(z,mid,across);s.shift=(mid-half)*across;sections.push(s);out.bed[k]=s.bed
    await work.turn()
  }
  out.step=out.s[n-1]/(n-1)
  // Critical: the least energy with which this much water gets through.
  const critical=sections.map(s=>between(l=>{const w=s.wet(l);return w.area*w.area*w.area*G>=uneven*flow*flow*w.wide},s.bed,s.bed+3+2*cubeRoot(flow)))
  const energy=(k,l)=>{const w=sections[k].wet(l),v=flow/Math.max(w.area,1e-9),fast=uneven*v*v/(2*G);return {head:l+fast,fast,loss:(flow*rough/Math.max(w.carry,1e-9))**2}}
  // Where the bed falls fast the water runs shallower than critical.
  const reach=Math.max(1,Math.round(1.2*width/out.step))
  const normal=k=>{
    const a=Math.max(0,k-reach),b=Math.min(n-1,k+reach),fall=Math.max((out.bed[a]-out.bed[b])/Math.max(out.s[b]-out.s[a],1e-6),1e-5),root=Math.sqrt(fall)
    return between(l=>sections[k].wet(l).carry*root>=flow*rough,sections[k].bed,sections[k].bed+4+4*cubeRoot(flow))
  }
  const l=out.level
  const below=typeof level==='function'?level({x:out.x[n-1],z:out.z[n-1],bed:out.bed[n-1]}):level
  l[n-1]=below===null?normal(n-1):Math.max(below,critical[n-1])
  let control=l[n-1]
  for(let k=n-2;k>=0;k--){
    const ds=out.s[k+1]-out.s[k],down=energy(k+1,control),need=down.head+.5*ds*down.loss
    // (Water that slows down behind a narrow place loses part of its speed
    // in eddies.)
    const short=x=>{const e=energy(k,x);return e.head-.5*ds*e.loss-eddies*Math.max(0,e.fast-down.fast)>=need}
    if(short(critical[k])){
      // Nothing below holds it back here.
      control=critical[k];l[k]=Math.min(critical[k],normal(k))
    }else l[k]=control=between(short,critical[k],Math.max(critical[k],need)+.5+.1*ds)
  }
  for(let k=0;k<n;k++){
    const w=sections[k].wet(l[k]),s=sections[k].shift
    out.left[k]=w.left-s;out.right[k]=w.right+s;out.speed[k]=flow/Math.max(w.area,1e-6);out.depth[k]=w.area/Math.max(w.wide,1e-6)
  }
  return out
}

// ------------------------------------------------------ onto a grid of cells
// Which station every cell of an area belongs to: {s, off} as arrays, s < 0
// where the river is farther than its banks plus `margin` metres.
export function alongCourse(c,{origin:[x0,z0],cell,width:w,height:h},{margin=0,s0=-Infinity,s1=Infinity}={}){
  const s=new Float32Array(w*h).fill(-1),off=new Float32Array(w*h).fill(1e9)
  for(let k=0;k<c.n-1;k++){
    if(c.s[k+1]<s0||c.s[k]>s1)continue
    const left=Math.max(c.left[k],c.left[k+1])+margin,right=Math.max(c.right[k],c.right[k+1])+margin,r=Math.max(left,right)+cell
    const ax=c.x[k],az=c.z[k],bx=c.x[k+1],bz=c.z[k+1],dx=bx-ax,dz=bz-az,l2=dx*dx+dz*dz,l=Math.sqrt(l2)
    const i0=Math.max(0,Math.floor((Math.min(ax,bx)-r-x0)/cell)),i1=Math.min(w-1,Math.ceil((Math.max(ax,bx)+r-x0)/cell))
    const j0=Math.max(0,Math.floor((Math.min(az,bz)-r-z0)/cell)),j1=Math.min(h-1,Math.ceil((Math.max(az,bz)+r-z0)/cell))
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const px=x0+(i+.5)*cell-ax,pz=z0+(j+.5)*cell-az,t=(px*dx+pz*dz)/l2,f=t<0?0:t>1?1:t
      const ex=px-f*dx,ez=pz-f*dz,d=Math.sqrt(ex*ex+ez*ez),side=(dx*pz-dz*px)/l
      // (Past the ends of the river only as far as it is wide.)
      if(d>(side<0?left:right))continue
      const o=j*w+i
      if(d<Math.abs(off[o])){off[o]=side<0?-d:d;s[o]=c.s[k]+f*l}
    }
  }
  return {s,off}
}

// The station before s metres along the course.
function before(c,s){
  let k=Math.min(c.n-2,Math.max(0,Math.floor(s/c.step)))
  while(k>0&&s<c.s[k])k--
  while(k<c.n-2&&s>c.s[k+1])k++
  return k
}
const between_=(c,list,s,k)=>list[k]+(list[k+1]-list[k])*Math.min(1,Math.max(0,(s-c.s[k])/Math.max(c.s[k+1]-c.s[k],1e-9)))
// The value of a list of the course at s metres along it.
export const courseAt=(c,list,s)=>between_(c,list,s,before(c,s))
// The level of the water there, over ground `bed`. Where it falls steeper than
// water can follow it stands nowhere half-way down: low ground is under the
// water at the foot, and higher up a thin sheet runs over the rock. (That is
// where the river comes down; beside it, sheet=false, half-way up is dry.)
export function courseLevel(c,s,bed,sheet=true){
  const k=before(c,s),a=c.level[k],b=c.level[k+1]
  if(a-b>.5&&a-b>.9*(c.s[k+1]-c.s[k]))return bed<b?b:!sheet&&bed<a-Math.max(.5,1.5*c.depth[k])?-Infinity:Math.max(b,Math.min(a,bed+c.depth[k]))
  return between_(c,c.level,s,k)
}
