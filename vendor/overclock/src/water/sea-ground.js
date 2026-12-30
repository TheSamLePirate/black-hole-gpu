// The ground under a sea, on the squares its waves are bent on (sea.js): a
// fine one along the coast and a wide one around it. The squares lie on a
// lattice of the world, each as large as two of its steps, so that every
// machine bends the same waves on the same ground, wherever its eye is and
// however fine it draws. A place belongs to the square whose middle is
// nearest: it is never nearer than a quarter of the square to its border.
// The tide counts too: squares are drawn anew for every half metre of it.
//
//   const charts = seaCharts({state, ground})       ground: ground.js
//   const chart = await charts.get(x, z, level)     {key, level, maps}: maps for
//                                  seaAt (sea.js) and seaSwell, finest first
//   await charts.ready([[x, z], ...], level)        all that these places need
//   charts.level(x, z, seconds, level)              the waves there: the same
//                                  on every machine that has those squares
//   charts.height(x, z, seconds, level)             how high they are, trough to crest
//
// A square takes two or three seconds beside the page. So whoever needs the
// waves at places that move, or on a tide that rises, asks for them now and
// then where they will be soon: ready() costs nothing for what is there.
import {seaMapping,seaAt,loosens} from './sea.js'

// Metres a cell and cells a side.
export const CHARTS=Object.freeze({near:Object.freeze({cell:2,cells:384}),wide:Object.freeze({cell:16,cells:384})})
export const TIDE_STEP=.5
const stepOf=c=>c.cell*c.cells/2
// Two neighbours give way to each other over a strip between them, so many
// steps to each side of the middle.
const STRIP=.06,STRIP_OF_TIDE=.1
const ease=t=>{const u=Math.min(1,Math.max(0,t));return u*u*(3-2*u)}
const idle={turn(){}}

// Depth under `level` in the cells of a square: the mean, and the least one
// (a single stone breaks waves that the mean would let pass).
export async function chartGround(ground,{cell,cells},[a,b],{level=0,work=idle}={}){
  const s=cell*cells/2,k=cell>4?1:2,origin=[(a-1)*s,(b-1)*s],n=cells*cells,row=cells*k
  const bed=await ground.read({origin,cell:cell/k,width:row,height:row},work,cell>4?{larger:cell}:{})
  const depth=new Float32Array(n),shallow=k>1?new Float32Array(n):null
  for(let j=0,c=0;j<cells;j++){
    for(let i=0;i<cells;i++,c++){
      let sum=0,high=-1e9
      for(let y=0,o=j*k*row+i*k;y<k;y++,o+=row)for(let x=0;x<k;x++){const h=Math.min(bed[o+x],level+50);sum+=h;if(h>high)high=h}
      depth[c]=level-sum/(k*k);if(shallow)shallow[c]=level-high
    }
    if(!(j&31))await work.turn()
  }
  return {origin,cell,width:cells,height:cells,depth,shallow}
}
// Over water deeper than half their length waves run as if there were no ground.
export function matters(state,g){
  const deep=Math.PI/state.waves.reduce((a,w)=>Math.min(a,w.k),Infinity)
  return (g.shallow??g.depth).some(d=>d<deep)
}

// ------------------------------------------------------ for the graphics card
export const half=(()=>{const f=new Float32Array(1),u=new Uint32Array(f.buffer);return v=>{
  f[0]=v;const x=u[0],s=x>>>16&0x8000,e=(x>>>23&255)-112,m=x>>>13&1023
  return e<=0?s:e>30?s|0x7bff:s|e<<10|m}})()
// The waves as swell.js has them: the longest first.
export const longFirst=state=>state.waves.map((_,q)=>q).sort((a,b)=>state.waves[a].k-state.waves[b].k)
// What a map says besides its waves, as half floats, four a cell. more: two layers: for winds
// that make lower ones from which height on they are loose there (`loosens` in sea.js); and
// how much of the open sea it is, with how high the waves of the tile go there (`open` and
// `lee`). surf: how hard waves break there, how loose, and how high against the depth one
// can be there (`sill` and `worn` in sea.js). (The waves themselves are ten times as
// much. Those the card packs: sea-pack-wgsl.js.)
export const MORE_LAYERS=2
export function packMap(m){
  const n=m.width*m.height,more=new Uint16Array(4*n*MORE_LAYERS),surf=new Uint16Array(4*n),from=loosens(m)
  for(let c=0,o=0,p=4*n;c<n;c++,o+=4,p+=4){
    surf[o]=half(m.surf[c]);surf[o+1]=half(m.loose[c]);surf[o+2]=half(m.sill[c]);surf[o+3]=half(m.worn[c])
    more[o]=half(from[3*c]);more[o+1]=half(from[3*c+1]);more[o+2]=half(from[3*c+2])
    more[p]=half(m.open?m.open[c]:1);more[p+1]=half(m.lee?m.lee[c]:1)
  }
  return {more,surf}
}

// One map: beside the page, so that no frame waits for it; where there are no workers
// in portions.
async function bend(state,grid,outer,work){
  if(typeof Worker==='undefined'){
    const run=seaMapping({state,...grid,outer})
    for(;;){const r=run.next();if(r.done)return r.value;await work.turn()}
  }
  return new Promise((done,fail)=>{
    const w=new Worker(new URL('./sea-worker.js',import.meta.url),{type:'module',name:'water sea'})
    const end=(f,v)=>{w.terminate();f(v)}
    w.onmessage=e=>e.data.error?end(fail,Error(e.data.error)):end(done,e.data)
    w.onerror=e=>end(fail,Error('sea-worker.js: '+(e.message||'did not load')))
    w.postMessage({state,grid,outer:outer&&{...outer,packed:null}})
  })
}

// kept: how many squares of the coast stay in memory; more only while more
// were asked for within the last ten seconds. With 30 waves each takes 36 MB,
// and so does the wide one around it.
// winds: how hard it blows where and when (sea-winds.js), or null.
const STAY=10e3
export function seaCharts({state,ground,work=idle,kept=2,winds=null}){
  let news=0
  const near=new Map(),wide=new Map(),here=[],N=stepOf(CHARTS.near),W=stepOf(CHARTS.wide),open=seaAt({state,winds})
  const take=(map,most,key,make)=>{
    let e=map.get(key)
    if(e)map.delete(key)
    else{e={made:Promise.resolve().then(make),asked:0};e.made.catch(()=>{if(map.get(key)===e)map.delete(key)})}
    e.asked=performance.now();map.set(key,e)
    // (The one that nobody asked for the longest time comes first.)
    for(const [k,o] of map){if(map.size<=most||e.asked-o.asked<STAY)break;map.delete(k)}
    return e.made
  }
  // The one or two steps of a lattice that count at a place on it.
  const steps=(v,edge)=>{
    const c=Math.round(v),o=v-c
    if(.5-Math.abs(o)>=edge)return [[c,1]]
    const b=ease((Math.abs(o)-.5+edge)/(2*edge))
    return [[c,1-b],[o<0?c-1:c+1,b]]
  }
  function names(x,z,level){
    const out=[]
    for(const [a,p] of steps(x/N,STRIP))for(const [b,q] of steps(z/N,STRIP))for(const [t,r] of steps(level/TIDE_STEP,STRIP_OF_TIDE))out.push([a+','+b+','+t,p*q*r])
    return out
  }
  const get=key=>take(near,kept,key,async()=>{
    const [a,b,t]=key.split(',').map(Number),level=t*TIDE_STEP,since=news
    // (The wide square whose middle is nearest to that of the fine one.)
    const at=[a,b].map(v=>Math.round(v*N/W)),grid=await chartGround(ground,CHARTS.near,[a,b],{level,work})
    const around=await take(wide,2,at+','+t,async()=>{
      const g=await chartGround(ground,CHARTS.wide,at,{level,work})
      return matters(state,g)?bend(state,g,null,work):null
    })
    const own=matters(state,grid)?await bend(state,grid,around,work):null,maps=[own,around].filter(Boolean)
    const chart={key,maps,level,sea:seaAt({state,maps,winds})}
    chart.old=news!==since
    for(let k=here.length-1;k>=0;k--)if(here[k].key===key)here.splice(k,1)
    here.push(chart)
    for(let k=here.length-1;k>=0;k--)if(here[k]!==chart&&!near.has(here[k].key))here.splice(k,1)
    return chart
  })
  const keyOf=(x,z,level=0)=>Math.round(x/N)+','+Math.round(z/N)+','+Math.round(level/TIDE_STEP)
  // What the squares say that a place lies in, each by its share. ask: of one, with a list for
  // how fast the water runs there; run: takes that, [x, z].
  const more=new Float64Array(4)
  function told(x,z,level,ask,run=null){
    let sum=0,all=0,vx=0,vz=0
    for(const [key,w] of names(x,z,level)){
      const c=here.find(c=>c.key===key)
      if(c){sum+=w*ask(c.sea,more);all+=w;if(run){vx+=w*more[2];vz+=w*more[3]}}
    }
    if(all>0){if(run){run[0]=vx/all;run[1]=vz/all}return sum/all}
    // Nobody asked for the squares it lies in: the nearest one that is here.
    let best=open,off=1.5
    for(const c of here){const [a,b]=c.key.split(',').map(Number),d=Math.max(Math.abs(x/N-a),Math.abs(z/N-b));if(d<off){best=c.sea;off=d}}
    const y=ask(best,more)
    if(run){run[0]=more[2];run[1]=more[3]}
    return y
  }
  return {
    state,keyOf,get here(){return here},
    // The ground changed in a box [x0, z0, x1, z1]: the squares over it, and those bent within them, are to be made anew.
    changed(box=null){
      const meets=(a,b)=>!box||(a+1)*W>box[0]&&(a-1)*W<box[2]&&(b+1)*W>box[1]&&(b-1)*W<box[3]
      let any=false
      for(const k of [...wide.keys()])if(meets(...k.split(',').map(Number)))wide.delete(k)
      for(const k of [...near.keys()])if(meets(...k.split(',').slice(0,2).map(v=>Math.round(v*N/W)))){near.delete(k);any=true}
      if(any)news++
      for(const c of here)if(!near.has(c.key))c.old=true
    },
    get:(x,z,level=0)=>get(keyOf(x,z,level)),
    // How far a place lies from the middle of a square, and a level from its
    // tide, in steps: from .5 on another one is nearer.
    from(key,x,z,level=0){const [a,b,t]=key.split(',').map(Number);return Math.max(Math.abs(x/N-a),Math.abs(z/N-b),Math.abs(level/TIDE_STEP-t))},
    async ready(places,level=0){await Promise.all([...new Set(places.flatMap(([x,z])=>names(x,z,level).map(n=>n[0])))].map(get))},
    // Whether the waves at a place can be told as every machine tells them.
    knows:(x,z,level=0)=>names(x,z,level).every(([k])=>here.some(c=>c.key===k)),
    // The long waves at a place, metres above the level of rest. high: how
    // high they go against what the state says. run: takes how fast the water runs in them
    // on top, [x, z] in metres a second: forwards on a crest, back in a trough.
    level:(x,z,seconds,level=0,high=1,run=null)=>told(x,z,level,(sea,more)=>sea.level(x,z,seconds,high,run&&more),run),
    // And how high they are there, metres from trough to crest: the mean of the highest third.
    height:(x,z,seconds,level=0,high=1)=>told(x,z,level,sea=>sea.height(x,z,seconds,high))
  }
}
