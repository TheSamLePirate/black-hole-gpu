// What goes into the simulation of water let loose (flood-sim.js) and what
// comes out of it for whoever draws or asks: the ground of a tile and the
// water that lies there at rest, and how a tile's water stands at a tick, four
// numbers to a cell. No Three, no GPU, no clock.
import {at as cellOf,TILE,LANES,RIM,WIDE,UNIT} from './flood-sim.js'
import {packFlow} from './flow-wgsl.js'

const ALL=WIDE*WIDE,BLOCK=8,BLOCKS=TILE/BLOCK,DAMP=4
// What a picture says of land instead of how much higher the water stands:
// that nothing is otherwise there than as a rule, or that something is.
export const AS_EVER=-1e6,TOUCHED=-2e6
// What it adds to the depth of a cell where nothing gets through to the next
// one along x, or along z: a bank, a wall.
export const SHUT_X=65536,SHUT_Z=131072
// A dry cell with nothing but dry ones around it: so far below the ground.
const BELOW=.3

// From the ground and the water at rest of a tile as the plan has them (a
// liquidRegion, LANES cells of it to each cell here) what `give` takes. sea:
// the index of the sea among the bodies, held: springs and where rivers leave
// (plan.js).
export function coarse(r,{cell,sea=0,held:places=[]}){
  const n=WIDE*LANES,L=LANES,fine=new Float32Array(n*n)
  for(let c=0;c<n*n;c++)fine[c]=r.bed[c]/1000
  let any=false
  for(let c=0;c<n*n&&!any;c++)any=r.depth[c]>0
  if(!any)return {fine}
  const level=new Float32Array(ALL).fill(NaN),passX=new Float32Array(ALL),passZ=new Float32Array(ALL),held=new Uint8Array(ALL)
  const runs=(c,flow)=>r.depth[c]>0?r.depth[c]*flow[c]/1e6:0
  for(let j=0,c=0;j<WIDE;j++)for(let i=0;i<WIDE;i++,c++){
    let wet=0,sum=0,salt=0,x=0,z=0
    for(let b=0;b<L;b++)for(let a=0;a<L;a++){const o=(j*L+b)*n+i*L+a;if(r.depth[o]>0){wet++;sum+=r.bed[o]+r.depth[o];if(sea&&r.body[o]===sea)salt++}}
    if(!wet)continue
    level[c]=sum/wet/1000
    if(2*salt>wet)held[c]=1
    for(let b=0;b<L;b++){
      if(i<WIDE-1){const o=(j*L+b)*n+i*L+L-1;x+=runs(o,r.flowX)+runs(o+1,r.flowX)}
      if(j<WIDE-1){const o=(j*L+L-1)*n+i*L+b;z+=runs(o,r.flowZ)+runs(o+n,r.flowZ)}
    }
    passX[c]=x/(2*L);passZ[c]=z/(2*L)
  }
  // At its spring a river goes on coming, and it goes on leaving the world.
  for(const h of places)for(let j=0,c=0;j<WIDE;j++)for(let i=0;i<WIDE;i++,c++){
    const x=r.origin[0]+(i+.5)*cell-h.x,z=r.origin[1]+(j+.5)*cell-h.z
    if(x*x+z*z<h.radius*h.radius)held[c]=1
  }
  return {fine,level,passX,passZ,held}
}

const STILL=packFlow(0,0)
// Pictures of the tiles of a simulation. Four numbers for each cell of a tile
// at a tick (flood-wgsl.js reads them): where its water stands, metres; how
// many of them above its rest, or, where it is dry at rest, AS_EVER or TOUCHED;
// how much faster than at rest it runs, packed; and how deep it is, whole
// millimetres, 0: dry, with SHUT_X and SHUT_Z.
export function floodPictures(sim){
  // Depths of a tile and of the cells just beyond its edge, the speeds through
  // the faces before its first cells, and its ground.
  const H=new Int32Array(ALL),U=new Int16Array(ALL),V=new Int16Array(ALL),BED=new Int32Array(ALL)
  let lowX=null,lowZ=null,rise=0,marks=0
  const statesOf=(t,n)=>{const l=[];for(let q=0;q<9;q++){const o=q===4?t:sim.tile(t.a+q%3-1,t.b+(q-q%3)/3-1);l.push(o?sim.state(o,n):null)}return l}
  function gather(t,states){
    const s=states[4]
    H.set(s?s.h:t.h0);U.set(s?s.u:t.u0);V.set(s?s.v:t.v0);BED.set(s?s.bed:t.bed);({lowX,lowZ}=s??t)
    for(let q=0;q<9;q++){
      if(q===4)continue
      const x=q%3-1,z=(q-q%3)/3-1,o=states[q]
      for(let k=0,m=x===0||z===0?TILE:1;k<m;k++){
        const i=x===0?k:x<0?-1:TILE,j=z===0?k:z<0?-1:TILE,c=cellOf(i,j)
        if(o){const e=cellOf(i-x*TILE,j-z*TILE);H[c]=o.h[e];U[c]=o.u[e];V[c]=o.v[e];BED[c]=o.bed[e]}
        else{H[c]=t.h0[c];U[c]=t.u0[c];V[c]=t.v0[c]}
      }
    }
  }
  // Of the cell c in what was gathered: where its water stands. A dry one
  // beside water carries its level on as far as its own ground lets it.
  function column(c,{h0,rests}){
    const h=H[c],bed=BED[c]
    let y=bed+h
    if(h>DAMP)rise=h0[c]>0?(y-rests[c])/UNIT:TOUCHED
    else{
      let sum=0,wet=0,moved=false
      for(let q=0;q<9;q++){
        const o=c+(q%3-1)+((q/3|0)-1)*WIDE
        if(H[o]!==h0[o])moved=true
        if(H[o]>DAMP){sum+=BED[o]+H[o];wet++}
      }
      y=wet&&moved?Math.min(sum/wet,bed):bed-BELOW*UNIT
      rise=h0[c]>0?(y-rests[c])/UNIT:moved?TOUCHED:AS_EVER
    }
    return y/UNIT
  }
  // One square of 8 x 8 cells of it.
  function square(t,d,b){
    const {h0,u0,v0}=t,{data}=d,x=b%BLOCKS*BLOCK,z=b-b%BLOCKS
    let fast=0,deep=0
    for(let j=z;j<z+BLOCK;j++)for(let i=x,c=cellOf(x,j),o=(j*TILE+x)*4;i<x+BLOCK;i++,c++,o+=4){
      const h=H[c],wet=h>DAMP,y=BED[c]+h,e=c+1,s=c+WIDE
      data[o]=column(c,t);data[o+1]=rise
      if(wet){
        const u=U[c-1]+U[c],v=V[c-WIDE]+V[c],q=u*u+v*v
        data[o+2]=packFlow((u-u0[c-1]-u0[c])/(2*UNIT),(v-v0[c-WIDE]-v0[c])/(2*UNIT))
        if(Math.abs(rise)>.1){
          if(h>deep)deep=h
          if(h>UNIT/16&&q>fast)fast=q
        }
      }else data[o+2]=STILL
      data[o+3]=(wet?Math.min(65535,Math.max(1,Math.round(h/UNIT*1000))):0)
        +((wet||H[e]>DAMP)&&lowX[c]>=Math.max(y,BED[e]+H[e])?SHUT_X:0)+((wet||H[s]>DAMP)&&lowZ[c]>=Math.max(y,BED[s]+H[s])?SHUT_Z:0)
    }
    d.fast[b]=fast;d.deep[b]=deep
  }
  // Whether a square, or a cell beside it, is another than when it was drawn.
  function moved(d,b){
    const x=b%BLOCKS*BLOCK,z=b-b%BLOCKS,ground=d.lowX!==lowX
    for(let j=z-1;j<=z+BLOCK;j++)for(let c=cellOf(x-1,j),e=c+BLOCK+2;c<e;c++)if(H[c]!==d.H[c]||U[c]!==d.U[c]||V[c]!==d.V[c]||BED[c]!==d.BED[c]||ground&&(lowX[c]!==d.lowX[c]||lowZ[c]!==d.lowZ[c]))return true
    return false
  }
  // Into `data`; what is as it was when this tile was drawn last is taken from
  // there. Returns {fast, deep}: metres a second and metres, the most there is
  // on it of water that is not as at rest.
  function draw(t,states,data){
    gather(t,states)
    let d=t.drawn
    const all=!d
    d??=t.drawn={H:new Int32Array(ALL),U:new Int16Array(ALL),V:new Int16Array(ALL),BED:new Int32Array(ALL),lowX:null,lowZ:null,data:new Float32Array(TILE*TILE*4),fast:new Float64Array(BLOCKS*BLOCKS),deep:new Int32Array(BLOCKS*BLOCKS)}
    let fast=0,deep=0
    for(let b=0;b<BLOCKS*BLOCKS;b++){
      if(all||moved(d,b))square(t,d,b)
      if(d.fast[b]>fast)fast=d.fast[b]
      if(d.deep[b]>deep)deep=d.deep[b]
    }
    d.H.set(H);d.U.set(U);d.V.set(V);d.BED.set(BED);d.lowX=lowX;d.lowZ=lowZ
    data.set(d.data)
    return {fast:Math.sqrt(fast)/(2*UNIT),deep:deep/UNIT}
  }
  // The last few that were asked for.
  const last=Array.from({length:4},()=>({t:null,n:0,version:-1,p:null,open:false}))
  const lately=(t,n)=>{for(const l of last)if(l.t===t&&l.n===n&&l.version===sim.version)return l;return null}
  return {
    // A picture is the same as long as these are.
    marksOf:(t,n)=>statesOf(t,n).map(s=>s?s.mark:0),
    draw:(t,n,data)=>draw(t,statesOf(t,n),data),
    // Whether a tile was open at a tick.
    there:(t,n)=>lately(t,n)?.open??!!sim.state(t,n),
    // {data, mark, fast, deep} of a tile at a tick. Kept until the water
    // changes: `mark` tells.
    picture(t,n){
      const known=lately(t,n)
      if(known)return known.p
      const states=statesOf(t,n),key=states.map(s=>s?s.mark:0)
      t.pictures??=[]
      let p=t.pictures.find(p=>p.key.every((k,q)=>k===key[q]))
      if(!p){
        p=t.pictures.length<4?{data:new Float32Array(TILE*TILE*4)}:t.pictures.pop()
        for(const l of last)if(l.p===p)l.t=null
        p.key=key;p.mark=++marks;t.pictures.unshift(p)
        Object.assign(p,draw(t,states,p.data))
      }
      const l=last.pop();l.t=t;l.n=n;l.version=sim.version;l.p=p;l.open=!!states[4];last.unshift(l)
      return p
    }
  }
}
