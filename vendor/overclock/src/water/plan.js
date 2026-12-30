// What water a scene has, said in plain terms, and what of it lies on any
// piece of the world.
//
//   const plan = await waterPlan({ground, solids, bodies: [
//     {type: 'river', from: [x, z], flow: 3},             cubic metres a second
//                                    (from inside a lake: it runs out of it)
//     {type: 'river', path: [[x, y, z], ...], width: 20, depth: 1.2},
//                                    as it was drawn, y the level of the water
//     {type: 'lake', at: [x, z], level: 12},              or to its brim
//     {type: 'sea', level: 0, wind: [6, 2]}]})
//                                  upTo: how high its level, or how large its
//                                  flow, may get in play; without it only down
//                                  (a river that swells turns brown by itself)
//                                  look: what it is made of (looks.js)
//   plan.at(x, z)                  {type, level, flow} of the water there, or null
//                                  (its ground from the ground function or map;
//                                  else give it: plan.at(x, z, height))
//   await plan.compose(area)       a liquidRegion: its ground and its water
//   plan.dials                     what of it can change in play, and how far
//   plan.turns({'lake.level': 9})  what such changes make of every body
//
// No GPU, no clock, no page: the drawing (pager.js), the water run to rest
// (settle.js), a server and every player's machine read the same plan and
// get the same numbers from it.
import {liquidRegion} from '../liquid-stack.js'
import {waterGround,pieces,UNKNOWN} from './ground.js'
import {riverSteps} from './steps.js'
import {riverFalls,plunge,halfway} from './waterfalls.js'
import {riverCourse,drawnCourse,underBank,SMOOTHEST,isDrawn,partOf,alongCourse,courseAt,courseLevel,cubeRoot,fifthRoot,groundCells,usualWidth,heap} from './course.js'
import {floodMap,SIDE} from './flood.js'
import {waterLook,lookOf} from './looks.js'

export {UNKNOWN}
const BLOCK=32,NONE=-2e9
const smooth=(a,b,v)=>{const t=Math.min(1,Math.max(0,(v-a)/(b-a)));return t*t*(3-2*t)}

// ------------------------------------------------------------------ lakes
// Every place a level reaches from `at`, on cells of `cell` metres: a box of
// bytes. level null: as high as it gets before it runs over the lowest place
// of its rim and away. null when it takes more than `most` cells. shut: cells
// it does not go into, where a river leaves it.
async function basin(ground,{at,level,cell,most=2e4,work,shut=null}){
  const g=groundCells(ground,cell,work,{larger:2*cell}),i0=Math.floor(at[0]/cell),j0=Math.floor(at[1]/cell),R=500,side=2*R+3
  const seen=new Uint8Array(side*side),of=(i,j)=>(j-j0+R+1)*side+i-i0+R+1
  if(level===null){
    // The way out that climbs least; the highest place on it is the brim.
    const heights=[],cells=[]
    const push=(h,c)=>{let k=heights.length;heights.push(h);cells.push(c);while(k){const p=(k-1)>>1;if(heights[p]<=h)break;heights[k]=heights[p];cells[k]=cells[p];k=p}heights[k]=h;cells[k]=c}
    const pop=()=>{
      const top=[heights[0],cells[0]],h=heights.pop(),c=cells.pop(),n=heights.length
      if(n){let k=0;for(;;){let q=2*k+1;if(q>=n)break;if(q+1<n&&heights[q+1]<heights[q])q++;if(heights[q]>=h)break;heights[k]=heights[q];cells[k]=cells[q];k=q}heights[k]=h;cells[k]=c}
      return top
    }
    await g.need(i0,j0,i0,j0);push(g.at(i0,j0),of(i0,j0));seen[of(i0,j0)]=1
    let top=-Infinity,count=0
    while(heights.length){
      const [h,c]=pop(),i=c%side+i0-R-1,j=Math.floor(c/side)+j0-R-1
      if(h>top)top=h
      if(Math.abs(i-i0)>=R||Math.abs(j-j0)>=R)break
      if(count>2*most)return null
      await g.need(i-1,j-1,i+1,j+1)
      for(const [a,b] of [[-1,0],[1,0],[0,-1],[0,1]]){const o=of(i+a,j+b);if(!seen[o]){seen[o]=1;push(g.at(i+a,j+b),o)}}
      if(!(++count&255))await work.turn()
    }
    level=top-.04;seen.fill(0)
  }
  const list=[of(i0,j0)];seen[list[0]]=1
  let a0=i0,a1=i0,b0=j0,b1=j0
  for(let k=0;k<list.length;k++){
    const c=list[k],i=c%side+i0-R-1,j=Math.floor(c/side)+j0-R-1
    if(Math.abs(i-i0)>=R||Math.abs(j-j0)>=R||list.length>most)return null
    if(i<a0)a0=i;if(i>a1)a1=i;if(j<b0)b0=j;if(j>b1)b1=j
    await g.need(i-1,j-1,i+1,j+1)
    for(const [a,b] of [[-1,0],[1,0],[0,-1],[0,1]]){const o=of(i+a,j+b);if(!seen[o]&&g.at(i+a,j+b)<level&&!shut?.((i+a+.5)*cell,(j+b+.5)*cell,cell)){seen[o]=1;list.push(o)}}
    if(!(k&255))await work.turn()
  }
  const w=a1-a0+3,h=b1-b0+3,wet=new Uint8Array(w*h)
  for(const c of list){const i=c%side+i0-R-a0,j=Math.floor(c/side)+j0-R-b0;if(i>=0&&j>=0&&i<w&&j<h)wet[j*w+i]=1}
  return {level,cell,origin:[(a0-1)*cell,(b0-1)*cell],width:w,height:h,wet}
}
async function lake(spec,{ground,work,drawn=[],out=null}){
  if(!spec.at)throw RangeError('A lake needs a place in it: at: [x, z]')
  // It ends where a river runs down out of it, one that was drawn or one that
  // begins in it (outlets), and at the edges of `within`.
  const L_=out?.level??spec.level??null,w_=spec.within,gates=[]
  if(L_!==null)for(const c of drawn)for(let k=0;k<c.n;k++)if(c.level[k]<L_-.02&&c.level[k]>L_-6)gates.push([c.x[k],c.z[k],1.6*c.left[k]])
  for(const [,c] of out?.rivers??[])for(let k=rimOf(c);k<c.n;k++)if(c.level[k]>L_-6)gates.push([c.x[k],c.z[k],1.6*Math.max(c.left[k],c.right[k])])
  const squares=new Map(),S=64
  for(const g of gates)for(let j=Math.floor((g[1]-g[2]-32)/S);j<=Math.floor((g[1]+g[2]+32)/S);j++)for(let i=Math.floor((g[0]-g[2]-32)/S);i<=Math.floor((g[0]+g[2]+32)/S);i++){const q=i+','+j;(squares.get(q)??squares.set(q,[]).get(q)).push(g)}
  const shut=(x,z,cell)=>!!w_&&(x<w_[0]||x>w_[2]||z<w_[1]||z>w_[3])||!!squares.get(Math.floor(x/S)+','+Math.floor(z/S))?.some(([a,b,r])=>(x-a)**2+(z-b)**2<Math.max(r,1.5*cell)**2)
  // Fine cells first: coarse ones miss the thin places of a rim.
  let m=null
  for(let cell=.25;!m;cell*=2){
    if(cell>32)throw RangeError(`The lake at ${spec.at} has no shore at level ${L_}: is it a sea?`)
    m=await basin(ground,{at:spec.at,level:L_,cell,work,shut:w_||gates.length?shut:null})
  }
  const L=m.level,{origin,cell,width:w,height:h,wet}=m,box=[origin[0],origin[1],origin[0]+w*cell,origin[1]+h*cell]
  // Whether any of it lies in a box.
  const holds=(x0,z0,x1,z1)=>{
    const i0=Math.max(0,Math.floor((x0-origin[0])/cell)),i1=Math.min(w-1,Math.floor((x1-origin[0])/cell)),j0=Math.max(0,Math.floor((z0-origin[1])/cell)),j1=Math.min(h-1,Math.floor((z1-origin[1])/cell))
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)if(wet[j*w+i])return true
    return false
  }
  // Where it gets to when it rises.
  let flood=null
  if(spec.upTo!==undefined){
    if(!(spec.upTo>=L))throw RangeError(`The lake at ${spec.at} stands at ${L}: upTo is how high it may rise, not ${spec.upTo}`)
    // (What gets farther away than it is large runs off over a low place.)
    const far=Math.max(200,box[2]-box[0],box[3]-box[1]),limit=[box[0]-far,box[1]-far,box[2]+far,box[3]+far]
    for(let c=Math.max(cell,.5);flood===null&&c<=32;c*=2){
      const S=SIDE*c,starts=[]
      for(let b=Math.floor(box[1]/S);b<=Math.floor(box[3]/S);b++)for(let a=Math.floor(box[0]/S);a<=Math.floor(box[2]/S);a++)if(holds(a*S,b*S,a*S+S,b*S+S))starts.push([a,b])
      flood=await floodMap(ground,{cell:c,top:spec.upTo-L,starts,work,limit,of(a,b){
        const level=new Float32Array(SIDE*SIDE).fill(L),wet=new Uint8Array(SIDE*SIDE)
        for(let k=0;k<SIDE*SIDE;k++){const x=(a*SIDE+k%SIDE+.5)*c,z=(b*SIDE+(k/SIDE|0)+.5)*c;if(holds(x,z,x,z))wet[k]=1;else if((w_||gates.length)&&shut(x,z,c))level[k]=NaN}
        return {level,wet}
      }})
    }
    if(!flood){
      const brim=await basin(ground,{at:spec.at,level:null,cell:Math.max(cell,1),work})
      throw RangeError(`The lake at ${spec.at} cannot rise to ${spec.upTo}: it runs over its rim${brim?' at '+brim.level.toFixed(2):''} (upTo)`)
    }
  }
  const touches=flood?(...b)=>holds(...b)||flood.touches(...b):holds
  if(flood)for(const k of [0,1,2,3])box[k]=k<2?Math.min(box[k],flood.box[k]):Math.max(box[k],flood.box[k])
  return {type:'lake',spec,level:L,box,cell,touches,holds,flood,
    over:(x,z,y,deep=0)=>y+deep<L&&holds(x-cell,z-cell,x+cell,z+cell),
    at:(x,z)=>holds(x,z,x,z)?{type:'lake',level:L,flow:[0,0]}:null,
    fill(r){
      const {width:n,height:m,cell:dx}=r,L1=Math.round(L*1000),list=[],mark=new Uint8Array(n*m)
      const i0=Math.max(0,Math.floor((box[0]-r.origin[0])/dx)),i1=Math.min(n-1,Math.ceil((box[2]-r.origin[0])/dx)),j0=Math.max(0,Math.floor((box[1]-r.origin[1])/dx)),j1=Math.min(m-1,Math.ceil((box[3]-r.origin[1])/dx))
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const c=j*n+i
        if(r.bed[c]>=L1)continue
        const x=r.origin[0]+(i+.5)*dx,z=r.origin[1]+(j+.5)*dx
        if(holds(x,z,x,z)){mark[c]=1;list.push(c)}
        // (A cell of the coarse map may say dry where the shore runs through it.)
        else if(holds(x-cell,z-cell,x+cell,z+cell))mark[c]=2
      }
      for(let k=0;k<list.length;k++){
        const c=list[k],i=c%n
        if(i>0&&mark[c-1]===2){mark[c-1]=1;list.push(c-1)}
        if(i<n-1&&mark[c+1]===2){mark[c+1]=1;list.push(c+1)}
        if(c>=n&&mark[c-n]===2){mark[c-n]=1;list.push(c-n)}
        if(c<n*(m-1)&&mark[c+n]===2){mark[c+n]=1;list.push(c+n)}
      }
      for(const c of list)if(L1-r.bed[c]>r.depth[c]){r.depth[c]=L1-r.bed[c];r.flowX[c]=r.flowZ[c]=r.foam[c]=0;r.body[c]=this.index}
    }}
}

// Whether one sheet of water at this level covers both places.
async function joined(ground,from,to,level,work){
  const cell=Math.max(.5,Math.sqrt((from[0]-to[0])**2+(from[1]-to[1])**2)/160),g=groundCells(ground,cell,work,{larger:2*cell}),q=heap(),seen=new Set(),W=1<<21,H=1<<20
  const of=p=>p.map(v=>Math.floor(v/cell)),[ei,ej]=of(to),push=async(i,j)=>{const c=(j+H)*W+i+H;if(seen.has(c))return;seen.add(c);await g.need(i,j,i,j);if(g.at(i,j)<level)q.push((i-ei)**2+(j-ej)**2,c)}
  await push(...of(from))
  for(let count=1;q.size&&count<4e4;count++){
    const [far,c]=q.pop(),j=Math.floor(c/W)-H,i=c%W-H
    if(!far)return true
    for(const [a,b] of [[-1,0],[1,0],[0,-1],[0,1]])await push(i+a,j+b)
    if(!(count&255))await work.turn()
  }
  return false
}
// Water that a run to rest left behind in hollows on rocks and ledges, small
// and still and with no way to the rest of it: not worth keeping, and on the
// wide cells of far squares each would be a sheet hung between rocks.
function dry(level,flowX,flowZ,n,m,cell){
  const seen=new Uint8Array(n*m),few=8/cell/cell
  for(let k=0;k<n*m;k++){
    if(seen[k]||level[k]===NONE)continue
    const all=[k];let runs=false
    seen[k]=1
    for(let a=0;a<all.length;a++){
      const c=all[a],i=c%n
      if(i===0||i===n-1||c<n||c>=n*(m-1)||Math.abs(flowX[c])+Math.abs(flowZ[c])>60)runs=true
      for(const o of [i>0?c-1:-1,i<n-1?c+1:-1,c-n,c+n<n*m?c+n:-1])if(o>=0&&!seen[o]&&level[o]!==NONE){seen[o]=1;all.push(o)}
    }
    if(!runs&&all.length<few)for(const c of all)level[c]=NONE
  }
}
// The station from which on water that stood in a lake runs as a river: where
// it is no longer slow against the waves on it.
function rimOf(c){
  const f=Array.from(c.speed,(v,k)=>v/Math.sqrt(9.81*Math.max(c.depth[k],.02))),runs=Math.min(.1,.5*[...f].sort((a,b)=>a-b)[Math.floor(.9*(c.n-1))])
  let k=0;while(k<c.n-2&&f[k]<runs)k++
  return k
}
// Rivers whose source lies in a lake run out of it: their ways, looked for as
// if there were no other water. A lake that was given no level stands as high
// as they need to get over its rim.
async function outlets(spec,rivers,{ground,work,within,drawn}){
  const out={level:spec.level??null,rivers:[]},brim=out.level===null&&rivers.length?await lake(spec,{ground,work,drawn}):null
  for(const r of rivers){
    const from=r.from??r.path[0],reach=brim?.cell
    if(!(brim?brim.holds(from[0]-reach,from[1]-reach,from[0]+reach,from[1]+reach):await joined(ground,from,spec.at,out.level,work)))continue
    out.rivers.push([r,await riverCourse(ground,{from,flow:r.flow,width:r.width??usualWidth(r.flow),to:r.to,path:r.path,longest:r.longest??4000,work,outside:outOf(within)})])
  }
  if(!out.rivers.length)return brim
  const need=Math.max(...out.rivers.map(([,c])=>c.level[0]))
  if(!brim&&need>out.level+.3)throw RangeError(`The lake at ${spec.at} stands at ${out.level}: too low for what is to run out of it, that takes a level of ${need.toFixed(2)}`)
  if(brim)out.level=need
  try{return Object.assign(await lake(spec,{ground,work,drawn,out}),{out:out.rivers})}
  // (So high it would run off elsewhere.)
  catch(e){if(!brim)throw e;out.level=brim.level;return Object.assign(await lake(spec,{ground,work,drawn,out}),{out:out.rivers})}
}

// -------------------------------------------------------------------- sea
// Everything lower than its level is under it; `within`: only in this box.
function sea(spec){
  const level=spec.level??0,within=spec.within??null,box=within??[-Infinity,-Infinity,Infinity,Infinity]
  const touches=(x0,z0,x1,z1)=>x1>box[0]&&x0<box[2]&&z1>box[1]&&z0<box[3]
  return {type:'sea',spec,level,box,touches,holds:touches,
    over:(x,z,y,deep=0)=>y+deep<level&&touches(x,z,x,z),
    at:(x,z)=>touches(x,z,x,z)?{type:'sea',level,flow:[0,0]}:null,
    fill(r){
      const L=Math.round(level*1000),{width:n,height:m,cell}=r
      for(let j=0,c=0;j<m;j++){
        const z=r.origin[1]+(j+.5)*cell
        for(let i=0;i<n;i++,c++){
          if(r.bed[c]>=L||L-r.bed[c]<=r.depth[c])continue
          const x=r.origin[0]+(i+.5)*cell
          if(touches(x,z,x,z)){r.depth[c]=L-r.bed[c];r.flowX[c]=r.flowZ[c]=r.foam[c]=0;r.body[c]=this.index}
        }
      }
    }}
}

// ----------------------------------------------------------------- rivers
// The stretches of a river that are run to rest one by one: how long they
// are, what they need above and below their own part to come out right, and
// over how much of it one gives way to the next. In widths.
const REACH=Object.freeze({long:18,least:80,most:192,lead:5,tail:4,seam:1.2,beside:1.6})
const outOf=within=>(x,z)=>!!within&&(x<within[0]||x>within[2]||z<within[1]||z>within[3])
async function riversOf(spec,{ground,still,within,work,course=null}){
  const {from,flow}=spec
  if(!from&&!spec.path)throw RangeError('A river needs a source: from: [x, z], or a path')
  if(course)return parts(spec,course,still)
  const width=spec.width??usualWidth(flow),deep=Math.min(1.2,.35*cubeRoot(flow)),start=still.find(b=>b.out?.some(([r])=>r===spec))??null
  const into=(x,z,y)=>still.find(b=>b!==start&&b.over(x,z,y,deep))??null
  let end=null,c=start?.out.find(([r])=>r===spec)[1]
  if(!c||c.x.some((x,k)=>into(x,c.z[k],c.bed[k])))c=await riverCourse(ground,{from:from??spec.path[0],flow,width,to:spec.to,path:spec.path,longest:spec.longest??4000,work,
    outside:outOf(within),ends:(x,z,y)=>!!(end=into(x,z,y)),
    level:({x,z,bed})=>{const b=into(x,z,bed);end=b;return b?b.level:null}})
  return [river(spec,start?leaving(c,start.level):c,{start,end,ground})]
}
// What of a river that begins in a lake lies outside it. It begins as high as
// the lake stands: where it would stand a little higher it runs lower for a
// while, and faster; where a little lower, the other way round.
function leaving(whole,level){
  const c=partOf(whole,Math.max(0,rimOf(whole)-1),whole.n-1),off=level-c.level[0]
  if(off>.3)return c
  for(let k=0;k<c.n;k++){
    const y=off<0?Math.min(c.level[k],level-2e-4*c.s[k]):c.level[k]+off*(1-smooth(0,6*c.width,c.s[k])),deep=Math.max(c.depth[k]+y-c.level[k],.3*c.depth[k])
    c.speed[k]*=c.depth[k]/deep;c.depth[k]=deep;c.level[k]=y
  }
  return c
}
// A river that was drawn may run through lakes: what lies between them. It is
// in one where there is water beyond its banks as well; the lower end of its
// own bed, below the level of the lake, is still the river.
function parts(spec,c,still){
  const inside=(b,k,off)=>{const x=c.x[k]-off*c.tz[k],z=c.z[k]+off*c.tx[k];return b.touches(x-.5,z-.5,x+.5,z+.5)}
  const wet=k=>still.find(b=>{
    if(!(c.level[k]<b.level+(b.type==='sea'?.02:.3))||!inside(b,k,0))return false
    const beyond=Math.max(2,.15*c.width,1.1*(b.cell??0))
    return inside(b,k,c.right[k]+beyond)||inside(b,k,-c.left[k]-beyond)
  })??null,out=[]
  for(let k=0;k<c.n;){
    if(wet(k)){k++;continue}
    let e=k;while(e+1<c.n&&!wet(e+1))e++
    const a=Math.max(0,k-1),b=Math.min(c.n-1,e+1)
    if(c.s[b]-c.s[a]>2*c.width)out.push(river({...spec,dial:spec.key,key:out.length?spec.key+'.'+out.length:spec.key},partOf(c,a,b),{start:a<k?wet(a):null,end:b>e?wet(b):null}))
    k=e+1
  }
  return out
}
// White water is not evenly white: every stone just below the surface draws a
// streak of its own (s along the river, off across it).
const dice=(a,b,c)=>{let h=Math.imul(a,0x27d4eb2d)^Math.imul(b,0x165667b1)^Math.imul(c,0x9e3779b1);h=Math.imul(h^h>>>15,0x85ebca6b);return ((h^h>>>13)>>>0)/4294967296}
const uneven=(u,v,key)=>{
  const i=Math.floor(u),j=Math.floor(v),f=u-i,g=v-j,p=f*f*(3-2*f),q=g*g*(3-2*g)
  return (dice(i,j,key)*(1-p)+dice(i+1,j,key)*p)*(1-q)+(dice(i,j+1,key)*(1-p)+dice(i+1,j+1,key)*p)*q
}
const streaked=(white,s,off,key)=>white<=0?0:Math.min(1,white*(.35+.9*uneven(s/11,off/2.3,key)+.4*uneven(s/4,off/.9,key+50)))
// start, end: the still water it comes out of and runs into, or null.
function river(spec,c,{start=null,end=null}){
  const {flow,width}=c,self={}
  // Foam is as coarse as the water is deep where it runs.
  let deep_=0,moves=0
  for(let k=0;k<c.n;k++){const v=c.speed[k]*c.speed[k];deep_+=v*c.depth[k];moves+=v}
  self.grain=Math.max(0,Math.min(3,Math.round(-Math.log2(Math.max(deep_/moves,1e-3)/1.1))))
  // Where the water loses its height it is white: watts a square metre.
  const white=new Float64Array(c.n)
  for(let k=0;k<c.n;k++){
    const a=Math.max(0,k-1),b=Math.min(c.n-1,k+1),fall=Math.max(0,c.level[a]-c.level[b])/Math.max(c.s[b]-c.s[a],1e-6),wide=Math.max(.5,c.left[k]+c.right[k])
    white[k]=smooth(250,2600,9810*flow*fall/wide)*.85
  }
  c.white=white
  // Stations by squares of the world, to find those near a place.
  const S=32,squares=new Map(),radius=k=>Math.max(Math.abs(c.left[k]),Math.abs(c.right[k]))
  for(let k=0;k<c.n;k++){const r=radius(k);for(let j=Math.floor((c.z[k]-r)/S);j<=Math.floor((c.z[k]+r)/S);j++)for(let i=Math.floor((c.x[k]-r)/S);i<=Math.floor((c.x[k]+r)/S);i++){const q=i+','+j;(squares.get(q)??squares.set(q,[]).get(q)).push(k)}}
  let flood=null
  const holds=(x0,z0,x1,z1)=>{
    for(let j=Math.floor(z0/S);j<=Math.floor(z1/S);j++)for(let i=Math.floor(x0/S);i<=Math.floor(x1/S);i++)for(const k of squares.get(i+','+j)??[]){
      const dx=Math.max(x0-c.x[k],0,c.x[k]-x1),dz=Math.max(z0-c.z[k],0,c.z[k]-z1),r=radius(k)+.6*c.step
      if(dx*dx+dz*dz<=r*r)return true
    }
    return false
  }
  const touches=(...b)=>holds(...b)||!!flood?.touches(...b)
  // How deep it is, all in all and in its shallows: a river that carries more
  // rises as if it were everywhere as deep as the mean; one that carries less
  // sinks by what its shallows lose, for they hold the water in its pools.
  const deep=(()=>{const d=[];let sum=0;for(let k=0;k<c.n;k++){d.push(c.depth[k]);sum+=c.depth[k]};const first=Math.max(d[0],.05);d.sort((a,b)=>a-b);return {mean:sum/c.n,least:d[Math.floor(.15*(c.n-1))],first}})()
  // Where it gets to when it carries as much as it ever may.
  async function widen(ground,work){
    if(!(spec.upTo>=flow))throw RangeError(`A river of ${flow} m3/s: upTo is the most it may carry, not ${spec.upTo}`)
    const top=turnOf(self,spec.upTo).rise,far=Math.min(300,Math.max(60,8*width)),cell=Math.max(1,2**Math.round(Math.log2(Math.max(width,1)/12))),S=SIDE*cell,starts=new Map()
    for(let k=0;k<c.n;k++){const r=radius(k)+cell;for(let b=Math.floor((c.z[k]-r)/S);b<=Math.floor((c.z[k]+r)/S);b++)for(let a=Math.floor((c.x[k]-r)/S);a<=Math.floor((c.x[k]+r)/S);a++)starts.set(a+','+b,[a,b])}
    flood=await floodMap(ground,{cell,top,starts:starts.values(),work,most:4e6,of(a,b){
      const {s,off}=alongCourse(c,{origin:[a*S,b*S],cell,width:SIDE,height:SIDE},{margin:far}),level=new Float32Array(SIDE*SIDE).fill(NaN),wet=new Uint8Array(SIDE*SIDE)
      for(let k=0;k<SIDE*SIDE;k++){
        if(s[k]<0)continue
        const out=off[k]<0?-off[k]-courseAt(c,c.left,s[k]):off[k]-courseAt(c,c.right,s[k])
        // (It thins out before it comes to the end of what is known.)
        level[k]=courseAt(c,c.level,s[k])-1.2*top*smooth(.7*far,far,out);wet[k]=out<=0?1:0
      }
      return {level,wet}
    }})
    if(!flood)throw RangeError(`A river of ${spec.upTo} m3/s floods more ground here than can be kept`)
    for(const k of [0,1,2,3])box[k]=k<2?Math.min(box[k],flood.box[k]):Math.max(box[k],flood.box[k])
    self.flood=flood
  }
  // The station of a place, and how far beside the middle it is.
  function station(x,z){
    let best=1e18,found=null
    for(const k of squares.get(Math.floor(x/S)+','+Math.floor(z/S))??[])for(const a of [k-1,k]){
      if(a<0||a>=c.n-1)continue
      const dx=c.x[a+1]-c.x[a],dz=c.z[a+1]-c.z[a],l=dx*dx+dz*dz,px=x-c.x[a],pz=z-c.z[a],f=Math.min(1,Math.max(0,(px*dx+pz*dz)/l)),ex=px-f*dx,ez=pz-f*dz,d=ex*ex+ez*ez
      if(d<best){best=d;found={s:c.s[a]+f*Math.sqrt(l),off:Math.sqrt(d)*(dx*pz-dz*px<0?-1:1),k:a,f}}
    }
    return found
  }
  // floor: the height of the ground there, for places beside a fall.
  const at=(x,z,floor=null)=>{
    const q=station(x,z)
    if(!q)return null
    const {k,f}=q,of=list=>list[k]+(list[k+1]-list[k])*f
    if(q.off<-of(c.left)||q.off>of(c.right))return null
    const v=of(c.speed)
    return {type:'river',level:floor===null?of(c.level):courseLevel(c,q.s,floor),flow:[v*of(c.tx),v*of(c.tz)],s:q.s}
  }

  // Where it runs into still water it does not stop: it goes on as a jet that
  // gets wider and slower, until the lake has taken it in. {x, z} metres a
  // second at a place beyond its last station, or null. (Along: from the speed
  // it had a width before its end down to a fourth of it three widths on.)
  const mouth=end&&end.type!=='river'?(()=>{
    const k=c.n-1,w=Math.max(width,2),v=courseAt(c,c.speed,Math.max(0,c.s[k]-w)),far=8*w
    return {x:c.x[k],z:c.z[k],tx:c.tx[k],tz:c.tz[k],w,v,far,box:[c.x[k]-far,c.z[k]-far,c.x[k]+far,c.z[k]+far]}
  })():null
  function jet(x,z){
    const {tx,tz,w,v,far,x:mx,z:mz}=mouth,dx=x-mx,dz=z-mz,s=dx*tx+dz*tz+w,r=dz*tx-dx*tz
    if(s<0||s>far)return null
    const b=.5*w+.2*s,q=r/b,across=1+q*q,on=1+s*s/(9*w*w),speed=v/(across*across*on*on)
    if(speed<.004)return null
    const side=.2*q,l=speed/Math.sqrt(1+side*side)
    return [l*(tx-side*tz),l*(tz+side*tx)]
  }
  function issue(r){
    if(!mouth)return
    const {width:n,height:m,cell:dx,origin:[ox,oz]}=r,b=mouth.box,i0=Math.max(0,Math.floor((b[0]-ox)/dx)),i1=Math.min(n-1,Math.ceil((b[2]-ox)/dx)),j0=Math.max(0,Math.floor((b[1]-oz)/dx)),j1=Math.min(m-1,Math.ceil((b[3]-oz)/dx))
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const k=j*n+i
      if(!(r.depth[k]>0)||r.body[k]!==end.index)continue
      const f=jet(ox+(i+.5)*dx,oz+(j+.5)*dx)
      if(!f)continue
      const x=Math.round(1000*f[0]),z=Math.round(1000*f[1])
      if(x*x+z*z>r.flowX[k]*r.flowX[k]+r.flowZ[k]*r.flowZ[k]){r.flowX[k]=x;r.flowZ[k]=z}
    }
  }

  // ---- stretches
  const steps=c.drawn?riverSteps(c):null
  const total=c.s[c.n-1],wide=Math.max(width,4),cell=Math.min(steps?.5:2,Math.max(.25,2**Math.round(Math.log2(wide/36))))
  const count=Math.max(1,Math.round(total/Math.min(REACH.most*Math.max(1,cell/.25),Math.max(REACH.least,REACH.long*wide)))),seam=REACH.seam*wide
  const reaches=[]
  for(let r=0;r<count;r++){
    const s0=total*r/count,s1=total*(r+1)/count,a=Math.max(0,r?s0-REACH.lead*wide:0),b=Math.min(total,r<count-1?s1+REACH.tail*wide:total)
    let x0=1e9,z0=1e9,x1=-1e9,z1=-1e9
    for(let k=0;k<c.n;k++)if(c.s[k]>=a-c.step&&c.s[k]<=b+c.step){const m=Math.min(3*wide,radius(k))+REACH.beside*wide;x0=Math.min(x0,c.x[k]-m);x1=Math.max(x1,c.x[k]+m);z0=Math.min(z0,c.z[k]-m);z1=Math.max(z1,c.z[k]+m)}
    // On the grid of its cells, eight at a time.
    const g=8*cell,o=[Math.floor(x0/g)*g,Math.floor(z0/g)*g],size=[Math.ceil((x1-o[0])/g)*8,Math.ceil((z1-o[1])/g)*8]
    const spot=s=>({x:courseAt(c,c.x,s),z:courseAt(c,c.z,s)}),in_=Math.min(a+.45*wide,b),out_=Math.max(b-.3*wide,a)
    reaches.push({key:spec.key+'/'+r,river:self,course:c,s0,s1,first:r===0,last:r===count-1,seam,area:{origin:o,cell,width:size[0],height:size[1]},
      box:[o[0],o[1],o[0]+size[0]*cell,o[1]+size[1]*cell],
      // (What comes out of a lake is what its level drives out of it.)
      springs:r||!start?[{...spot(in_),radius:Math.max(.3*wide,1.6*cell),flow}]:[],
      ends:[{...spot(out_),radius:Math.max(.75*wide,3*cell)},...(r||!start?[]:[{...spot(a),radius:Math.max(.9*wide,3*cell)}])],result:null})
  }
  // How much a stretch has to say about a station.
  const share=(r,s)=>(r.first?start?smooth(0,2.5*wide,s):1:smooth(r.s0-seam,r.s0+seam,s))*(r.last?end?1-smooth(total-2.5*wide,total,s):1:1-smooth(r.s1-seam,r.s1+seam,s))

  // How it runs may differ from how it was drawn, which is what everybody
  // agrees on (`at`): where its banks turn out to be lower, once their ground
  // is there.
  const run=c.drawn?{...c,level:c.level.slice(),depth:c.depth.slice(),speed:c.speed.slice(),rough:c.rough.slice()}:c,free=c.drawn?new Float64Array(c.n).fill(Infinity):null
  function survey(r){
    if(!c.drawn||r.cell>1.5)return
    const {width:n,height:m,cell:dx,origin:[ox,oz]}=r,fresh=[]
    const height=(x,z)=>{const i=Math.floor((x-ox)/dx),j=Math.floor((z-oz)/dx),b=i<0||j<0||i>=n||j>=m?UNKNOWN:r.bed[j*n+i];return b>=UNKNOWN?null:b/1000}
    for(let k=0;k<c.n;k++){
      if(free[k]!==Infinity||c.x[k]<ox||c.z[k]<oz||c.x[k]>ox+n*dx||c.z[k]>oz+m*dx)continue
      let low=Infinity
      for(const [side,w] of [[-1,c.left[k]],[1,c.right[k]]]){
        let crest=-Infinity
        for(let d=.9*w;d<=w+2.5;d+=dx){const h=height(c.x[k]-side*d*c.tz[k],c.z[k]+side*d*c.tx[k]);if(h===null){crest=null;break}crest=Math.max(crest,h)}
        if(crest===null){low=null;break}
        low=Math.min(low,crest)
      }
      if(low!==null){free[k]=low-c.level[k];fresh.push(k)}
    }
    for(const k of fresh){
      // The lowest place beside it counts, evened out along the river.
      let sum=0,all=0
      for(let q=k-3;q<=k+3;q++){
        const f=Math.min(free[q-1]??Infinity,free[q]??Infinity,free[q+1]??Infinity)
        if(f<Infinity){sum+=Math.min(f,.5);all++}
      }
      if(all)underBank(run,k,c.level[k]+sum/all-.12)
    }
    // How rough the bed is was worked out for one like a bowl. The bed it has
    // carries more or less at that level: as rough as it takes for the water
    // to stand where it was drawn, for there it stands for everybody.
    // (Steep, its steps do that.)
    const bears=k=>{
      if(!(free[k]<Infinity))return 0
      let sum=0
      for(let o=-c.left[k];o<=c.right[k];o+=dx){
        const h=height(c.x[k]-o*c.tz[k],c.z[k]+o*c.tx[k]),y=run.level[k]-h
        if(h===null)return 0
        if(y>0){const q=cubeRoot(y);sum+=y*q*q*dx}
      }
      return sum
    }
    for(const k of fresh){
      if(c.fall[k]>.02)continue
      let sum=0,all=0
      for(let q=Math.max(0,k-2);q<=Math.min(c.n-1,k+2);q++){const v=bears(q);if(v>0){sum+=v;all++}}
      if(all)run.rough[k]=Math.min(.25,Math.max(SMOOTHEST,sum/all*Math.sqrt(Math.max(c.fall[k],1e-6))/c.flow))
    }
  }
  // Where the cells of a region lie along it, and how far beside its middle.
  const along=r=>alongCourse(c,r,{margin:wide})
  // What holds for the cells of a region: how rough its bed is, and that a
  // drawn river keeps to it. What spills over a bank seeps away.
  function mark(r,{s,off}){
    const n=r.width*r.height,edge=Math.max(.5,Math.min(1.5,.05*width))
    for(let k=0;k<n;k++){
      if(s[k]<0)continue
      let v=courseAt(run,run.rough,s[k])/.028,q=0
      while(q<15&&v>1.189207115002721){v/=1.189207115002721;q++}
      // (Between two steps by turns, so that the mean is right.)
      const i=Math.round(r.origin[0]/r.cell)+k%r.width,j=Math.round(r.origin[1]/r.cell)+(k/r.width|0),turn=(((i^j)&1)*8+(j&1)*4+((i>>1^j>>1)&1)*2+(j>>1&1)+.5)/16
      r.rough[k]=Math.min(15,q+((v-1)/.189207115002721>turn?1:0))
      const out=off[k]<0?-off[k]-courseAt(c,c.left,s[k]):off[k]-courseAt(c,c.right,s[k])
      r.hold[k]=Math.max(r.hold[k],Math.round(255*smooth(edge,3*edge,out)))
    }
  }
  function free_(r,{s,off}){for(let k=0;k<r.width*r.height;k++)if(s[k]>=0&&off[k]>=-courseAt(c,c.left,s[k])&&off[k]<=courseAt(c,c.right,s[k]))r.hold[k]=0}
  // The steps in its bed where it is steep (steps.js), under the water.
  function pile(r,{s,off}){
    if(!steps||r.cell>1)return
    for(let k=0;k<r.width*r.height;k++){
      if(s[k]<0||r.bed[k]>=UNKNOWN)continue
      const deep=courseAt(run,run.level,s[k])-r.bed[k]/1000
      if(deep>.05)r.bed[k]+=Math.round(1000*steps(s[k],off[k],Math.min(deep,2)))
    }
  }

  // A river that was drawn is kept to its banks (mark), and so behind its
  // source, where the valley may well go on. While it runs to rest that end
  // is a wall: half of the river would seep away there.
  function close(r,region){
    if(!c.drawn||!r.first||start)return
    const {s}=along(region)
    for(let k=0;k<s.length;k++)if(s[k]===0&&region.hold[k]>0){region.bed[k]=UNKNOWN;region.depth[k]=region.flowX[k]=region.flowZ[k]=region.foam[k]=region.kind[k]=0}
  }

  // Water run to rest, kept as levels: {area, level, flowX, flowZ, foam, own}.
  function keep(r,region){
    const {width:n,height:m}=region,level=new Int32Array(n*m).fill(NONE),flowX=new Int16Array(n*m),flowZ=new Int16Array(n*m),foam=Uint8Array.from(region.foam)
    for(let k=0;k<n*m;k++)if(region.depth[k]>0){level[k]=region.bed[k]+region.depth[k];flowX[k]=region.flowX[k];flowZ[k]=region.flowZ[k]}
    dry(level,flowX,flowZ,n,m,region.cell)
    // Its share, on cells eight times as large.
    const w=Math.ceil(n/8),h=Math.ceil(m/8),{s}=alongCourse(c,{origin:region.origin,cell:region.cell*8,width:w,height:h},{margin:6*wide,s0:r.s0-2*seam,s1:r.s1+2*seam}),own=new Uint8Array(w*h)
    for(let k=0;k<w*h;k++)own[k]=s[k]<0?0:Math.round(255*share(r,s[k]))
    r.result={level,flowX,flowZ,foam,own,wide:w}
  }
  function fill(r,{settled=true,along:lines=along(r)}={}){
    const {width:n,height:m,cell:dx,origin:[ox,oz]}=r
    // The first guess: its level from bank to bank, faster where it is deep;
    // and still water behind stones and in the bays beside it.
    const {s,off}=lines,wet=[],seen=new Uint8Array(n*m)
    const level=(k,sheet=true)=>Math.round(courseLevel(run,s[k],r.bed[k]/1000,sheet)*1000)
    // In the lake it runs into the water is the lake's, and only runs. (The
    // lake is asked, not the cells: what they hold already may depend on where
    // the region ends.)
    const shore=end?.index&&end.type!=='river'?Math.round(end.level*1000):null
    const lakes=(k,L,by=30)=>{
      if(shore===null||L-shore>by||shore-L>by||r.bed[k]>=shore||!end.over(ox+(k%n+.5)*dx,oz+((k/n|0)+.5)*dx,r.bed[k]/1000))return false
      if(r.body[k]!==end.index||r.depth[k]!==shore-r.bed[k]){r.body[k]=end.index;r.depth[k]=shore-r.bed[k];r.flowX[k]=r.flowZ[k]=r.foam[k]=0}
      return true
    }
    for(let k=0;k<n*m;k++){
      if(s[k]<0)continue
      const q=s[k]
      if(off[k]<-courseAt(c,c.left,q)-dx||off[k]>courseAt(c,c.right,q)+dx)continue
      const L=level(k),d=L-r.bed[k]
      if(d<=0||r.bed[k]+r.depth[k]>L)continue
      if(!lakes(k,L)){r.body[k]=self.index;r.depth[k]=d}
      const deep=Math.max(.02,courseAt(run,run.depth,q)),h=cubeRoot(Math.min(3,d/1000/deep)),v=1000*Math.min(1.6,h*h)*courseAt(run,run.speed,q)
      r.flowX[k]=Math.round(v*courseAt(c,c.tx,q));r.flowZ[k]=Math.round(v*courseAt(c,c.tz,q));r.foam[k]=Math.round(255*streaked(courseAt(c,c.white,q),q,off[k],self.index))
      seen[k]=1;wet.push(k)
    }
    for(let a=0;a<wet.length;a++){
      const k=wet[a],i=k%n
      for(const o of [i>0?k-1:-1,i<n-1?k+1:-1,k-n,k+n<n*m?k+n:-1]){
        // (Not over a low bank of a drawn river: see mark.)
        if(o<0||seen[o]||s[o]<0||r.hold&&r.hold[o]>127)continue
        const L=level(o,false)
        if(r.bed[o]>=L||r.bed[o]+r.depth[o]>L||lakes(o,L))continue
        seen[o]=1;wet.push(o);r.body[o]=self.index;r.depth[o]=L-r.bed[o];r.flowX[o]=r.flowZ[o]=r.foam[o]=0
      }
    }
    if(!settled)return
    const with_=reaches.filter(q=>q.result&&q.box[2]>ox&&q.box[0]<ox+n*dx&&q.box[3]>oz&&q.box[1]<oz+m*dx)
    if(!with_.length)return
    // What it came to, where it has run to rest: stretches give way to each
    // other over a seam, and to a lake or the sea at the end.
    const i0=Math.max(0,Math.floor((Math.min(...with_.map(q=>q.box[0]))-ox)/dx)),i1=Math.min(n-1,Math.ceil((Math.max(...with_.map(q=>q.box[2]))-ox)/dx))
    const j0=Math.max(0,Math.floor((Math.min(...with_.map(q=>q.box[1]))-oz)/dx)),j1=Math.min(m-1,Math.ceil((Math.max(...with_.map(q=>q.box[3]))-oz)/dx))
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      let all=0,wet=0,level=0,fx=0,fz=0,foam=0,low=Infinity
      // (Where a wide cell holds the lip of a fall and its foot, the foot
      // counts: a mean of the two would be a hill of water before the rock.)
      if(dx>with_[0].area.cell)for(const q of with_)low=Math.min(low,lowest(q,ox+(i+.5)*dx,oz+(j+.5)*dx,dx))
      for(const q of with_){
        const e=q.area.cell,t=q.result,u=(ox+(i+.5)*dx-q.area.origin[0])/e,v=(oz+(j+.5)*dx-q.area.origin[1])/e
        if(u<0||v<0||u>=q.area.width||v>=q.area.height)continue
        const w=t.own[(v>>3)*t.wide+(u>>3)]
        if(!w)continue
        all+=w
        // One cell of it, or the mean of up to sixteen under a wide one.
        const k=Math.min(4,Math.max(1,Math.round(dx/e)))
        for(let b=0;b<k;b++)for(let a=0;a<k;a++){
          const x=Math.floor(u+((a+.5)/k-.5)*(k>1?dx/e:0)),z=Math.floor(v+((b+.5)/k-.5)*(k>1?dx/e:0))
          if(x<0||z<0||x>=q.area.width||z>=q.area.height)continue
          const o=z*q.area.width+x,y=t.level[o]
          if(y===NONE||y-low>900*dx+300)continue
          const p=w/(k*k);wet+=p;level+=p*y;fx+=p*t.flowX[o];fz+=p*t.flowZ[o];foam+=p*t.foam[o]
        }
      }
      if(!all)continue
      const o=j*n+i,part=Math.min(1,all/255)
      if(part<.5&&!wet)continue
      if(wet<(dx>with_[0].area.cell?.12:.5)*all){if(part>=.5&&r.bed[o]!==UNKNOWN){r.depth[o]=0;r.flowX[o]=r.flowZ[o]=r.foam[o]=0}continue}
      const y=level/wet,lake=lakes(o,y,60),was=r.bed[o]+r.depth[o]
      const to=lake?was:r.depth[o]>0?y*part+was*(1-part):y,d=Math.round(to-r.bed[o])
      r.depth[o]=Math.max(0,d)
      if(d>0){if(!lake)r.body[o]=self.index;r.flowX[o]=Math.round(fx/wet*part+r.flowX[o]*(1-part));r.flowZ[o]=Math.round(fz/wet*part+r.flowZ[o]*(1-part));r.foam[o]=Math.round(foam/wet*part+r.foam[o]*(1-part))}
      else r.flowX[o]=r.flowZ[o]=r.foam[o]=0
    }
  }
  // The lowest level under a wide cell of what has run to rest, or Infinity.
  function lowest({area:{origin,cell:e,width:w,height:h},result:t},x,z,dx){
    const u=(x-origin[0])/e,v=(z-origin[1])/e,k=Math.min(4,Math.max(1,Math.round(dx/e)))
    let low=Infinity
    if(u<0||v<0||u>=w||v>=h||!t.own[(v>>3)*t.wide+(u>>3)])return low
    for(let b=0;b<k;b++)for(let a=0;a<k;a++){
      const i=Math.floor(u+((a+.5)/k-.5)*dx/e),j=Math.floor(v+((b+.5)/k-.5)*dx/e)
      if(i>=0&&j>=0&&i<w&&j<h&&t.level[j*w+i]!==NONE&&t.level[j*w+i]<low)low=t.level[j*w+i]
    }
    return low
  }
  const box=[1e9,1e9,-1e9,-1e9]
  for(let k=0;k<c.n;k++){const m=radius(k);box[0]=Math.min(box[0],c.x[k]-m);box[1]=Math.min(box[1],c.z[k]-m);box[2]=Math.max(box[2],c.x[k]+m);box[3]=Math.max(box[3],c.z[k]+m)}
  // Where the live water follows it: at the source, and where it leaves the world.
  const held=start?[]:[{x:c.x[0],z:c.z[0],radius:Math.max(.5*wide,1.5)}]
  if(!end)held.push({x:c.x[c.n-1],z:c.z[c.n-1],radius:Math.max(.8*wide,2)})
  return Object.assign(self,{type:'river',spec,course:c,width:wide,box,touches,holds,at,station,deep,widen,flood,along,fill,survey,mark,free:free_,pile,issue,jet,mouth,steps,reaches,close,keep,held,from:start,into:end,
    over:(x,z,y)=>{const q=at(x,z);return !!q&&y<q.level-.05}})
}

// What it means for a body of water that its level (lake, sea) or its flow
// (river) is `value` now: how many metres it stands higher everywhere, and
// how many times as fast it runs. A river in a wide bed is as deep as its
// flow to the power of three fifths and as fast as that of two; its pools,
// that stay as deep when it carries less, get slower than that.
function turnOf(b,value){
  if(b.type!=='river')return {rise:value-b.level,speed:1,mud:0}
  const f=fifthRoot(value/b.course.flow),deep=f*f*f,mud=muddied(value/b.course.flow)
  return deep>1?{rise:(deep-1)*b.deep.mean,speed:f*f,mud}:{rise:(deep-1)*b.deep.least,speed:deep,mud}
}
// How muddy a river gets that carries `times` as much water as usual: what
// each litre holds grows with the square of that. 1 is brown, one sees half
// a metre into it (looks.js); more than 2 looks no different.
const muddied=times=>Math.min(2,Math.max(0,(times*times-1)/24))
// The level at a place that water comes to only over a rim, when it stands
// `over` metres above that: low ground behind it fills up as that grows (the
// same in flow-wgsl.js `filled`).
export const filled=(level,bed,over)=>level-Math.max(level-bed-over,0)*(1-smooth(0,.25,over))

// within: [x0, z0, x1, z1], the edges of the world: rivers run out over them.
// detail: metres between the places a ground function is asked. look: of
// bodies without one (looks.js); it only says here how muddy they are.
export async function waterPlan({ground,solids=[],detail=.25,bodies=[],within=null,look=null,work=pieces()}={}){
  const ocean=bodies.find(b=>b.type==='sea')
  if(ground==null&&bodies.some(b=>b.type==='lake'||b.type==='river'))throw TypeError('Water needs a ground for lakes and rivers')
  const land=waterGround(ground,{solids,detail,within,sea:ocean?ocean.level??0:null}),still=[],rivers=[],all=[],makers={lake,sea}
  // Who has no name is called by his type: lake, the next one lake2.
  const taken=new Set(),count={}
  for(const {name} of bodies)if(name!==undefined){if(taken.has(name))throw RangeError(`Water: two bodies are called "${name}"`);taken.add(name)}
  bodies=bodies.map(b=>{
    let key=b.name
    while(key===undefined||key!==b.name&&taken.has(key)){const n=count[b.type]=(count[b.type]??0)+1;key=n>1?b.type+n:b.type}
    return {key,...b}
  })
  for(const b of bodies)if(!makers[b.type]&&b.type!=='river')throw RangeError(`Water: "${b.type}" is not one of river, lake, sea`)
  // Those that were drawn stand first: lakes end where they run out of them.
  const drawn=new Map(bodies.filter(b=>b.type==='river'&&isDrawn(b.path)).map(b=>[b,drawnCourse(b)]))
  // Rivers end in lakes and seas, and in rivers that are there before them.
  const sources=bodies.filter(b=>b.type==='river'&&!drawn.has(b)&&(b.from||b.path)&&b.flow>0)
  for(const b of bodies)if(b.type!=='river'){
    const o={ground:land,work,within,drawn:[...drawn.values()]}
    still.push((b.type==='lake'&&b.at?await outlets(b,sources,o):null)??await makers[b.type](b,o))
  }
  for(const b of bodies)if(b.type==='river')rivers.push(...await riversOf(b,{ground:land,still:drawn.has(b)?still:[...still,...rivers],within,work,course:drawn.get(b)}))
  all.push(...still.filter(b=>b.type==='sea'),...still.filter(b=>b.type==='lake'),...rivers)
  // How fine the foam is (looks.js): on a lake as on the largest river there.
  for(const b of still)b.grain=b.type==='sea'?0:rivers.filter(r=>r.into===b||r.from===b).sort((a,c)=>c.course.flow-a.course.flow)[0]?.grain??1
  // (There is room for 31 in what the graphics card keeps of each cell; the
  // others stay as they are described.)
  all.forEach((b,k)=>{b.index=k<31?k+1:0})
  // What is let loose in play (floods.js) counts as one more.
  let own='flood'
  while(taken.has(own))own+='s'
  const flood={type:'flood',key:own,index:all.length<31?all.length+1:0,spec:{}}
  for(const r of rivers)if(r.spec.upTo!==undefined)await r.widen(land,work)
  // What can be changed in play: each with its value as described, the least
  // and the most it can be, and the bodies it moves.
  const dials={}
  for(const b of bodies){
    const own=all.filter(a=>(a.spec.dial??a.spec.key)===b.key)
    if(!own.length)continue
    const [name,value,least]=b.type==='river'?['flow',own[0].course.flow,0]:['level',own[0].level,own[0].level-1e3]
    dials[b.key+'.'+name]={value,least,most:b.upTo??value,bodies:own}
    // Mud that something else than its flow brought in.
    dials[b.key+'.mud']={value:waterLook(lookOf(own[0],look)).mud,least:0,most:16,bodies:[],stains:own}
    if(b.type==='sea')dials[b.key+'.waves']={value:1,least:0,most:1,bodies:[]}
  }
  const plan={ground:land,bodies:all,rivers,within,dials,flood,
    // Where its rivers fall: {river, at, towards, height, width, flow}
    // (waterfalls.js), for sounds and for the falls that are far away.
    falls:await riverFalls(rivers,land,work),
    get sea(){return all.find(b=>b.type==='sea')??null},
    get reaches(){return rivers.flatMap(r=>r.reaches)},
    get held(){return rivers.flatMap(r=>r.held)},
    // The water at a place as everybody agrees on it, or null. The highest
    // counts where two meet. turns: how it stands now, a list by `index` of
    // what `turn` gives.
    at(x,z,floor=land.height(x,z),turns=null){
      let best=null,whose=0
      for(const b of all){
        let q=b.at(x,z,floor)
        const t=turns?.[b.index]
        if(t){
          if(q){
            const rise=Math.max(t.rise,t.back-q.level)
            q={...q,level:q.level+rise,flow:[q.flow[0]*t.speed,q.flow[1]*t.speed]}
          }else if(b.flood){
            const f=b.flood.at(x,z)
            if(!f)continue
            const over=Math.max(t.rise,t.back-f.level)-f.need
            if(!(over>0))continue
            q={type:b.type,level:filled(f.level+f.need+over,floor,over),flow:[0,0]}
          }
        }
        if(!q||floor>=q.level)continue
        // (In the lake it runs into a river's water is the lake's, and runs.)
        if(best&&b.into&&b.into.index===whose&&b.into.type!=='river'&&q.level-best.level<=.03){if(q.level>=best.level)best={...best,flow:q.flow};continue}
        if(!best||q.level>best.level){best=q;whose=b.index}
      }
      if(best&&best.type!=='river')for(const b of rivers)if(b.mouth&&b.into.index===whose){
        const f=b.jet(x,z)
        if(f&&f[0]*f[0]+f[1]*f[1]>best.flow[0]*best.flow[0]+best.flow[1]*best.flow[1])best={...best,flow:f}
      }
      return best&&{...best,body:whose}
    },
    // How the water stands when the dials have these values ({name: value}),
    // for `at`: null while all of them are as described. A river does not sink
    // below the water it runs into, and carries less, down to nothing, when
    // the lake it comes out of sinks. What a lake lets out is as clear as the
    // lake is; what a muddy river brings into one colours it only as far as it
    // runs on in there (a `mud` less than nothing).
    turns(values){
      const list=[],stained=Object.entries(dials).filter(([name,d])=>d.stains&&(values[name]??d.value)>0);let any=stained.length>0
      for(const [name,d] of Object.entries(dials)){
        const v=values[name]??d.value
        if(v!==d.value&&d.bodies.length)any=true
        for(const b of d.bodies)if(b.index)list[b.index]={...turnOf(b,v),back:-Infinity,value:v}
      }
      if(!any)return null
      for(const b of rivers){
        const t=list[b.index],{from,into}=b,sunk=from&&list[from.index]?.rise
        if(!t)continue
        // (What runs over a sill goes with the height over it to the power of
        // three halves.)
        if(sunk<0){const h=Math.max(0,1+sunk/b.deep.first);Object.assign(t,turnOf(b,t.value*h*Math.sqrt(h)))}
        if(from)t.mud=0
        if(into)t.back=(into.type==='river'?b.course.level[b.course.n-1]:into.level)+(list[into.index]?.rise??0)
      }
      for(const [name,d] of stained)for(const b of d.stains)if(b.index){const t=list[b.index];t.mud=Math.min(16,t.mud+(values[name]??d.value))}
      for(const {index,from,into} of rivers){
        const t=list[index],a=from&&list[from.index],b=into&&into.type!=='river'&&list[into.index]
        if(t&&a?.mud>0)t.mud=Math.max(t.mud,a.mud)
        if(t?.mud>0&&b&&b.mud<=0)b.mud=Math.min(b.mud,-t.mud)
      }
      return list
    },
    touches:(x0,z0,x1,z1)=>all.some(b=>b.touches(x0,z0,x1,z1)),
    // Ground and water of any grid, {origin, cell, width, height}, as a
    // liquidRegion. settled: rivers as they came to rest, where they have.
    // near: metres around water in which the ground is needed too. also:
    // (x0, z0, x1, z1) => whether it is needed there without any (floods.js).
    // With a drawn river in it the region also has `rough` and `hold`
    // (resting-water.js).
    async compose(area,{settled=true,near=Math.max(8,2*area.cell),also=()=>false,work:own=work}={}){
      const r=liquidRegion(area),{origin:[ox,oz],cell,width:n,height:m}=area
      r.bed.fill(UNKNOWN);r.body=new Uint8Array(n*m)
      // Read what lies near water, in squares; whole rows of them at once.
      for(let j=0;j<m;j+=BLOCK){
        const h=Math.min(BLOCK,m-j),z=oz+j*cell
        for(let i=0;i<n;){
          let to=i
          const asked=to=>[ox+to*cell-near,z-near,ox+(to+BLOCK)*cell+near,z+h*cell+near]
          while(to<n&&(plan.touches(...asked(to))||also(...asked(to))))to=Math.min(n,to+BLOCK)
          if(to>i){
            const w=to-i,bed=await land.read({origin:[ox+i*cell,z],cell,width:w,height:h},own,cell>1?{larger:2*cell}:{})
            for(let b=0;b<h;b++)for(let a=0;a<w;a++)r.bed[(j+b)*n+i+a]=Math.round(Math.min(bed[b*w+a],9e5)*1000)
          }
          i=to+BLOCK
        }
        await own.turn()
      }
      const here=all.filter(b=>b.touches(ox,oz,ox+n*cell,oz+m*cell)||b.reaches?.some(q=>q.result&&q.box[2]>ox&&q.box[0]<ox+n*cell&&q.box[3]>oz&&q.box[1]<oz+m*cell))
      const drawn=here.filter(b=>b.course?.drawn),lines=new Map(here.filter(b=>b.type==='river').map(b=>[b,b.along(r)]))
      if(drawn.length){
        r.rough=new Uint8Array(n*m);r.hold=new Uint8Array(n*m)
        for(const b of drawn){b.survey(r);b.mark(r,lines.get(b))}
        for(const [b,l] of lines){b.free(r,l);b.pile(r,l)}
        await own.turn()
      }
      for(const b of here){
        b.fill(r,{settled,along:lines.get(b)})
        if(drawn.length&&b.type!=='river')for(let k=0;k<n*m;k++)if(r.depth[k]>0)r.hold[k]=0
        await own.turn()
      }
      plunge(plan.falls,r,uneven);halfway(plan.falls,r)
      for(const {mouth:q,issue} of rivers)if(q&&q.box[2]>ox&&q.box[0]<ox+n*cell&&q.box[3]>oz&&q.box[1]<oz+m*cell)issue(r)
      for(let k=0;k<n*m;k++)r.kind[k]=r.depth[k]>0?1:0
      // What is dry now and may be under water later: how much has to come
      // (`need`, metres), whose water it is then and its level at rest.
      const rises=here.filter(b=>b.spec.upTo!==undefined&&b.index)
      if(rises.length){
        r.need=new Float32Array(n*m).fill(Infinity);r.over=new Float32Array(n*m)
        for(const b of rises){
          const top=b.flood?.top??b.spec.upTo-b.level
          const tell=(o,least,level)=>{const v=Math.max(least,r.bed[o]/1000-level);if(v<=top&&v<r.need[o]){r.need[o]=v;r.over[o]=level;r.body[o]=b.index}}
          if(b.flood)b.flood.each(r,tell)
          else for(let k=0;k<n*m;k++)if(!(r.depth[k]>0)&&b.touches(ox+(k%n+.5)*cell,oz+((k/n|0)+.5)*cell,ox+(k%n+.5)*cell,oz+((k/n|0)+.5)*cell))tell(k,0,b.level)
          await own.turn()
        }
      }
      r.touch()
      return r
    }}
  return plan
}
