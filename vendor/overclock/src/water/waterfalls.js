// The waterfalls of the rivers in a plan: where they are, how high, how wide,
// and how much comes down. A game reads them for its sounds:
//
//   plan.falls     [{river, at: [x, y, z], towards: [x, z], height, width, flow}, ...]
//
// The drawing takes from them those that are too far away for the water there
// to be followed cell by cell (falls.js). For that each has `strips`, in the
// form that falls-wgsl.js describes: column by column where the water leaves
// the rock, and how it comes down.
//
// Where the course of a river drops within a station or two, the finest ground
// is asked. From the river above, water spreads at its level over all lower
// ground beside it, but not over an edge it cannot follow: those edges are the
// lip, on both sides of a rock that stands in it and in every other gap it
// finds. Of the flow each piece of the lip takes as much as a sill at its
// height would; from there it flies as it must, slides over rock in its way,
// and falls again from a ledge it lands on.
//
// No Three, no GPU, no clock.
import {pieces} from './ground.js'
import {courseAt} from './course.js'

const G=9.81,STEP=.02
// Rows of a column, and numbers of four to a strip (falls-wgsl.js). Beyond the
// live water the first LEAD rows lie on the river before the lip, and times
// count from LIP seconds before the water passes it.
export const FALL_ROWS=16,FALL_STRIDE=2*(FALL_ROWS+2),FALL_LEAD=3,FALL_LIP=.08
// Where those rows lie: 1 at the far end, 0 at the lip.
export const LEAD_AT=[1,.6,.25]
// metres: the least that a river has to drop; an edge over half a metre; a
// ledge up to so wide belongs to one fall. And how many ledges wider than that.
const LEAST=.5,EDGE=.45,SHORT=2.5,LEDGES=6
const smooth=(a,b,v)=>{const t=Math.min(1,Math.max(0,(v-a)/(b-a)));return t*t*(3-2*t)}

// Where a course drops: the stations just above and just below. (A station can
// lie half-way down: what still falls half as steeply belongs to it.)
function* drops(c){
  const falls=(q,least,part)=>q>=0&&q<c.n-1&&c.level[q]-c.level[q+1]>Math.max(least,part*(c.drawn?.9:.3)*(c.s[q+1]-c.s[q]))
  for(let k=0,last=0;k<c.n-1;k++){
    if(!falls(k,LEAST,1))continue
    let a=k,b=k+1
    while(a>last&&k-a<3&&falls(a-1,.2,.4))a--
    while(falls(b,LEAST,1))b++
    for(let n=0;n<3&&falls(b,.2,.4);n++)b++
    yield [a,b]
    k=b-1;last=b
  }
}

// The rows of neighbouring columns (x y z, time) for the paths they take. The
// same shares of the way for all of them, or the strips between them would
// twist; and of all shares those at which so few points follow the stairs,
// ledges and bends of the paths best. The time is one that neighbours agree
// on: where rocks hold one of them up longer than the next, the water between
// would shear.
const PARTS=64
function laidOut(ways){
  const rows=FALL_ROWS-FALL_LEAD,even=ways.map(({path})=>{
    // (The way: what it has fallen, and a quarter of what it went along.)
    const way=[0],[x0,,z0]=path[0]
    for(let k=1;k<path.length;k++){const [x,y,z]=path[k],[u,v,w]=path[k-1];way.push(way[k-1]+Math.max(v-y,0)+.25*Math.sqrt((x-u)**2+(z-w)**2))}
    return Array.from({length:PARTS+1},(_,q)=>{
      const s=way[way.length-1]*q/PARTS
      let a=0,b=way.length-1
      while(b-a>1){const m=(a+b)>>1;if(way[m]<=s)a=m;else b=m}
      const f=Math.min(1,Math.max(0,(s-way[a])/Math.max(way[b]-way[a],1e-9))),A=path[a],B=path[b],mix=k=>A[k]+(B[k]-A[k])*f
      const x=mix(0),z=mix(2)
      return {x,y:mix(1),z,run:Math.sqrt((x-x0)**2+(z-z0)**2),time:A[3]%100+(B[3]%100-A[3]%100)*f,rock:(f<.5?A:B)[3]>99?100:0}
    })
  })
  // How far the paths leave the straight line from one share to another. (Rock
  // that comes through is worse than water that stands off it a little.)
  const some=even.filter((_,k)=>k%Math.ceil(even.length/8)===0),off=new Float64Array((PARTS+1)**2)
  for(const p of some)for(let a=0;a<PARTS;a++)for(let b=a+2;b<=PARTS;b++){
    let most=0
    for(let k=a+1;k<b;k++){
      const f=(k-a)/(b-a),dy=p[k].y-p[a].y-(p[b].y-p[a].y)*f,dr=p[k].run-p[a].run-(p[b].run-p[a].run)*f,dt=p[k].time-p[a].time-(p[b].time-p[a].time)*f
      most=Math.max(most,(dy>0?4*dy*dy:dy*dy)+dr*dr+dt*dt)
    }
    off[a*(PARTS+1)+b]+=most
  }
  let best=new Float64Array(PARTS+1).fill(Infinity)
  const back=[]
  best[0]=0
  for(let r=1;r<rows;r++){
    const next=new Float64Array(PARTS+1).fill(Infinity),from=new Int32Array(PARTS+1)
    for(let b=r;b<=PARTS;b++)for(let a=r-1;a<b;a++){const v=best[a]+off[a*(PARTS+1)+b];if(v<next[b]){next[b]=v;from[b]=a}}
    back.push(from);best=next
  }
  const at=[PARTS]
  for(let r=rows-2;r>=0;r--)at.unshift(back[r][at[0]])
  return even.map((p,j)=>at.map(q=>{
    let time=0,sum=0
    for(let k=Math.max(0,j-3);k<=Math.min(even.length-1,j+3);k++){const w=1-Math.abs(k-j)/4;time+=w*even[k][q].time;sum+=w}
    return [p[q].x,p[q].y,p[q].z,time/sum+p[q].rock]
  }))
}

// One fall on the finest ground, or null when the water only runs down a
// slope there.
async function trace(river,a,b,ground,work){
  const c=river.course,from=Math.max(0,a-1),to=Math.min(c.n-1,b+1),l=Math.sqrt((c.x[to]-c.x[from])**2+(c.z[to]-c.z[from])**2)||1
  const tx=(c.x[to]-c.x[from])/l,tz=(c.z[to]-c.z[from])/l,x0=c.x[a],z0=c.z[a],head=c.level[a],below=c.level[b],drop=head-below
  let left=0,right=0
  for(let k=a;k<=b;k++){left=Math.max(left,c.left[k]);right=Math.max(right,c.right[k])}
  // (The rest of it may go beside rocks that the course knows nothing of.)
  const more=Math.min(40,1.2*(left+right)+4);left+=more;right+=more
  // (It flies about as far as it falls for some metres; down a stair of rock it
  // goes as far as that stair.)
  const back=(a>0?c.s[a]-c.s[a-1]:0)+1.5,far=c.s[b]-c.s[a]+Math.max(3*Math.sqrt(2*drop/G),1.2*drop)+4,cell=Math.min(1,Math.max(.25,(left+right)/192,far/128))
  const box=[1e18,1e18,-1e18,-1e18]
  for(const s of [-back,far])for(const o of [-left,right]){
    const x=x0+tx*s-tz*o,z=z0+tz*s+tx*o
    box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],z);box[2]=Math.max(box[2],x);box[3]=Math.max(box[3],z)
  }
  const ox=(Math.floor(box[0]/cell)-2)*cell,oz=(Math.floor(box[1]/cell)-2)*cell,n=Math.ceil((box[2]-ox)/cell)+3,m=Math.ceil((box[3]-oz)/cell)+3
  const bed=await ground.read({origin:[ox,oz],cell,width:n,height:m},work)
  const height=(x,z)=>{
    const u=Math.min(n-1.001,Math.max(0,(x-ox)/cell-.5)),v=Math.min(m-1.001,Math.max(0,(z-oz)/cell-.5)),i=Math.floor(u),j=Math.floor(v),f=u-i,g=v-j,k=j*n+i
    return (bed[k]*(1-f)+bed[k+1]*f)*(1-g)+(bed[k+n]*(1-f)+bed[k+n+1]*f)*g
  }
  // Under water from above: spread from the middle of the river just before
  // the drop. It stops where the ground falls away.
  const wet=new Uint8Array(n*m),open=[],look=Math.max(1,Math.round(.5/cell)),steep=Math.max(EDGE,.9*look*cell)
  const near=(x,z)=>{const i=Math.floor((x-ox)/cell),j=Math.floor((z-oz)/cell);return i<look||j<look||i>=n-look||j>=m-look?-1:j*n+i}
  const reach=k=>{if(k>=0&&!wet[k]&&bed[k]<head){wet[k]=1;open.push(k)}}
  for(let s=-back;s<=0;s+=cell)reach(near(x0+tx*s,z0+tz*s))
  while(open.length){
    const k=open.pop(),i=k%n,j=(k-i)/n
    if(i<look||j<look||i>=n-look||j>=m-look)continue
    for(const e of [1,-1,n,-n])if(bed[k]-bed[k+look*e]<=steep)reach(k+e)
  }
  await work.turn()
  // What a drop meets on its way down: rock, or the water below.
  const floor=(x,z)=>Math.max(height(x,z),below)
  const w=Math.max(.5,(left+right)/64),columns=Math.max(1,Math.round((left+right)/w)),wide=(left+right)/columns
  // The first edge of each column, and what goes over it.
  const lips=[]
  for(let j=0;j<=columns;j++){
    const o=-left+j*wide,x=x0-tz*o,z=z0+tx*o
    let lip=null
    for(let s=-back;s<far&&!lip;s+=.25){
      const k=near(x+tx*s,z+tz*s)
      if(k<0||!wet[k])continue
      const h=height(x+tx*s,z+tz*s)
      if(h>=head||h-height(x+tx*(s+look*cell),z+tz*(s+look*cell))<=steep)continue
      let e=s
      for(let q=1;q<4&&height(x+tx*(s+.125*q),z+tz*(s+.125*q))>h-.12;q++)e=s+.125*q
      lip={x,z,s:e,h}
    }
    lips.push(lip)
  }
  // It stands above its lip as high as it takes for all of it to go over, as
  // over a broad sill (1.7 m2/s for a metre of water): a station of its course
  // may lie some way before the lip, and higher.
  const over=y=>lips.reduce((all,l)=>all+(l&&l.h<y?(y-l.h)**1.5*wide:0),0)
  let low=Math.min(...lips.map(l=>l?l.h:Infinity)),top=head
  if(!(low<head))return null
  if(1.7*over(top)>c.flow)for(let k=0;k<24;k++){const y=.5*(low+top);if(1.7*over(y)>c.flow)top=y;else low=y}
  const share=over(top)
  if(!(share>0))return null
  // Down from there, from ledge to ledge.
  const all=[]
  for(const first of lips){
    const ways=[]
    for(let lip=first&&first.h<top?{...first,q:c.flow*(top-first.h)**1.5/share}:null;lip&&ways.length<LEDGES;){
      const {x:bx,z:bz,q}=lip,deep=Math.max(.02,.715*Math.cbrt(q*q/G)),v0=Math.max(.8,Math.min(q/deep,4)),y0=lip.h+deep,from=lip.s
      let x=bx+tx*from,z=bz+tz*from,y=y0,vx=tx*v0,vz=tz*v0,vy=0,time=FALL_LIP
      const path=[[x,y,z,time]]
      for(lip=null;path.length<2000;){
        for(let end=false,k=0;k<1200&&!end;k++){
          vy-=G*STEP*(1-Math.min(vy*vy/210,1));time+=STEP
          const qx=x+vx*STEP,qz=z+vz*STEP,qy=y+vy*STEP,g=floor(qx,qz)
          let rock=0
          if(qy>g)y=qy
          else{
            const r=Math.sqrt(vx*vx+vz*vz),ahead=floor(qx+vx/r*.625,qz+vz/r*.625),on=Math.min(g,y)
            if(g-ahead<.375)end=true
            else{vy=Math.max(.4*vy,(on-y)/STEP);rock=100}
            y=on
          }
          x=qx;z=qz;path.push([x,y,z,time+rock])
        }
        if(y<=below+LEAST){
          // (Off the last stone it runs on into the water below.)
          for(let s=(x-bx)*tx+(z-bz)*tz,end=s+SHORT;y>below+.05&&s<end;){
            s+=.8*STEP*2;time+=STEP;x=bx+tx*s;z=bz+tz*s;y=Math.min(y,Math.max(height(x,z)+.03,below));path.push([x,y,z,time+(y>below?100:0)])
          }
          break
        }
        // It landed on a ledge: on to the next edge, if nothing stands before it.
        const land=(x-bx)*tx+(z-bz)*tz
        let next=null
        for(let s=land;s<far&&!next;s+=.25){
          const h=height(bx+tx*s,bz+tz*s)
          if(h>y+.3)break
          if(h-height(bx+tx*(s+.5),bz+tz*(s+.5))>EDGE)next={x:bx,z:bz,s,h,q}
        }
        if(!next)break
        if(next.s-land>SHORT){lip=next;break}
        const steps=Math.ceil((next.s-land)/(1.6*STEP)),up=y
        for(let k=1;k<=steps;k++){
          const s=land+(next.s-land)*k/steps
          time+=STEP;x=bx+tx*s;z=bz+tz*s;y=Math.max(height(x,z)+.04,up+(next.h+.04-up)*k/steps);path.push([x,y,z,time+100])
        }
        vx=1.6*tx;vz=1.6*tz;vy=0
      }
      ways.push({s:from,y:y0,q,speed:v0,path,fall:y0-y,run:Math.sqrt((x-path[0][0])**2+(z-path[0][2])**2)})
    }
    all.push(ways)
    await work.turn()
  }
  const strips=[],leads=[],feet=[],mists=[],white=c.white[Math.max(0,a-1)]??0
  let width=0,sum=0,ax=0,ay=0,az=0
  for(let d=0;d<LEDGES;d++){
    const pair=j=>{const A=all[j]?.[d],B=all[j+1]?.[d];return !!A&&!!B&&Math.abs(A.y-B.y)<.6+.3*wide&&Math.abs(A.s-B.s)<2*wide+1&&Math.min(A.fall,B.fall)>.3}
    let laid=[],since=0
    for(let j=0;j<columns;j++){
      if(!pair(j))continue
      if(j===0||!pair(j-1)){
        let end=j+1
        while(end<columns&&pair(end))end++
        since=j;laid=laidOut(all.slice(j,end+1).map(ways=>ways[d]))
        await work.turn()
      }
      let before=0,after=0
      while(before<4&&pair(j-before-1))before++
      while(after<4&&pair(j+after+1))after++
      const A=all[j][d],B=all[j+1][d],fall=.5*(A.fall+B.fall),part=smooth(.3,.45,fall)*smooth(.35,.7,fall/Math.max(.5*(A.run+B.run),.01))
      if(!(part>0))continue
      const out=new Float32Array(4*FALL_STRIDE)
      // (Metres to the lip's end, whichever is nearer: neighbours agree on it.)
      for(const [side,L,o,free] of [[0,A,j,Math.min(before,after+1)],[1,B,j+1,Math.min(before+1,after)]]){
        const at=side*4*(FALL_ROWS+2)
        for(let r=0;r<FALL_LEAD;r++)out.set([L.path[0][0],L.path[0][1],L.path[0][2],r===2?Math.atan2(tx,-tz):0],at+4*r)
        laid[o-since].forEach((p,r)=>out.set(p,at+4*(FALL_LEAD+r)))
        const last=L.path[L.path.length-1]
        // (What came down from a ledge is white already.)
        out.set([L.q,L.y,d?1.4:white,L.y-last[1],o*wide+.35*L.y,Math.min(1,free*wide),L.speed,part],at+4*FALL_ROWS)
      }
      strips.push(out)
      leads.push(d?-1:c.s[a]+A.s,-left+j*wide,d?-1:c.s[a]+B.s,-left+(j+1)*wide)
      const e=A.path[A.path.length-1],f=B.path[B.path.length-1]
      if(Math.max(e[1],f[1])<=below+LEAST){
        const q=.5*(A.q+B.q)*part,last=mists[mists.length-1]
        feet.push(.5*(e[0]+f[0]),.5*(e[2]+f[2]),3.2*Math.sqrt(.5*(A.q+B.q)*fall)*part)
        // (Neighbours throw up one cloud of it.)
        if(last&&Math.sqrt((last.to[0]-e[0])**2+(last.to[1]-e[2])**2)<1.5+wide){last.to=[f[0],f[2]];last.power+=G*q*fall*wide;last.wide+=wide;last.fallen=Math.max(last.fallen,fall)}
        else mists.push({from:[e[0],e[2]],to:[f[0],f[2]],power:G*q*fall*wide,wide,fallen:fall})
      }
      if(d===0){
        const [x,y,z]=A.path[0],[u,v,t]=B.path[0],q=.5*(A.q+B.q)*wide
        width+=wide;ax+=.5*(x+u)*q;ay+=.5*(y+v)*q;az+=.5*(z+t)*q;sum+=q
      }
    }
  }
  if(!width)return null
  const data=new Float32Array(strips.length*4*FALL_STRIDE),place=[1e18,1e18,-1e18,-1e18]
  for(const s of strips)for(const side of [0,1])for(let r=FALL_LEAD;r<FALL_ROWS;r++){
    const k=4*(side*(FALL_ROWS+2)+r)
    for(const q of [0,1]){place[q]=Math.min(place[q],s[k+2*q]-1);place[q+2]=Math.max(place[q+2],s[k+2*q]+1)}
  }
  strips.forEach((s,k)=>data.set(s,k*4*FALL_STRIDE))
  return {river,at:[ax/sum,ay/sum,az/sum],towards:[tx,tz],height:ay/sum-below,width,flow:c.flow,strips:data,count:strips.length,leads,station:a,feet,
    // The ground it comes down over, with a metre around it: x z to x z.
    place,
    // Where it hangs in mist (mist.js): between which places, and with how much
    // power the water comes down there, kW for each metre, and from how high.
    mists:mists.map(({from,to,power,wide,fallen})=>({from,to,power:power/wide,fallen,level:below}))}
}

// White water where they come down, in the foam of a region (liquid-stack.js):
// as wide around each foot as the power of what lands there makes it, farther
// down the stream than to the sides, and ragged (uneven(u, v, key): 0 to 1).
export function plunge(falls,r,uneven){
  const {width:n,height:m,cell,origin:[ox,oz]}=r
  for(const f of falls){
    const [tx,tz]=f.towards,level=1000*(f.at[1]-f.height)
    for(let q=0;q<f.feet.length;q+=3){
      const [x,z,R]=f.feet.slice(q,q+3),far=1.9*R+cell
      const i0=Math.max(0,Math.floor((x-far-ox)/cell)),i1=Math.min(n-1,Math.floor((x+far-ox)/cell)),j0=Math.max(0,Math.floor((z-far-oz)/cell)),j1=Math.min(m-1,Math.floor((z+far-oz)/cell))
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const k=j*n+i
        if(!(r.depth[k]>0)||Math.abs(r.bed[k]+r.depth[k]-level)>800)continue
        const a=ox+(i+.5)*cell,b=oz+(j+.5)*cell,u=(a-x)*tx+(b-z)*tz,v=(b-z)*tx-(a-x)*tz,w=u>0?u/1.5:u
        const e=Math.sqrt(w*w+v*v)*(.75+.5*uneven(a/(.35*R+.3),b/(.35*R+.3),7))
        const white=(1-smooth(.35*R,R+.5*cell,e))*Math.min(1,R/(.7*cell))
        if(255*white>r.foam[k])r.foam[k]=Math.round(255*white)
      }
    }
  }
}

// Which wet cells of a region lie half-way down a fall, below its lip and
// above where its strips come down: the list `falling` (resting-water.js).
// From afar the strips show that water, and a mesh of wide squares would hang
// it before the rock.
export function halfway(falls,r){
  const {width:n,height:m,cell,origin:[ox,oz]}=r,beside=Math.max(1,.6*cell)
  for(const f of falls){
    const [tx,tz]=f.towards,S=4*FALL_STRIDE,end=4*(FALL_ROWS-1),side=4*(FALL_ROWS+2),lip=4*FALL_LEAD
    if(f.place[2]+beside<ox||f.place[0]-beside>ox+n*cell||f.place[3]+beside<oz||f.place[1]-beside>oz+m*cell)continue
    for(let k=0;k<f.count;k++){
      const s=f.strips.subarray(k*S,k*S+S)
      // (Where it only runs down more than it falls the surface shows it too.)
      if(s[4*(FALL_ROWS+1)+3]<.95)continue
      const x=s[lip],z=s[lip+2],along=(a,b)=>(a-x)*tx+(b-z)*tz,wide=(s[side+lip+2]-z)*tx-(s[side+lip]-x)*tz
      const first=Math.min(0,along(s[side+lip],s[side+lip+2])),last=Math.max(along(s[end],s[end+2]),along(s[side+end],s[side+end+2]))+beside
      const high=1000*Math.min(s[lip+1],s[side+lip+1])-300,low=1000*Math.max(s[end+1],s[side+end+1])+300
      const box=[1e18,1e18,-1e18,-1e18]
      for(const u of [first,last])for(const v of [-beside,wide+beside]){const a=x+tx*u-tz*v,b=z+tz*u+tx*v;box[0]=Math.min(box[0],a);box[1]=Math.min(box[1],b);box[2]=Math.max(box[2],a);box[3]=Math.max(box[3],b)}
      const i0=Math.max(0,Math.floor((box[0]-ox)/cell)),i1=Math.min(n-1,Math.floor((box[2]-ox)/cell)),j0=Math.max(0,Math.floor((box[1]-oz)/cell)),j1=Math.min(m-1,Math.floor((box[3]-oz)/cell))
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const o=j*n+i,y=r.bed[o]+r.depth[o]
        if(!(r.depth[o]>0)||y>high||y<low)continue
        const a=ox+(i+.5)*cell,b=oz+(j+.5)*cell,u=along(a,b),v=(b-z)*tx-(a-x)*tz
        if(u>=first&&u<=last&&v>=-beside&&v<=wide+beside)(r.falling??=new Uint8Array(n*m))[o]=1
      }
    }
    splashed(f,r)
  }
}
// What it spills to its sides stands on ledges beside it, a few cells here and
// there: that is part of the fall as well, unless there is room for a pool.
function splashed(f,r){
  const {width:n,height:m,cell,origin:[ox,oz]}=r,high=1000*f.at[1]-300,low=1000*(f.at[1]-f.height)+500,few=8/cell/cell,by=4
  const i0=Math.max(1,Math.floor((f.place[0]-by-ox)/cell)),i1=Math.min(n-2,Math.floor((f.place[2]+by-ox)/cell)),j0=Math.max(1,Math.floor((f.place[1]-by-oz)/cell)),j1=Math.min(m-2,Math.floor((f.place[3]+by-oz)/cell))
  const y=o=>r.bed[o]+r.depth[o],some=o=>r.depth[o]>0&&y(o)<high&&y(o)>low,seen=new Set()
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
    if(seen.has(j*n+i)||!some(j*n+i)||r.falling?.[j*n+i])continue
    const all=[j*n+i];let ends=false
    seen.add(all[0])
    for(let a=0;a<all.length;a++){
      const c=all[a],u=c%n
      // (Where the region ends it may go on.)
      if(u<1||u>n-2||c<n||c>=n*(m-1)){ends=true;continue}
      for(const o of [c-1,c+1,c-n,c+n])if(!seen.has(o)&&some(o)&&Math.abs(y(o)-y(c))<100){seen.add(o);all.push(o)}
    }
    if(!ends&&all.length<=few)for(const c of all)(r.falling??=new Uint8Array(n*m))[c]=1
  }
}

// The rows before the lip of the first `count` strips of a fall, written to
// `out` from its strip `to` on: up the river for `far` metres, a finger's
// breadth below its level. The surface is drawn there too (picture.js), or it
// would end before the lip where the corners of its mesh are metres apart.
export function leadIn(fall,count,out,to,far){
  const c=fall.river.course,head=c.s[fall.station]
  const place=(s,o)=>{const x=courseAt(c,c.x,s),z=courseAt(c,c.z,s),u=courseAt(c,c.tx,s),v=courseAt(c,c.tz,s),l=Math.sqrt(u*u+v*v)||1;return [x-v/l*o,z+u/l*o]}
  for(let k=0;k<count;k++)for(const side of [0,1]){
    const s=fall.leads[4*k+2*side],o=fall.leads[4*k+2*side+1],at=(to+k)*4*FALL_STRIDE+side*4*(FALL_ROWS+2),lip=at+4*FALL_LEAD
    if(s<0)continue
    const [x,z]=place(s,o)
    for(let r=0;r<FALL_LEAD;r++){
      const q=Math.max(0,s-far*LEAD_AT[r]),[u,v]=place(q,o)
      out[at+4*r]=out[lip]+u-x;out[at+4*r+1]=Math.max(out[lip+1],courseAt(c,c.level,Math.min(q,head)))-.03;out[at+4*r+2]=out[lip+2]+v-z
    }
  }
}

// All of them, from the source down, river by river.
export async function riverFalls(rivers,ground,work=pieces()){
  const out=[]
  for(const river of rivers)for(const [a,b] of drops(river.course)){
    const f=await trace(river,a,b,ground,work)
    if(f)out.push(f)
    await work.turn()
  }
  return out
}
