// Water let loose on land: a dam that breaks, a pipe that bursts, a spell that
// pours a pond over a square, a wall that holds a river up. The same on every
// machine and on a server, to the last digit: it runs at a tick of its own
// from a short list of events, whatever anybody's frame rate is.
//
//   const sim = floodSim({cell: 1})
//   sim.apply({id: 'a', tick: 40, ticks: 32, type: 'pour', at: [3, 8], radius: 2, volume: 60})
//   sim.run(tick)            up to this tick, or until it lacks the ground
//   sim.needs()              of these tiles; give(a, b, data) them (floods.js)
//   sim.state(tile, tick)    how the water of a tile stood then
//
// The method is the one of the water near the eye (flow-wgsl.js), on cells
// some eight times as wide: shallow water with momentum on a staggered grid
// (Stelling and Duinmeijer 2003), with the friction of the ground. Between
// two cells water has four lanes, each as high as the ground is where it
// passes: so a garden wall thinner than a cell holds it, and a gap in it lets
// through as much as a gap does.
//
// The land is in tiles of 64 x 64 cells. A tile opens when water gets to its
// edge and closes when all is as it was: there is no limit to how far a flood
// goes but `most`, and land where nothing happens costs nothing. In an open
// tile only the squares of 8 x 8 cells are worked out where something moves.
//
// What lies there anyway, rivers and lakes, is where it starts from and where
// it comes back to: the ground under a river is as rough, face by face, as it
// has to be for the river to run as it does, and what is still wrong in a
// tick then is taken off. So nothing moves until something happens, and a
// river that swelled or was held up is afterwards what it was.
//
// Depths are whole numbers of 1/4096 m, speeds of 1/4096 m/s. In between only
// + - * / and square roots of ordinary numbers: no two machines round
// differently. No Three, no GPU, no clock.
//
// All that happens in a tick follows from the events and from the state it
// began with, and from nothing else: not from which tiles are in memory, how
// long somebody has been here or whether he had to go back and begin again.
import {cubeRoot} from './course.js'

export const UNIT=4096
export const TILE=64          // cells along a tile
export const LANES=4          // of a face, and places of the fine ground along a cell
export const RIM=2            // cells that a tile knows beyond its edge
export const WIDE=TILE+2*RIM  // of the arrays of a tile
const W=WIDE,ALL=W*W,R=W*LANES,BLOCK=8,BLOCKS=TILE/BLOCK,SQUARES=BLOCKS*BLOCKS,G=9.81
const FILM=.003*UNIT|0        // what sticks to the ground
const TALL=5e5                // no ground at all: a wall
// How far water at the edge of a tile is off its rest when the next one opens.
const COMES=FILM/2|0,SWELLS=.02*UNIT|0
// Water at rest that is no deeper than this in a cell, along a bank, is not
// followed: such cells would find a rest of their own.
const LEAST=.03*UNIT|0
// Running water that is this near to its rest goes back to it, an eighth of
// the way a second; so does all of it where it stands still in another way than
// it did. A lake fills again a millimetre a second, when nobody drains it and
// no dam is broken. And where a whole square is all but back, it is.
const NEAR=.02*UNIT|0,CREEP=4,QUIET=.002*UNIT|0,SLOW=.1*UNIT|0
// Metres a second from which on water counts as running.
const RUNS=.05*UNIT|0
export const at=(i,j)=>(j+RIM)*W+i+RIM

// 1 / h^(4/3), STEPS of them a metre, up to 4 m; deeper water hardly feels
// the ground.
const STEPS=1024
let drag=null
function drags(){
  if(drag)return drag
  drag=new Float64Array(4*STEPS+2)
  for(let k=0;k<drag.length;k++){const h=Math.max(k,1.5)/STEPS;drag[k]=1/(h*cubeRoot(h))}
  return drag
}
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t)

// Ticks a second for cells so wide: water may cross half a cell in one.
export const floodRate=cell=>Math.max(4,Math.round(16/cell))

// ---------------------------------------------------------------- events
const pair=v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)
const isShape=e=>e.type==='wall'||e.type==='breach',isWater=e=>e.type==='pour'||e.type==='drain'
// What is asked of an event, so that a bad one is refused where it is made
// and not on some other machine.
export function checkEvent(e){
  const need=(ok,what)=>{if(!ok)throw TypeError('Water: '+what)}
  need(e&&(isShape(e)||isWater(e)||e.type==='stop'),`"${e?.type}" is not one of pour, drain, wall, breach, stop`)
  if(e.type==='stop'){need(e.of!==undefined,'stop needs `of`: the id of what is to stop');return e}
  need(pair(e.at)||pair(e.from)&&pair(e.to),`${e.type} needs a place: at: [x, z], or from and to`)
  if(isShape(e)){
    need(e.width===undefined||e.width>0,`${e.type} needs a width above 0`)
    const [to,by]=e.type==='wall'?[e.top,e.height]:[e.bottom,e.depth]
    need(Number.isFinite(to)||by>0,e.type==='wall'?'wall needs `height`: metres above the ground, or `top`: up to where':'breach needs `depth`: metres into the ground, or `bottom`: down to where')
  }else{
    need(e.radius===undefined||e.radius>0,`${e.type} needs a radius above 0`)
    need(e.volume>0||e.flow>0,`${e.type} needs a volume, cubic metres, or a flow, cubic metres a second`)
    need(e.push===undefined||pair(e.push),'push has to be [x, z], metres a second')
  }
  return e
}
// Metres from a place to the middle line of an event.
const away=(e,x,z)=>{
  const [ax,az]=e.from??e.at,[bx,bz]=e.to??e.at,dx=bx-ax,dz=bz-az,l=dx*dx+dz*dz
  const t=l>0?Math.min(1,Math.max(0,((x-ax)*dx+(z-az)*dz)/l)):0,px=x-ax-t*dx,pz=z-az-t*dz
  return Math.sqrt(px*px+pz*pz)
}
export const reachOf=e=>isShape(e)?(e.width??1)/2:e.radius??1
export function boxOf(e,more=0){
  const [ax,az]=e.from??e.at,[bx,bz]=e.to??e.at,r=reachOf(e)+more
  return [Math.min(ax,bx)-r,Math.min(az,bz)-r,Math.max(ax,bx)+r,Math.max(az,bz)+r]
}
// The ground at a place under a wall or a breach: how high it stands when
// `done` (0..1) of it is; y: before that, ground: without any of them. The
// sides slope over the outer quarter of its width.
export function shaped(e,y,x,z,done,ground=y){
  if(!(done>0))return y
  const d=away(e,x,z)/reachOf(e)
  if(d>=1)return y
  const side=smooth((1-d)*4)*done
  return e.type==='wall'?y+Math.max(0,(e.top??ground+e.height)-y)*side:y-Math.max(0,y-(e.bottom??ground-e.depth))*side
}
// `halt`: the event that stops this one, if there is one. A wall that is
// stopped goes away again, a breach is filled.
const goes=e=>Math.max(1,e.halt.ticks)
// How much of a wall or a breach there is at a time (in ticks).
export const doneOf=(e,time)=>smooth((time-e.tick)/e.ticks)*(e.halt?1-smooth((time-e.halt.tick)/goes(e)):1)
// Whether it is there in tick n, and whether it changes in it.
const stands=(e,n)=>e.tick<=n&&!(e.halt&&n>e.halt.tick+goes(e))
const works=(e,n)=>n>=e.tick&&n<=e.tick+e.ticks||!!e.halt&&n>=e.halt.tick&&n<=e.halt.tick+goes(e)+1
export const endOf=e=>Math.min(e.ticks>0?e.tick+e.ticks:Infinity,e.halt?e.halt.tick:Infinity)
// An event with all that it may leave out.
export function tidy(e){
  e={...checkEvent(e),ticks:e.ticks??(e.type==='stop'?0:1),halt:null}
  if(isShape(e)||isWater(e)&&!(e.flow>0))e.ticks=Math.max(1,e.ticks)
  return e
}
// Puts events in the order they count in and tells each what stops it. Returns
// the walls and breaches among them.
export function arrange(events){
  events.sort((p,q)=>p.tick-q.tick||(p.id<q.id?-1:p.id>q.id?1:0))
  for(const e of events)e.halt=null
  for(const s of events)if(s.type==='stop'){const e=events.find(o=>o.id===s.of);if(e&&!e.halt)e.halt=s}
  return events.filter(isShape)
}

// ---------------------------------------------------------------- a tile
export const keyOf=(a,b)=>(a+1048576)*2097152+b+1048576
// The lanes of the faces between cells: each as high as the highest ground
// between the middles of the two. Where water at rest ends its bank holds it:
// there a lane is at least as high as that water (`rests`, or DRY).
const DRY=-2147483648,sorted=new Int32Array(LANES*LANES)
function lay(t,i0,j0,i1,j1){
  const {fine,fine0,bed,lanesX,lanesZ,rests}=t
  i0=Math.max(-RIM,i0);j0=Math.max(-RIM,j0);i1=Math.min(TILE+RIM-1,i1);j1=Math.min(TILE+RIM-1,j1)
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
    // The bed is the mean of the lower half: what stands in a cell, a wall
    // or a stone, does not lift the water beside it.
    let m=0
    for(let b=0;b<LANES;b++)for(let a=0;a<LANES;a++){
      const y=fine[((j+RIM)*LANES+b)*R+(i+RIM)*LANES+a]
      let q=m++
      while(q>0&&sorted[q-1]>y){sorted[q]=sorted[q-1];q--}
      sorted[q]=y
    }
    let sum=0
    for(let q=0;q<m/2;q++)sum+=sorted[q]
    bed[at(i,j)]=Math.round(sum/(m/2))
  }
  const half=LANES/2
  for(let j=Math.max(-RIM,j0-1);j<=j1;j++)for(let i=Math.max(-RIM,i0-1);i<=i1;i++){
    const c=at(i,j),more=i<TILE+RIM-1,below=j<TILE+RIM-1,own=rests[c]
    const bankX=more&&(own===DRY)!==(rests[c+1]===DRY)?Math.max(own,rests[c+1]):DRY,bankZ=below&&(own===DRY)!==(rests[c+W]===DRY)?Math.max(own,rests[c+W]):DRY
    for(let b=0;b<LANES;b++){
      // (Not where the ground is another now.)
      let x=DRY,z=DRY,sameX=true,sameZ=true
      for(let a=half;a<half+LANES;a++){
        if(more){const o=((j+RIM)*LANES+b)*R+(i+RIM)*LANES+a;x=Math.max(x,fine[o]);if(fine[o]!==fine0[o])sameX=false}
        if(below){const o=((j+RIM)*LANES+a)*R+(i+RIM)*LANES+b;z=Math.max(z,fine[o]);if(fine[o]!==fine0[o])sameZ=false}
      }
      // (On a slope the way down begins higher than the cell's own bed.)
      if(more){const p=bed[c],q=bed[c+1];lanesX[c*LANES+b]=Math.max(p,q,x-Math.abs(p-q)/2|0,sameX?bankX:DRY)}
      if(below){const p=bed[c],q=bed[c+W];lanesZ[c*LANES+b]=Math.max(p,q,z-Math.abs(p-q)/2|0,sameZ?bankZ:DRY)}
    }
    if(more)sum(c,lanesX,t.sumX,t.lowX,t.topX)
    if(below)sum(c,lanesZ,t.sumZ,t.lowZ,t.topZ)
  }
}
// Of the lanes of a face: their sum, the lowest and the highest.
function sum(c,lanes,sums,low,top){
  let s=0,a=TALL*UNIT,b=-a
  for(let q=c*LANES;q<c*LANES+LANES;q++){const y=lanes[q];s+=y;if(y<a)a=y;if(y>b)b=y}
  sums[c]=s;low[c]=a;top[c]=b
}
// How deep the water at `level` is over a face, of all its lanes together.
const over=(c,level,lanes)=>{
  let s=0
  for(let b=c*LANES;b<c*LANES+LANES;b++){const d=level-lanes[b];if(d>0)s+=d}
  return s/(LANES*UNIT)
}
const face=(c,level,top,low,sum,lanes)=>level>=top[c]?(LANES*level-sum[c])/(LANES*UNIT):level<=low[c]?0:over(c,level,lanes)
const faceX=(t,c,level)=>face(c,level,t.topX,t.lowX,t.sumX,t.lanesX),faceZ=(t,c,level)=>face(c,level,t.topZ,t.lowZ,t.sumZ,t.lanesZ)
// Water comes from the side it runs away from, or from the higher one.
const giver=(a,b,v)=>v>0?a:v<0?b:a>b?a:b
const part=(f,share,a,b)=>f===0?0:f>0?(share[a]<1?Math.trunc(f*share[a]):f):share[b]<1?Math.trunc(f*share[b]):f
const NONE=new Uint8Array(SQUARES)
const HUV=['H','U','V']

// rough: of the ground, by Manning. soak: metres a second that seep into land
// that is dry at rest. most: tiles that can be open at once; when it needs one
// more the one goes where nothing but puddles is left, and without such a one
// water at the edge of the last is held. window: seconds that a late event may
// reach back.
export function floodSim({cell=1,rough=.04,soak=.0003,most=36,window=3}={}){
  const rate=floodRate(cell),dt=1/rate,k=dt/cell,span=TILE*cell,table=drags()
  const rough_=G*rough*rough*dt/UNIT,film=3e-6*dt,waves=.66*.66/(k*k),kept=Math.round(window*rate)
  const thin=Math.min(.45/k,7.9)*UNIT,thick=Math.min(.3/k,7.9)*UNIT,runs=3.2*3.2*G*UNIT*UNIT
  const known=new Map(),wanted=new Map(),spare=[],seen=new Set()
  let open=[],opened=[{tick:-Infinity,open}],events=[],shaping=[],tick=-Infinity,since=-Infinity,lost=false,coming=null,late=-Infinity
  // Where it is inside a tick. Each state that is kept has a number of its own.
  let phase=-1,next=0,count=0,marks=0,version=0
  // Whether lakes may fill again.
  let fills=true
  const busyTile=[],busyBlock=[]

  // data: {fine: heights of the ground in metres, LANES of them along each
  // cell, row by row; level: of the water at rest at the middles of the cells,
  // metres, NaN where it is dry; passX, passZ: what of it runs from each cell
  // into the next one along x and along z, square metres a second; held: 1
  // where it stays as it is, in the sea and at a spring}. All of them from RIM
  // cells before the tile to RIM cells after it.
  function make(a,b,{fine,level=null,passX=null,passZ=null,held=null}){
    if(fine?.length!==R*R||level&&level.length!==ALL)throw RangeError(`Flood: a tile needs ${R} x ${R} heights and ${W} x ${W} levels`)
    const whole=(v=0)=>new Int32Array(ALL).fill(v),small=()=>new Int16Array(ALL),real=()=>new Float64Array(ALL),mark=()=>new Uint8Array(SQUARES),wall=TALL*UNIT
    const fine0=Int32Array.from(fine,y=>Math.round(Math.min(Math.max(y===y?y:TALL,-TALL),TALL)*UNIT))
    const t={a,b,key:keyOf(a,b),x:a*span,z:b*span,fine0,fine:fine0,bed:whole(),rests:whole(DRY),lanesX:new Int32Array(ALL*LANES).fill(wall),lanesZ:new Int32Array(ALL*LANES).fill(wall),
      sumX:whole(),lowX:whole(wall),topX:whole(wall),sumZ:whole(),lowZ:whole(wall),topZ:whole(wall),
      h0:whole(),u0:small(),v0:small(),offU:whole(),offV:whole(),offH:whole(),roughX:new Float32Array(ALL).fill(1),roughZ:new Float32Array(ALL).fill(1),held:new Uint8Array(ALL),river:new Uint8Array(ALL),loose:null,shapes:new Map(),
      H:whole(),U:small(),V:small(),nextU:small(),nextV:small(),ax:real(),az:real(),qx:real(),qz:real(),fx:whole(),fz:whole(),share:real().fill(1),
      stirred:mark(),changed:mark(),on:mark(),wet:mark(),near:new Array(9).fill(null),past:[],
      isOpen:false,soon:false,awake:false,calm:false,dirty:false,was:false,fresh:false,stale:false}
    lay(t,-RIM,-RIM,TILE+RIM-1,TILE+RIM-1)
    const {bed,h0,u0,v0,rests}=t
    if(level){
      for(let c=0;c<ALL;c++)if(level[c]===level[c]){const y=Math.round(level[c]*UNIT),h=y-bed[c];if(h>=LEAST){h0[c]=h;rests[c]=y}}
      lay(t,-RIM,-RIM,TILE+RIM-1,TILE+RIM-1)
      if(held)t.held.set(held)
      // As fast as brings that much through, but no faster than twice the
      // waves of so shallow water.
      const speed=(q,h)=>{if(!(h>0)||!q)return 0;const most=2*Math.sqrt(G*(h+.02)),v=Math.min(Math.abs(q)/h,most);return Math.round((q<0?-v:v)*UNIT)}
      for(let j=-RIM;j<TILE+RIM;j++)for(let i=-RIM;i<TILE+RIM;i++){
        const c=at(i,j)
        if(!h0[c])continue
        if(passX&&i<TILE+RIM-1&&h0[c+1])u0[c]=speed(passX[c],faceX(t,c,giver(bed[c]+h0[c],bed[c+1]+h0[c+1],passX[c])))
        if(passZ&&j<TILE+RIM-1&&h0[c+W])v0[c]=speed(passZ[c],faceZ(t,c,giver(bed[c]+h0[c],bed[c+W]+h0[c+W],passZ[c])))
      }
    }
    for(let j=1-RIM;j<TILE+RIM-1;j++)for(let i=1-RIM;i<TILE+RIM-1;i++){
      const c=at(i,j)
      if(h0[c]>0)for(let q=0;q<9;q++){const o=c+q%3-1+((q-q%3)/3-1)*W;if(u0[o]>RUNS||u0[o]<-RUNS||v0[o]>RUNS||v0[o]<-RUNS){t.river[c]=1;break}}
    }
    t.H.set(h0);t.U.set(u0);t.V.set(v0)
    // How rough the ground has to be for this water to run as it does: from
    // what a tick makes of it without friction and with the usual one.
    discharge(t,-RIM,-RIM,TILE+1,TILE+1)
    const {nextU,nextV,roughX,roughZ}=t,tick_=()=>momentum(t,0,0,TILE,TILE)
    roughX.fill(0);roughZ.fill(0);tick_()
    const freeU=nextU.slice(),freeV=nextV.slice()
    roughX.fill(1);roughZ.fill(1);tick_()
    const fit=(free,rubbed,own)=>own!==0&&rubbed!==0&&free/rubbed>1?Math.min(8,Math.max(.1,(free/own-1)/(free/rubbed-1))):1
    for(let j=0;j<TILE;j++)for(let i=0;i<TILE;i++){const c=at(i,j);roughX[c]=fit(freeU[c],nextU[c],u0[c]);roughZ[c]=fit(freeV[c],nextV[c],v0[c])}
    // What is still wrong is taken off.
    tick_()
    for(let j=0;j<TILE;j++)for(let i=0;i<TILE;i++){const c=at(i,j);t.offU[c]=nextU[c]-u0[c];t.offV[c]=nextV[c]-v0[c]}
    flows(t)
    for(let j=0;j<TILE;j++)for(let i=0;i<TILE;i++){const c=at(i,j);t.offH[c]=gain(t,c)}
    return t
  }
  // The discharges and shares of a whole tile as its water stands.
  function flows(t){discharge(t,-RIM,-RIM,TILE+1,TILE+1);flux(t,-RIM,-RIM,TILE+1,TILE+1);shares(t,1-RIM,1-RIM,TILE+1,TILE+1)}

  // ---- the ground, and what of it changes in play
  const cellsOf=(t,b)=>[Math.floor((b[0]-t.x)/cell),Math.floor((b[1]-t.z)/cell),Math.floor((b[2]-t.x)/cell),Math.floor((b[3]-t.z)/cell)]
  const within=(t,e,more=0)=>{const b=boxOf(e,more*cell),r=RIM*cell;return b[2]>t.x-r&&b[0]<t.x+span+r&&b[3]>t.z-r&&b[1]<t.z+span+r}
  // The ground of a tile as it is at a time (in ticks): what stands on it
  // otherwise than it did (`shapes`) is formed anew.
  function reshape(t,time){
    const now=new Map(),redo=[]
    for(const e of shaping)if(within(t,e)){const part=doneOf(e,time);if(part>0)now.set(e.id,{e,part})}
    for(const [id,q] of now)if(t.shapes.get(id)?.part!==q.part)redo.push(q.e)
    for(const [id,q] of t.shapes)if(!now.has(id))redo.push(q.e)
    t.shapes=now
    if(!redo.length)return
    const {fine0}=t,d=cell/LANES,list=shaping.filter(e=>now.has(e.id)).map(e=>now.get(e.id))
    if(t.fine===fine0)t.fine=fine0.slice()
    for(const e of redo){
      const [i0,j0,i1,j1]=cellsOf(t,boxOf(e))
      for(let j=Math.max(0,(j0+RIM)*LANES);j<Math.min(R,(j1+1+RIM)*LANES);j++)for(let i=Math.max(0,(i0+RIM)*LANES);i<Math.min(R,(i1+1+RIM)*LANES);i++){
        const x=t.x+(i+.5)*d-RIM*cell,z=t.z+(j+.5)*d-RIM*cell,o=j*R+i
        const ground=fine0[o]/UNIT
        let y=ground
        for(const s of list)y=shaped(s.e,y,x,z,s.part,ground)
        t.fine[o]=Math.round(y*UNIT)
      }
    }
    // (The ground of the ticks before stays what it was.)
    t.bed=t.bed.slice();t.lowX=t.lowX.slice();t.lowZ=t.lowZ.slice()
    for(const e of redo)lay(t,...cellsOf(t,boxOf(e)))
  }
  // What a state has to keep of it.
  const ground=t=>({bed:t.bed,lowX:t.lowX,lowZ:t.lowZ})
  // Where the ground is another the water at rest is no guide any more.
  function free(t){
    t.loose=null
    for(const e of shaping)if(stands(e,tick)&&within(t,e,1)){
      t.loose??=new Uint8Array(ALL)
      const [i0,j0,i1,j1]=cellsOf(t,boxOf(e,cell))
      for(let j=Math.max(-RIM,j0);j<=Math.min(TILE+RIM-1,j1);j++)for(let i=Math.max(-RIM,i0);i<=Math.min(TILE+RIM-1,i1);i++)t.loose[at(i,j)]=1
    }
  }
  function stir(t,e){
    const [i0,j0,i1,j1]=cellsOf(t,boxOf(e,cell))
    for(let z=Math.max(0,Math.floor(j0/BLOCK));z<=Math.min(BLOCKS-1,Math.floor(j1/BLOCK));z++)for(let x=Math.max(0,Math.floor(i0/BLOCK));x<=Math.min(BLOCKS-1,Math.floor(i1/BLOCK));x++)t.stirred[z*BLOCKS+x]=1
    t.dirty=true
  }

  // ---- one tick, in passes; each reads only what the ones before it wrote
  function discharge(t,i0,j0,i1,j1){
    const {bed,H,U,V,ax,az,qx,qz,topX,lowX,sumX,lanesX,topZ,lowZ,sumZ,lanesZ}=t
    for(let j=j0;j<j1;j++)for(let i=i0,c=at(i0,j);i<i1;i++,c++){
      const h=H[c],e=H[c+1],s=H[c+W],y=bed[c]+h
      if(h>0||e>0){const u=U[c],a=face(c,giver(y,bed[c+1]+e,u),topX,lowX,sumX,lanesX);ax[c]=a;qx[c]=a*u}else ax[c]=qx[c]=0
      if(h>0||s>0){const v=V[c],a=face(c,giver(y,bed[c+W]+s,v),topZ,lowZ,sumZ,lanesZ);az[c]=a;qz[c]=a*v}else az[c]=qz[c]=0
    }
  }
  // Speed at a face after a tick, 1/4096 m/s like all speeds here: ha, hb how
  // deep the two cells are, ya, yb where their water stands, `deep` how much
  // of it is over the face, metres; adv what the neighbours bring along;
  // cross the speed along the face; coarse how much rougher the ground is;
  // land: it is dry as a rule. (Grass, stones and dust hold water back there,
  // the thinner it is the more: so a flood comes with an edge.)
  const wide=2*cell*UNIT
  function speed(own,ha,hb,ya,yb,deep,adv,cross,coarse,land){
    let drop=yb-ya,hm=(ha+hb)/(2*UNIT)
    if(hm<deep/2)hm=deep/2
    if(hm<.004)hm=.004
    // What runs off an edge feels its own height over it, not the depth of
    // the drop; on a steep slope up to two cells of it.
    if(drop>wide)drop=Math.min(drop,Math.max(wide,hb));else if(drop<-wide)drop=-Math.min(-drop,Math.max(wide,ha))
    let v=own-k*adv/hm-(G*deep>waves?waves/deep:G)*k*drop
    const h=deep<.002?.002:deep,s=h*STEPS,i=s|0
    let rub=h<4?table[i]+(table[i+1]-table[i])*(s-i):table[4*STEPS]*4/h
    if(land&&h<.1)rub*=1+8*(1-10*h)*(1-10*h)
    v/=1+rough_*coarse*Math.sqrt(v*v+cross*cross)*rub+(h<.05?film/(h*h):0)
    // Not faster than a cell takes it, and thin water not much faster than
    // its waves.
    const most=h<=.6?thin:thin-(thin-thick)*smooth((h-.6)/.9)
    if(v>most)v=most;else if(v<-most)v=-most
    const own2=runs*(h+.02)
    if(v*v>own2)v=v>0?Math.sqrt(own2):-Math.sqrt(own2)
    return v
  }
  function momentum(t,i0,j0,i1,j1){
    const {bed,H,U,V,ax,az,qx,qz,nextU,nextV,offU,offV,roughX,roughZ,h0,loose}=t
    for(let j=j0;j<j1;j++)for(let i=i0,c=at(i0,j);i<i1;i++,c++){
      const overX=ax[c],overZ=az[c]
      if(overX===0&&overZ===0&&offU[c]===0&&offV[c]===0){nextU[c]=nextV[c]=0;continue}
      const h=H[c],y=bed[c]+h,west=c-1,north=c-W,e=c+1,s=c+W,u=U[c],v=V[c]
      let nu=0,nv=0
      if(overX>0){
        const he=H[e]
        if(h>FILM||he>FILM){
          const ne=e-W,qc=qx[c],a=qx[west]+qc,b=qc+qx[e],q=qz[north]+qz[ne],r=qz[c]+qz[e]
          let adv=0
          if(a>0)adv+=a*(u-U[west])
          if(b<0)adv+=b*(U[e]-u)
          if(q>0)adv+=q*(u-U[north])
          if(r<0)adv+=r*(U[s]-u)
          nu=Math.round(speed(u,h,he,y,bed[e]+he,overX,adv/(2*UNIT),(v+V[e]+V[north]+V[ne])/4,roughX[c],h0[c]===0&&h0[e]===0))
        }
      }
      if(overZ>0){
        const hs=H[s]
        if(h>FILM||hs>FILM){
          const sw=s-1,qc=qz[c],a=qz[north]+qc,b=qc+qz[s],q=qx[west]+qx[sw],r=qx[c]+qx[s]
          let adv=0
          if(a>0)adv+=a*(v-V[north])
          if(b<0)adv+=b*(V[s]-v)
          if(q>0)adv+=q*(v-V[west])
          if(r<0)adv+=r*(V[e]-v)
          nv=Math.round(speed(v,h,hs,y,bed[s]+hs,overZ,adv/(2*UNIT),(u+U[s]+U[west]+U[sw])/4,roughZ[c],h0[c]===0&&h0[s]===0))
        }
      }
      if(offU[c]!==0||offV[c]!==0){const g=loose!==null&&loose[c]!==0?0:left(h,h0[c]);nu-=Math.round(offU[c]*g);nv-=Math.round(offV[c]*g)}
      nextU[c]=nu>32767?32767:nu<-32767?-32767:nu;nextV[c]=nv>32767?32767:nv<-32767?-32767:nv
    }
  }
  // How much of its water at rest a cell still has, 0..1.
  const left=(h,rest)=>h>=rest?1:h/rest
  function commit(t,i0,j0,i1,j1,q){
    const {U,V,nextU,nextV}=t
    let moved=false
    for(let j=j0;j<j1;j++)for(let i=i0,c=at(i0,j);i<i1;i++,c++)if(U[c]!==nextU[c]||V[c]!==nextV[c]){U[c]=nextU[c];V[c]=nextV[c];moved=true}
    if(moved)t.changed[q]=1
  }
  function flux(t,i0,j0,i1,j1){
    const {bed,H,U,V,fx,fz,topX,lowX,sumX,lanesX,topZ,lowZ,sumZ,lanesZ}=t
    for(let j=j0;j<j1;j++)for(let i=i0,c=at(i0,j);i<i1;i++,c++){
      const u=U[c],v=V[c],y=bed[c]+H[c]
      fx[c]=u!==0?Math.trunc(face(c,u>0?y:bed[c+1]+H[c+1],topX,lowX,sumX,lanesX)*u*k):0
      fz[c]=v!==0?Math.trunc(face(c,v>0?y:bed[c+W]+H[c+W],topZ,lowZ,sumZ,lanesZ)*v*k):0
    }
  }
  // No cell gives more than it has.
  function shares(t,i0,j0,i1,j1){
    const {H,fx,fz,share}=t
    for(let j=j0;j<j1;j++)for(let i=i0,c=at(i0,j);i<i1;i++,c++){
      const e=fx[c],s=fz[c],a=fx[c-1],b=fz[c-W],out=(e>0?e:0)+(s>0?s:0)-(a<0?a:0)-(b<0?b:0)
      share[c]=out>H[c]?H[c]/out:1
    }
  }
  const gain=({fx,fz,share},c)=>part(fx[c-1],share,c-1,c)+part(fz[c-W],share,c-W,c)-part(fx[c],share,c,c+1)-part(fz[c],share,c,c+W)
  function continuity(t,i0,j0,i1,j1,q){
    const {H,h0,offH,held,loose}=t
    let moved=false,wet=false
    for(let j=j0;j<j1;j++)for(let i=i0,c=at(i0,j);i<i1;i++,c++){
      let d=gain(t,c)
      if(held[c]!==0)d=h0[c]-H[c]
      else if(offH[c]!==0&&(loose===null||loose[c]===0))d-=Math.round(offH[c]*left(H[c],h0[c]))
      if(d!==0){
        H[c]=Math.max(0,H[c]+d);moved=true
        if(h0[c]===0&&H[c]>0)wet=true
      }
    }
    if(moved)t.changed[q]=1
    if(wet)t.wet[q]=1
  }
  const PASSES=[[discharge,['qx','qz']],[momentum,null],[commit,['U','V']],[flux,['fx','fz']],[shares,['share']],[continuity,null]]

  // ---- tiles beside each other
  // The cells along the edge as the neighbours have them.
  function pull(t,names){
    for(let q=0;q<9;q++){
      const n=t.near[q]
      if(n===null)continue
      const x=q%3-1,z=(q-q%3)/3-1
      for(const name of names){
        const to=t[name],own=n[name]
        if(x===0){const a=at(0,z<0?-1:TILE),b=at(0,z<0?TILE-1:0);for(let i=0;i<TILE;i++)to[a+i]=own[b+i]}
        else if(z===0){let a=at(x<0?-1:TILE,0),b=at(x<0?TILE-1:0,0);for(let j=0;j<TILE;j++,a+=W,b+=W)to[a]=own[b]}
        else to[at(x<0?-1:TILE,z<0?-1:TILE)]=own[at(x<0?TILE-1:0,z<0?TILE-1:0)]
      }
    }
  }
  const byKey=(p,q)=>p.key-q.key
  function link(){
    for(const t of open)for(let q=0;q<9;q++){const n=q===4?null:known.get(keyOf(t.a+q%3-1,t.b+(q-q%3)/3-1));t.near[q]=n?.isOpen?n:null}
  }
  // The discharges of a tile whose water was put there from outside, with the
  // cells beyond its edge at rest where no other tile is open.
  function renew(t){
    const {H,U,V,h0,u0,v0}=t,edges=[-RIM,0,TILE,TILE+RIM]
    t.stale=false
    for(let q=0;q<9;q++)if(q!==4&&t.near[q]===null){
      const x=q%3,z=(q-x)/3
      for(let j=edges[z];j<edges[z+1];j++)for(let i=edges[x],c=at(i,j);i<edges[x+1];i++,c++){H[c]=h0[c];U[c]=u0[c];V[c]=v0[c]}
    }
    pull(t,HUV);flows(t)
  }
  // (It counts as open from the next tick on: whoever goes back to this one
  // finds it closed, and opens it again if there is still a reason.)
  function admit(t){
    t.isOpen=true;t.H.set(t.h0);t.U.set(t.u0);t.V.set(t.v0);t.stirred.fill(0);t.wet.fill(0)
    t.dirty=t.was=false;t.fresh=t.stale=true
    reshape(t,tick);free(t)
    t.past.push({tick,h:t.h0,u:t.u0,v:t.v0,...ground(t),stirred:NONE,wet:NONE,own:false,mark:++marks})
    open=[...open,t].sort(byKey);opened.push({tick:tick+1,open});link()
  }
  // All of it is as it was: it needs nobody any more.
  function dismiss(t){
    t.isOpen=false
    t.past.push({tick:tick+1,h:t.h0,u:t.u0,v:t.v0,...ground(t),stirred:NONE,wet:NONE,own:false,mark:++marks})
    open=open.filter(o=>o!==t);opened.push({tick:tick+1,open});link()
    // (Beside it there is water at rest again.)
    for(const n of open)if(Math.abs(n.a-t.a)<=1&&Math.abs(n.b-t.b)<=1)n.stale=true
  }

  // ---- events
  const tilesOf=e=>{
    const b=boxOf(e,isWater(e)?.71*cell:0),list=[]
    for(let z=Math.floor(b[1]/span);z<=Math.floor(b[3]/span);z++)for(let x=Math.floor(b[0]/span);x<=Math.floor(b[2]/span);x++)list.push([x,z])
    return list
  }
  // The cells it falls into, [key of the tile, cell, block], and their parts of
  // it, added up from one to the next.
  function spread(e){
    const r=Math.max(reachOf(e),.71*cell),list=[],sums=[]
    let all=0
    for(const [a,b] of tilesOf(e)){
      const x0=a*span,z0=b*span,[i0,j0,i1,j1]=cellsOf({x:x0,z:z0},boxOf(e,cell))
      for(let j=Math.max(0,j0);j<=Math.min(TILE-1,j1);j++)for(let i=Math.max(0,i0);i<=Math.min(TILE-1,i1);i++){
        const d=away(e,x0+(i+.5)*cell,z0+(j+.5)*cell)/r
        if(d>=1)continue
        all+=1-d*d*d*d;list.push([keyOf(a,b),at(i,j),(j/BLOCK|0)*BLOCKS+(i/BLOCK|0)]);sums.push(all)
      }
    }
    return {list,sums:sums.map(s=>s/all)}
  }
  function act(e){
    e.cells??=spread(e)
    const {list,sums}=e.cells,all=UNIT/(cell*cell),n=tick-e.tick
    // (What is due by now less what was before, so that none is lost.)
    const due=e.volume>0&&e.ticks>0?Math.floor(e.volume*all*(n+1)/e.ticks)-Math.floor(e.volume*all*n/e.ticks):Math.floor(e.flow*all*(n+1)*dt)-Math.floor(e.flow*all*n*dt)
    let given=0
    for(let q=0;q<list.length;q++){
      const [key,c,b]=list[q],t=known.get(key),upTo=Math.floor(due*sums[q]),d=upTo-given
      given=upTo
      if(!t?.isOpen||d===0)continue
      const {H,U,V}=t
      if(e.type==='drain')H[c]=Math.max(0,H[c]-d)
      else{
        H[c]+=d
        if(e.push){
          // What is poured brings its own motion.
          const s=d/H[c]
          U[c]=Math.round(U[c]+(e.push[0]*UNIT-U[c])*s);V[c]=Math.round(V[c]+(e.push[1]*UNIT-V[c])*s)
        }
      }
      t.stirred[b]=1;t.wet[b]=1;t.dirty=true
    }
  }

  // ---- the course of a tick
  // The tiles that this tick needs and that are not open: {key: [a, b]}.
  function lacks(){
    const ask=new Map(),want=(a,b)=>{const key=keyOf(a,b);if(!known.get(key)?.isOpen)ask.set(key,[a,b])}
    for(const e of events){
      if(e.tick>tick)break
      if(isWater(e)?tick<endOf(e):isShape(e)&&stands(e,tick))for(const [a,b] of tilesOf(e))want(a,b)
    }
    for(const t of open)for(let q=1;q<9;q+=2)if(t.near[q]===null){
      const x=q%3-1,z=(q-q%3)/3-1
      if(stirs(t,x,z,1)&&comes(t,x,z))want(t.a+x,t.b+z)
    }
    return ask
  }
  // Whether something moved in the last tick in the outer blocks on one side.
  function stirs(t,x,z,deep){
    for(let b=0;b<BLOCKS;b++)for(let d=0;d<deep;d++)if(t.stirred[x===0?(z<0?d:BLOCKS-1-d)*BLOCKS+b:b*BLOCKS+(x<0?d:BLOCKS-1-d)])return true
    return false
  }
  // Whether the water along one edge of a tile is off its rest.
  function comes(t,x,z){
    const {H,h0}=t
    for(let d=0;d<2;d++)for(let s=0;s<TILE;s++){
      const c=x===0?at(s,z<0?d:TILE-1-d):at(x<0?d:TILE-1-d,s),e=H[c]-h0[c]
      if(h0[c]===0?e>COMES:e>SWELLS||e<-SWELLS)return true
    }
    return false
  }
  // Opens what has to be open. False: its ground is not here.
  function prepare(){
    const ask=lacks()
    if(!ask.size)return true
    let list=[...ask.keys()].sort((p,q)=>p-q)
    const lack=open.length+list.length-most
    if(lack>0){
      const idle=open.map(t=>({t,left:puddles(t)})).filter(q=>q.left<Infinity).sort((p,q)=>p.left-q.left||p.t.key-q.t.key).slice(0,lack)
      list=list.slice(0,most-open.length+idle.length)
      if(list.some(key=>!known.has(key)))return false
      for(const {t} of idle)dismiss(t)
    }
    if(list.some(key=>!known.has(key)))return false
    for(const key of list)admit(known.get(key))
    return true
  }
  // How much water lies about on a tile on which nothing happens any more;
  // without end where something still does.
  function puddles(t){
    if(!resting(t))return Infinity
    const {H,U,V,h0,u0,v0}=t
    let left=0
    for(let j=0;j<TILE;j++)for(let i=0,c=at(0,j);i<TILE;i++,c++){
      const e=H[c]-h0[c],u=U[c]-u0[c],v=V[c]-v0[c]
      if(u>SLOW||u<-SLOW||v>SLOW||v<-SLOW||h0[c]>0&&(e>NEAR||e<-NEAR))return Infinity
      left+=e<0?-e:e
    }
    return left
  }
  // Whether nothing is made to happen on it.
  function resting(t){
    if(shaping.some(e=>stands(e,tick)&&within(t,e,1)))return false
    return !events.some(e=>isWater(e)&&tick>=e.tick&&tick<endOf(e)&&within(t,e))
  }
  function begin(){
    if(!prepare())return false
    for(const t of open){
      t.calm=true
      for(let b=0;b<SQUARES;b++)if(t.stirred[b]!==0){t.calm=false;break}
    }
    for(const e of events){
      if(e.tick>tick)break
      if(isWater(e)&&tick<endOf(e))act(e)
    }
    const moving=shaping.filter(e=>works(e,tick))
    if(moving.length)for(const t of open){
      const own=moving.filter(e=>within(t,e,1))
      if(own.length){free(t);reshape(t,tick+1);for(const e of own)stir(t,e)}
    }
    // The blocks where something changed in the last tick, and those beside them.
    for(const t of open)t.on.fill(0)
    for(const t of open)for(let b=0;b<SQUARES;b++)if(t.stirred[b]!==0){
      const x=b%BLOCKS,z=(b-x)/BLOCKS
      for(let v=z-1;v<=z+1;v++)for(let u=x-1;u<=x+1;u++){
        const s=u<0?0:u<BLOCKS?1:2,r=v<0?0:v<BLOCKS?1:2,n=s===1&&r===1?t:t.near[r*3+s]
        if(n!==null)n.on[(v+BLOCKS)%BLOCKS*BLOCKS+(u+BLOCKS)%BLOCKS]=1
      }
    }
    count=0
    for(const t of open){
      t.awake=false;t.changed.fill(0)
      for(let b=0;b<SQUARES;b++)if(t.on[b]!==0){busyTile[count]=t;busyBlock[count++]=b;t.awake=true}
    }
    for(const t of open)if(t.awake){
      if(t.stale)renew(t)
      for(const n of t.near)if(n!==null&&n.stale)renew(n)
      pull(t,HUV)
    }
    phase=0;next=0
    return true
  }
  // Goes on with the tick; `until` says when it is enough. True: it is done.
  function work(until){
    while(phase<PASSES.length){
      const [pass,names]=PASSES[phase]
      while(next<count){
        const t=busyTile[next],b=busyBlock[next++],x=b%BLOCKS*BLOCK,z=b-b%BLOCKS
        pass(t,x,z,x+BLOCK,z+BLOCK,b)
        if((next&7)===0&&until?.())return false
      }
      if(names)for(const t of open)if(t.awake)pull(t,names)
      phase++;next=0
    }
    finish()
    return true
  }
  function finish(){
    // (All that this makes of the water follows from what happened up to this
    // tick: of an event in the next one somebody may not know yet.)
    const second=(tick+1)/rate,full=Number.isInteger(second),may=!shaping.some(e=>stands(e,tick))&&!events.some(e=>e.type==='drain'&&tick>=e.tick&&tick<endOf(e))
    if(may!==fills){fills=may;for(const t of open)t.fresh=true}
    if(full)settle(Math.floor(soak*UNIT*second)-Math.floor(soak*UNIT*(second-1)))
    for(const t of open){
      const s=t.stirred;t.stirred=t.changed;t.changed=s
      for(let b=0;b<SQUARES;b++)if(t.stirred[b]!==0){t.dirty=t.fresh=true;break}
    }
    // (A tile that its neighbours keep awake is not done yet.)
    if(full)for(const t of [...open])if(t.calm&&!t.dirty){if(!t.awake)t.fresh=false;if(back(t))dismiss(t)}
    tick++;phase=-1
    for(const t of open){
      if(t.dirty||t.was){
        const o=spare.pop()??{tick:0,h:new Int32Array(ALL),u:new Int16Array(ALL),v:new Int16Array(ALL),stirred:new Uint8Array(SQUARES),wet:new Uint8Array(SQUARES),own:true}
        Object.assign(o,ground(t));o.tick=tick;o.mark=++marks;o.h.set(t.H);o.u.set(t.U);o.v.set(t.V);o.stirred.set(t.stirred);o.wet.set(t.wet);t.past.push(o)
      }
      t.was=t.dirty;t.dirty=false
    }
    version++
    prune()
  }
  // Once a second, so that a puddle sleeps in between: what lies on land that
  // is dry at rest seeps away, `due` of it, and rivers and lakes come back to
  // what they were.
  const back_=e=>e>-8&&e<8?e>0?1:-1:Math.trunc(e/8)
  function settle(due){
    for(const t of open)if(t.fresh||due>0&&t.wet.includes(1))for(let b=0;b<SQUARES;b++){
      const x=b%BLOCKS*BLOCK,z=b-b%BLOCKS,{H,U,V,h0,u0,v0,loose,river}=t,sleeps=t.on[b]===0
      let wet=false,moved=false,quiet=true,other=false
      for(let j=z;j<z+BLOCK;j++)for(let i=x,c=at(x,j);i<x+BLOCK;i++,c++){
        const h=H[c],e=h-h0[c],u=U[c]-u0[c],v=V[c]-v0[c]
        if(e>QUIET||e<-QUIET||u>SLOW||u<-SLOW||v>SLOW||v<-SLOW||e!==0&&h0[c]===0||loose!==null&&loose[c]!==0)quiet=false
        if(u!==0||v!==0)other=true
        if(e===0&&u===0&&v===0||loose!==null&&loose[c]!==0)continue
        if(h0[c]===0){if(h>0){if(due>0){H[c]=Math.max(0,h-due);moved=true}if(H[c]>0)wet=true}}
        else if(river[c]!==0){
          if(sleeps||e<NEAR&&e>-NEAR){if(e!==0)H[c]=h-back_(e);if(u!==0)U[c]-=back_(u);if(v!==0)V[c]-=back_(v);moved=true}
        }else if(fills&&e!==0&&(sleeps||e<NEAR&&e>-NEAR)){H[c]=e>CREEP?h-CREEP:e<-CREEP?h+CREEP:h0[c];moved=true}
      }
      if(quiet&&(moved||other)){
        for(let j=z;j<z+BLOCK;j++)for(let i=x,c=at(x,j);i<x+BLOCK;i++,c++){H[c]=h0[c];U[c]=u0[c];V[c]=v0[c]}
        moved=true
      }
      if(moved)t.changed[b]=1
      t.wet[b]=wet?1:0
    }
  }
  // Whether everything on a tile is as it was before.
  function back(t){
    if(!resting(t))return false
    const {H,h0}=t
    for(let j=0;j<TILE;j++)for(let i=0,c=at(0,j);i<TILE;i++,c++)if(H[c]!==h0[c])return false
    return true
  }
  function prune(){
    since=Math.max(since,tick-kept)
    while(opened.length>1&&opened[1].tick<=since)opened.shift()
    for(const t of known.values()){
      while(t.past.length>1&&t.past[1].tick<=since){const o=t.past.shift();if(o.own&&spare.length<64)spare.push(o)}
      if(!t.isOpen&&t.past.length===1)t.past=[]
    }
    // What is over and can no longer be asked for.
    const gone=e=>e.type==='stop'?e.tick<since&&!events.some(o=>o.id===e.of):isWater(e)?endOf(e)<since:!!e.halt&&e.halt.tick+goes(e)+2<since
    if(events.some(gone)){events=events.filter(e=>!gone(e));sort()}
  }

  // The next tick in which something is to be done.
  function due(){
    for(const t of open){if(t.dirty||t.was)return tick;for(let b=0;b<SQUARES;b++)if(t.stirred[b]!==0)return tick}
    let n=Infinity
    for(const e of events){
      if(isWater(e)&&endOf(e)>Math.max(tick,e.tick))n=Math.min(n,Math.max(tick,e.tick))
      // (From the tick after a drain on lakes may fill again.)
      if(e.type==='drain'&&endOf(e)>=tick)n=Math.min(n,endOf(e))
      if(isShape(e)){
        if(tick<=e.tick+e.ticks)n=Math.min(n,Math.max(tick,e.tick))
        if(e.halt&&tick<=e.halt.tick+goes(e)+1)n=Math.min(n,Math.max(tick,e.halt.tick))
      }
    }
    // (The last one of a second.)
    if(open.some(t=>t.fresh||soak>0&&t.wet.includes(1)))n=Math.min(n,Math.ceil((tick+1)/rate)*rate-1)
    return n
  }
  // Up to `target`, as long as `until` does not say that it is enough. Whether
  // it got there; if not, `needs()` may tell why.
  function run(target,until){
    if(coming&&!arrive())return false
    for(;;){
      if(phase<0){
        if(tick>=target)return true
        const n=Math.min(due(),target)
        if(n>tick){tick=n;prune();continue}
        if(!begin())return false
      }
      if(!work(until)||tick<target&&until?.())return false
    }
  }

  // ---- back in time
  const openAt=n=>{let set=opened[0].open;for(const o of opened)if(o.tick<=n)set=o.open;return set}
  function restore(n){
    const set=openAt(n)
    opened=opened.filter((o,q)=>q===0||o.tick<=n)
    for(const t of known.values()){
      t.isOpen=set.includes(t)
      if(t.past.length&&t.past[t.past.length-1].tick>n)t.past=t.past.filter(o=>o.tick<=n)
      if(!t.isOpen)continue
      const o=t.past[t.past.length-1]
      t.H.set(o.h);t.U.set(o.u);t.V.set(o.v);t.stirred.set(o.stirred);t.wet.set(o.wet)
      t.dirty=false;t.was=t.fresh=t.stale=true
    }
    open=set;tick=n;phase=-1;version++;link()
    for(const t of open){reshape(t,tick);free(t);Object.assign(t.past[t.past.length-1],ground(t))}
  }
  function again(n){
    const to=Math.max(tick,late)
    if(n<since){lost=true;return}
    restore(n);late=to
    if(!sim.lazy)run(to)
  }
  const sort=()=>{shaping=arrange(events)}

  // ---- somebody else's state
  // Puts it in place as soon as the ground under it is here.
  function arrive(){
    const s=coming
    if(s.tiles.some(({a,b})=>!known.has(keyOf(a,b))))return false
    coming=null;lost=false;late=-Infinity
    for(const t of known.values())t.past=[]
    tick=since=s.tick
    open=s.tiles.map(({a,b,cells,blocks})=>{
      const t=known.get(keyOf(a,b)),[h,u,v]=unpack(cells,[t.h0,t.u0,t.v0],ALL),[stirred,wet]=unpack(blocks,[null,null],SQUARES)
      t.past=[{tick,h,u,v,...ground(t),stirred,wet,own:false,mark:++marks}]
      return t
    }).sort(byKey)
    opened=[{tick,open}];restore(tick)
    return true
  }
  const ask=(a,b,now)=>{const key=keyOf(a,b),q=wanted.get(key);if(q)q.now||=now;else wanted.set(key,{a,b,now})}

  const sim={cell,rate,span,known,
    // With `lazy` a late event takes it back only, and `run` has to bring it
    // forward again, a slice at a time.
    lazy:false,
    get tick(){return tick},
    // The first tick that a late event may still belong to.
    get since(){return since},
    // Whether anything moves or will, by what is known now.
    get busy(){return !!coming||due()<Infinity},
    // Set when an event came that is older than all it remembers: from then
    // on it needs the state of somebody who had it in time.
    get lost(){return lost},
    get waits(){return !!coming},
    // The tick it was at before a late event took it back.
    get behind(){return late>tick},
    get events(){return events.map(({cells,halt,...e})=>e)},
    // The walls and breaches, for whoever draws or walks on them (`shaped`,
    // `doneOf`).
    get shapes(){return shaping},
    // What is poured, or was a moment ago (`endOf`).
    get pours(){return events.filter(e=>e.type==='pour')},
    // The open tiles: {a, b, key, x, z, fine0, bed, rests, h0, u0, v0, ...},
    // of all the `known` ones.
    get open(){return open},
    // Whether all is at rest in every tick that is still kept.
    get still(){return opened.length===1&&!opened[0].open.length},
    // {id, tick, ticks, type, ...} (checkEvent); ticks 0: until it is
    // stopped. One whose tick has passed takes all back to that tick and
    // forward again. The same id counts once.
    apply(e){
      if(seen.has(e.id))return false
      e=tidy(e);seen.add(e.id);events.push(e);sort()
      if(e.tick<tick||e.tick===tick&&phase>=0)again(e.tick)
      return true
    },
    // An event that was only guessed is taken back.
    drop(id){
      const e=events.find(o=>o.id===id)
      if(!e)return
      events=events.filter(o=>o!==e);seen.delete(id);sort()
      if(e.tick<tick||e.tick===tick&&phase>=0)again(e.tick)
    },
    run,
    // The tiles whose ground it lacks: {a, b, now}; now: it waits for them.
    // Those that water is about to reach are among them before it does. (Of
    // those that are there already it notes that, `soon`.)
    needs(){
      wanted.clear()
      for(const e of events)if(isWater(e)?endOf(e)>tick:isShape(e))for(const [a,b] of tilesOf(e))ask(a,b,e.tick<=tick)
      if(coming)for(const {a,b} of coming.tiles)ask(a,b,true)
      else if(open.length<most)for(const t of open)for(let q=1;q<9;q+=2)if(t.near[q]===null){
        const x=q%3-1,z=(q-q%3)/3-1
        if(stirs(t,x,z,3))ask(t.a+x,t.b+z,stirs(t,x,z,1)&&comes(t,x,z))
      }
      for(const t of known.values())t.soon=wanted.has(t.key)
      return [...wanted.values()].filter(q=>!known.has(keyOf(q.a,q.b))).sort((p,q)=>q.now-p.now)
    },
    has:(a,b)=>known.has(keyOf(a,b)),
    // Whether an event may still count for something.
    keeps:id=>events.some(e=>e.id===id),
    tile:(a,b)=>known.get(keyOf(a,b))??null,
    give(a,b,data){const key=keyOf(a,b);if(!known.has(key))known.set(key,make(a,b,data))},
    // Tiles nobody needs: their memory, a megabyte each. near: tile => whether
    // somebody may need it soon.
    forget(keep=2*most,near=()=>false){for(const t of known.values()){if(known.size<=keep)break;if(!t.isOpen&&!t.soon&&!t.past.length&&!near(t))known.delete(t.key)}},
    // Another number whenever anything of what `state` says is another.
    get version(){return version},
    // How a tile stood at a tick: {h, u, v, bed, lowX, lowZ}, or null when it
    // was closed.
    // (Its arrays are used again later: `mark` tells whether it is the same.)
    state(t,n=tick){
      if(!t||!openAt(n).includes(t))return null
      let s=t.past[0]
      for(const o of t.past)if(o.tick<=n)s=o
      return s
    },
    // A number that is another when two machines' water is.
    hash(n=tick){
      let a=0x811c9dc5
      const mix=v=>{a=Math.imul(a^v,0x01000193);a^=a>>>15}
      for(const t of openAt(n)){
        const s=sim.state(t,n)
        mix(t.a);mix(t.b)
        for(let j=0;j<TILE;j++)for(let i=0,c=at(0,j);i<TILE;i++,c++){mix(s.h[c]);mix(s.u[c]);mix(s.v[c])}
      }
      return a>>>0
    },
    // Cubic metres more than at rest.
    volume(n=tick){
      let v=0
      for(const t of openAt(n)){
        const s=sim.state(t,n)
        for(let j=0;j<TILE;j++)for(let i=0,c=at(0,j);i<TILE;i++,c++)v+=s.h[c]-t.h0[c]
      }
      return v*cell*cell/UNIT
    },
    // All that somebody needs who comes in late, besides the events: as short
    // as it gets, for a message that is text. It is the state at the oldest
    // tick that is still kept, so that whatever is on its way can still be
    // put in its place. Null: it has not begun.
    save(){
      const n=since
      if(n===-Infinity)return null
      return {tick:n,cell,tiles:openAt(n).map(t=>{
        const s=sim.state(t,n)
        return {a:t.a,b:t.b,cells:pack([s.h,s.u,s.v],[t.h0,t.u0,t.v0]),blocks:pack([s.stirred,s.wet],[null,null])}
      })}
    },
    // The state is taken as soon as the ground is here (`needs`); until then
    // all stays as it is. Null: from the very beginning. list: the events that
    // go with it, all of them: of what it knew before nothing is left. (What
    // is over for whoever sends this is not in there.)
    load(s,list=[]){
      s??={tick:-Infinity,cell,tiles:[]}
      if(s.cell!==cell||!Array.isArray(s.tiles))throw TypeError('Flood: this is no state of a flood on cells of '+cell+' m')
      events=list.map(tidy)
      for(const e of events)seen.add(e.id)
      sort();coming=s
      arrive()
      return sim
    }
  }
  return sim
}

// ---- lists of whole numbers as text: what differs from `rest`, runs of
// nothing by their length. 64 signs, safe in JSON and in an address.
const SIGNS='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const VALUE=Int8Array.from({length:128},(_,k)=>SIGNS.indexOf(String.fromCharCode(k)))
// A number takes as many signs as it needs: 5 bits in each, the sixth says
// that more follow.
function pack(lists,rest){
  const out=[]
  let text=''
  const put=v=>{do{const low=v%32;v=(v-low)/32;text+=SIGNS[low+(v>0?32:0)]}while(v>0);if(text.length>8192){out.push(text);text=''}}
  lists.forEach((l,q)=>{
    let none=0
    for(let c=0;c<l.length;c++){
      const d=l[c]-(rest[q]?rest[q][c]:0)
      if(d===0){none++;continue}
      put(none);none=0;put(d>0?2*d:-2*d-1)
    }
    put(none)
  })
  out.push(text)
  return out.join('')
}
function unpack(text,rest,n){
  let at=0
  const get=()=>{let v=0,m=1;for(;;){const s=VALUE[text.charCodeAt(at++)];if(!(s>=0))throw TypeError('Flood: a damaged state');v+=(s%32)*m;if(s<32)return v;m*=32}}
  return rest.map(f=>{
    const l=f?f.slice():new Uint8Array(n)
    for(let c=get();c<n;c+=1+get()){const v=get();l[c]+=v%2?-(v+1)/2:v/2}
    return l
  })
}
