// Where water gets to when it rises. For the places around it, how many
// metres it has to rise to come there over the lowest ground between
// (`need`), and the level that belongs to them when it does not. Worked out
// once, from the ground: how high the water stands later only decides which
// of these places are under it. So a meadow behind a dike stays dry until the
// water comes over the dike, and every machine floods the same places.
//
//   const map = await floodMap(ground, {cell, top, starts, of, work})
//   map.at(x, z)      {need, level} or null: never, with the water it has
//
// starts  [[a, b], ...]: squares of SIDE cells that hold water at rest
// of      (a, b) => {level, wet}: for the cells of such a square the level
//         that belongs to them, metres, NaN where it is not to go, and
//         whether they are under water at rest
// top     metres that it may rise
// most    cells it may take; null when it takes more
// limit   [x0, z0, x1, z1]: false when it gets out of there: it runs away
import {groundCells,heap,SIDE} from './course.js'

export {SIDE}
const HALF=1<<20,W=1<<21

export async function floodMap(ground,{cell,top,starts,of,work,most=4e5,limit=null,larger=2*cell}){
  const g=groundCells(ground,cell,work,{larger}),blocks=new Map(),q=heap()
  let count=0,box=[Infinity,Infinity,-Infinity,-Infinity]
  async function open(a,b){
    const key=a+','+b
    let s=blocks.get(key)
    if(s)return s
    blocks.set(key,s={need:new Float32Array(SIDE*SIDE).fill(Infinity),done:new Uint8Array(SIDE*SIDE),...of(a,b)})
    await g.need(a*SIDE,b*SIDE,a*SIDE+SIDE-1,b*SIDE+SIDE-1)
    return s
  }
  for(const [a,b] of starts){
    const s=await open(a,b)
    for(let k=0;k<SIDE*SIDE;k++)if(s.wet[k]&&s.level[k]===s.level[k]){s.need[k]=0;q.push(0,(b*SIDE+(k/SIDE|0)+HALF)*W+a*SIDE+k%SIDE+HALF)}
    await work.turn()
  }
  while(q.size){
    const [need,key]=q.pop(),j=Math.floor(key/W)-HALF,i=key%W-HALF,a=Math.floor(i/SIDE),b=Math.floor(j/SIDE)
    const s=blocks.get(a+','+b),k=(j-b*SIDE)*SIDE+i-a*SIDE
    if(s.done[k])continue
    s.done[k]=1
    if(++count>most)return null
    if(limit&&need>0&&(i*cell<limit[0]||j*cell<limit[1]||i*cell>limit[2]||j*cell>limit[3]))return false
    if(need>0||s.wet[k]){box[0]=Math.min(box[0],i);box[1]=Math.min(box[1],j);box[2]=Math.max(box[2],i+1);box[3]=Math.max(box[3],j+1)}
    for(let n=0;n<4;n++){
      const u=i+(n===0?-1:n===1?1:0),v=j+(n===2?-1:n===3?1:0),c=Math.floor(u/SIDE),d=Math.floor(v/SIDE)
      const t=c===a&&d===b?s:blocks.get(c+','+d)??await open(c,d),o=(v-d*SIDE)*SIDE+u-c*SIDE,level=t.level[o]
      if(t.done[o]||!(level===level))continue
      const need_=Math.max(need,g.at(u,v)-level)
      if(need_>top||need_>=t.need[o])continue
      t.need[o]=need_;q.push(need_,key+(u-i)+(v-j)*W)
    }
    if(!(count&1023))await work.turn()
  }
  for(const [key,s] of blocks){delete s.done;if(s.need.every(v=>v===Infinity))blocks.delete(key)}
  box=box.map(v=>v*cell)
  const at=(i,j)=>{const a=Math.floor(i/SIDE),b=Math.floor(j/SIDE),s=blocks.get(a+','+b);return s?[s.need[(j-b*SIDE)*SIDE+i-a*SIDE],s.level[(j-b*SIDE)*SIDE+i-a*SIDE]]:null}
  return {cell,box,count,top,
    // Between the middles of the cells around a place: the one that is
    // reached first says how much is needed, those that are reached say the
    // level.
    at(x,z){
      const u=x/cell-.5,v=z/cell-.5,i=Math.floor(u),j=Math.floor(v)
      let need=Infinity,level=0,sum=0
      for(let n=0;n<4;n++){
        const p=at(i+(n&1),j+(n>>1)),w=(n&1?u-i:1-u+i)*(n>>1?v-j:1-v+j)+1e-6
        if(!p||p[0]===Infinity)continue
        need=Math.min(need,p[0]);level+=w*p[1];sum+=w
      }
      return sum?{need,level:level/sum}:null
    },
    // Whether any place in a box is ever reached.
    touches(x0,z0,x1,z1){
      if(!(x1>box[0]&&x0<box[2]&&z1>box[1]&&z0<box[3]))return false
      const S=SIDE*cell
      for(let b=Math.floor(Math.max(z0,box[1])/S);b<=Math.floor(Math.min(z1,box[3])/S);b++)for(let a=Math.floor(Math.max(x0,box[0])/S);a<=Math.floor(Math.min(x1,box[2])/S);a++){
        const s=blocks.get(a+','+b)
        if(!s)continue
        const i0=Math.max(0,Math.floor(x0/cell)-a*SIDE),i1=Math.min(SIDE-1,Math.floor(x1/cell)-a*SIDE),j0=Math.max(0,Math.floor(z0/cell)-b*SIDE),j1=Math.min(SIDE-1,Math.floor(z1/cell)-b*SIDE)
        for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)if(s.need[j*SIDE+i]<Infinity)return true
      }
      return false
    },
    // For every dry cell of a region (`depth` 0) that this water can reach:
    // tell(cell, need, level), metres.
    each({origin:[ox,oz],cell:dx,width:n,height:m,depth},tell){
      const i0=Math.max(0,Math.floor((box[0]-cell-ox)/dx)),i1=Math.min(n-1,Math.ceil((box[2]+cell-ox)/dx)),j0=Math.max(0,Math.floor((box[1]-cell-oz)/dx)),j1=Math.min(m-1,Math.ceil((box[3]+cell-oz)/dx))
      if(i1<i0||j1<j0)return
      // The part of the map under it, in one piece.
      const a0=Math.floor((ox+i0*dx)/cell-.5)-1,b0=Math.floor((oz+j0*dx)/cell-.5)-1,w=Math.floor((ox+(i1+1)*dx)/cell+.5)-a0+2,h=Math.floor((oz+(j1+1)*dx)/cell+.5)-b0+2
      const need=new Float32Array(w*h).fill(Infinity),level=new Float32Array(w*h)
      for(let j=0;j<h;j++)for(let i=0;i<w;i++){const p=at(a0+i,b0+j);if(p){need[j*w+i]=p[0];level[j*w+i]=p[1]}}
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const o=j*n+i
        if(depth[o]>0)continue
        const u=(ox+(i+.5)*dx)/cell-.5-a0,v=(oz+(j+.5)*dx)/cell-.5-b0,p=Math.floor(u),r=Math.floor(v),f=u-p,e=v-r
        let least=Infinity,l=0,sum=0
        for(let k=0;k<4;k++){
          const c=(r+(k>>1))*w+p+(k&1)
          if(need[c]===Infinity)continue
          const q=(k&1?f:1-f)*(k>>1?e:1-e)+1e-6
          if(need[c]<least)least=need[c]
          l+=q*level[c];sum+=q
        }
        if(sum)tell(o,least,l/sum)
      }
    }}
}
