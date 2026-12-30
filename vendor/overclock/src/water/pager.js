// The water around the eye, piece by piece out of a plan (plan.js): fine
// tiles where the eye is, coarser and larger ones farther out, made ahead of
// it and dropped behind it. And the stretches of rivers near it, run to rest
// one after the other (settle.js), so that what lies beyond the live water
// is what the live water would have come to.
//
// All of it is made in small portions. In a running game `update` hands out a
// few milliseconds of page time and a few steps of the graphics card with
// every frame; while a scene loads, `settled()` goes on without a pause.
// Where something was let loose (floods.js) the ground is needed too, whether
// there is any water or not.
import {restingWater} from './resting-water.js'
import {settleWater} from './settle.js'
import {liquidRegion} from '../liquid-stack.js'
import {pieces} from './ground.js'
import {filled} from './plan.js'

// Metres a cell and across, and how near the eye a tile has to be there: as
// far as the squares reach that are drawn from it (water.js).
export const TILES=Object.freeze([
  {cell:.25,size:64,near:134},
  {cell:2,size:512,near:545},
  {cell:8,size:2048,near:2120}
])
// The same for water that is drawn as far as `far` metres from the eye.
export const tilesTo=far=>TILES.map((t,k)=>k+1<TILES.length?t:{...t,near:far+72})
// Metres that water may rise or sink before tiles are looked for anew: those
// that it comes to by then are there already.
const AHEAD=.5
const APRON=2
const away=(b,[x,z])=>Math.hypot(Math.max(b[0]-x,0,x-b[2]),Math.max(b[1]-z,0,z-b[3]))
const meet=(a,b)=>a[2]>b[0]&&a[0]<b[2]&&a[3]>b[1]&&a[1]<b[3]

// Page time that is handed out: `turn` waits once it is spent.
export function pacer(){
  const free=pieces(10)
  let left=0,since=0,waiting=[]
  const p={hurry:true,
    grant(ms){left=ms;since=performance.now();const w=waiting;waiting=[];for(const go of w)go()},
    turn(){
      if(p.hurry)return free.turn()
      const now=performance.now()
      left-=now-since;since=now
      if(!(left>0))return new Promise(go=>waiting.push(go))
    },
    // Wait for the next frame, whatever is left of this one.
    frame:()=>p.hurry?null:new Promise(go=>waiting.push(go)),
    rush(on){p.hurry=on;if(on){const w=waiting;waiting=[];for(const go of w)go()}}}
  return p
}

// add, remove, changed: what to do with the resting water of a tile
// (water.js). deep: metres of still water over which the ground no longer
// matters. settle: how rivers are run to rest, or false: they stay as the
// plan first has them. turns: how the bodies of water stand now (turns.js).
// floods: what was let loose in play (floods.js), or null.
export function waterPager({plan,renderer,add,remove,changed,turns,tiles=TILES,deep=3,settle={},page=2,steps=12,floods=null}){
  const device=renderer.backend.device,have=new Map(),needed=new Map(),work=pacer()
  const how=settle?{coarse:40,seconds:20,average:10,near:120,first:45,...settle}:null
  let eye=null,seen=null,list=[],making=false,settling=false,rushing=0,failed=null,made=0,ms=0
  const keyOf=(t,i,j)=>t+':'+i+':'+j,boxOf=(t,i,j)=>{const s=tiles[t].size;return [i*s,j*s,(i+1)*s,(j+1)*s]}

  // Whether there is anything on a tile that needs it; null: not known yet.
  function needs(t,i,j){
    const key=keyOf(t,i,j),known=needed.get(key)
    if(known!==undefined)return known
    // (As far as wider cells carry the level of water beyond its edge.)
    const b=boxOf(t,i,j),by=t+1<tiles.length?Math.max(1,2*tiles[t+1].cell):1,grown=[b[0]-by,b[1]-by,b[2]+by,b[3]+by]
    const loose=!!floods?.touches(...grown)
    let yes=loose||plan.touches(...grown)
    if(yes&&!loose&&t===0&&!plan.rivers.some(r=>r.holds(...grown))){
      // Still water: only along its shore and over ground that shows.
      const s=tiles[1].size,wide=have.get(keyOf(1,Math.floor(b[0]/s),Math.floor(b[1]/s)))
      if(!wide?.ready)return null
      yes=false
      if(wide.water){
        const {region:r}=wide.water,c=r.cell,i0=Math.floor((grown[0]-r.origin[0])/c),j0=Math.floor((grown[1]-r.origin[1])/c),n=Math.ceil((grown[2]-grown[0])/c)
        let wet=false,high=false
        for(let v=Math.max(0,j0);v<=Math.min(r.height-1,j0+n);v++)for(let u=Math.max(0,i0);u<=Math.min(r.width-1,i0+n);u++){
          const k=v*r.width+u,d=r.depth[k],b=r.body[k]
          if(d>0){wet=true;if(d+1000*turns.rise(b,(r.bed[k]+d)/1000)<deep*1000+500*AHEAD)high=true}
          else{high=true;if(r.need&&r.need[k]<turns.rise(b,r.over[k])+AHEAD)wet=true}
        }
        yes=wet&&high
      }
      // A pool too small for the wider cells to know of.
      yes||=plan.bodies.some(q=>q.type==='lake'&&q.holds(...grown)&&q.box[2]-q.box[0]<40)
    }
    needed.set(key,yes)
    return yes
  }
  // What has to be there with the eye where it is, nearest first.
  function look(){
    if(!eye||seen&&Math.hypot(eye[0]-seen[0],eye[1]-seen[1])<4&&!look.again)return
    seen=[...eye];look.again=false;list=[]
    tiles.forEach(({size,near},t)=>{
      for(let j=Math.floor((eye[1]-near)/size);j<=Math.floor((eye[1]+near)/size);j++)for(let i=Math.floor((eye[0]-near)/size);i<=Math.floor((eye[0]+near)/size);i++){
        const box=boxOf(t,i,j),d=away(box,eye)
        if(d>near)continue
        const yes=needs(t,i,j)
        if(yes)list.push({key:keyOf(t,i,j),t,i,j,box,rank:d/near+(t===0?.15:0)})
        else if(yes===null)look.again=true
      }
    })
    list.sort((a,b)=>a.rank-b.rank)
    for(const [key,tile] of have)if(away(tile.box,eye)>1.3*tiles[tile.t].near+16){
      have.delete(key)
      if(tile.water)remove(tile.water)
    }
  }
  const missing=()=>{look();return list.find(q=>!have.has(q.key))??null}
  const stale=()=>[...have.values()].filter(t=>t.ready&&t.stale).sort((a,b)=>(b.off>.02)-(a.off>.02)||away(a.box,eye)-away(b.box,eye))[0]??null

  const also=(...box)=>!!floods?.touches(...box)
  // Land alone, if somebody has read it already.
  async function land(area,box){
    if(!floods||plan.touches(box[0]-1,box[1]-1,box[2]+1,box[3]+1))return null
    const bed=await floods.land(area)
    if(!bed)return null
    const region=liquidRegion(area)
    region.bed.set(bed);region.body=new Uint8Array(bed.length);region.touch()
    return region
  }
  // Only some boxes of a tile are to be made anew: something is coming there.
  const LISTS={hold:0,rough:0,body:0,need:Infinity,over:0,falling:0}
  async function patch(tile,parts){
    const r=tile.water.region,{cell,origin:[ox,oz],width:w,height:h}=r
    for(const b of parts){
      const i0=Math.max(0,Math.floor((b[0]-ox)/cell)-1),j0=Math.max(0,Math.floor((b[1]-oz)/cell)-1),i1=Math.min(w,Math.ceil((b[2]-ox)/cell)+1),j1=Math.min(h,Math.ceil((b[3]-oz)/cell)+1)
      if(i1<=i0||j1<=j0)continue
      const p=await plan.compose({origin:[ox+i0*cell,oz+j0*cell],cell,width:i1-i0,height:j1-j0},{work,also})
      for(const name in LISTS)if(p[name]&&!r[name])r[name]=new p[name].constructor(w*h).fill(LISTS[name])
      for(let j=j0;j<j1;j++){
        const from=(j-j0)*(i1-i0),to=j*w+i0
        for(const name of ['bed','depth','flowX','flowZ','foam','kind'])r[name].set(p[name].subarray(from,from+i1-i0),to)
        for(const name in LISTS)if(r[name])if(p[name])r[name].set(p[name].subarray(from,from+i1-i0),to);else r[name].fill(LISTS[name],to,to+i1-i0)
      }
    }
    await tile.water.readSlowly(work)
    if(have.get(tile.key)===tile)changed(tile.water)
  }

  // Whether a wider tile lets water on to this one. Where it is dry itself it
  // has to be there then, to say so.
  const reached=q=>{
    if(q.t+1>=tiles.length)return false
    const s=tiles[q.t+1].size,wide=have.get(keyOf(q.t+1,Math.floor(q.box[0]/s),Math.floor(q.box[1]/s)))
    return !wide?.ready||!!wide.water?.nears(...q.box)
  }

  async function make(q){
    const {cell,size}=tiles[q.t],began=performance.now(),n=size/cell+2*APRON
    const tile=have.get(q.key)??{...q,ready:false,water:null}
    have.set(q.key,tile)
    const parts=tile.parts
    tile.stale=false;tile.parts=null
    if(parts?.length&&tile.water&&q.t){await patch(tile,parts);tile.off=0;made++;ms+=performance.now()-began;return}
    const area={origin:[q.box[0]-APRON*cell,q.box[1]-APRON*cell],cell,width:n,height:n}
    const region=await land(area,q.box)??await plan.compose(area,{work,also})
    let wet=also(...q.box)
    for(let k=0;k<region.depth.length&&!wet;k++)wet=region.depth[k]>0||region.need?.[k]<Infinity
    if(tile.water){
      const old=tile.water.region
      for(const name of ['bed','depth','flowX','flowZ','foam','kind'])old[name].set(region[name])
      for(const name of ['hold','rough','body','need','over','falling'])old[name]=region[name]
      await tile.water.readSlowly(work)
      if(have.get(q.key)===tile)changed(tile.water)
    }else if(wet||reached(q)){
      const water=restingWater(region,{hold:0,holdAt:q.t?[]:plan.held.filter(h=>away(q.box,[h.x,h.z])<h.radius),later:true,turns})
      await water.readSlowly(work)
      water.uniform(device)
      // (Dropped again while it was made.)
      if(have.get(q.key)!==tile){water.dispose();return}
      tile.water=water;add(water)
    }
    tile.ready=true;tile.off=0;made++;ms+=performance.now()-began
    look.again=true
  }
  async function makeAll(){
    if(making)return
    making=true
    try{
      for(;;){
        const q=missing()??stale()
        if(!q)break
        await make(q);await work.turn()
      }
    }catch(e){failed=e;console.error(e)}
    making=false
  }
  // The next stretch of a river to run to rest.
  // (Before the first frame only what the live water touches; the rest while
  // the game runs, long before anyone gets there.)
  const unsettled=()=>!how||!eye?null:plan.reaches.filter(r=>!r.result&&away(r.box,eye)<(rushing?how.first:how.near)).sort((a,b)=>away(a.box,eye)-away(b.box,eye))[0]??null
  async function settleAll(){
    if(settling)return
    settling=true
    try{
      for(let r;(r=unsettled());){
        const region=await plan.compose(r.area,{work}),{near:_,first:__,...options}=how
        r.river.close(r,region)
        r.stats=await settleWater(renderer,region,{springs:r.springs,ends:r.ends,...options,
          batch:n=>work.hurry?24:Math.max(1,Math.round(steps/n)),rest:async()=>{if(work.hurry)await device.queue.onSubmittedWorkDone();else await work.frame()}})
        r.river.keep(r,region)
        for(const t of have.values())if(t.ready&&meet(t.box,r.box)){t.stale=true;t.parts=null}
        makeAll();await work.turn()
      }
    }catch(e){failed=e;console.error(e)}
    settling=false
  }
  const done=()=>!missing()&&!stale()&&!unsettled()&&!making&&!settling
  // Where something has come to that was let loose: more tiles, or more of
  // those that are there.
  let spread=null,touched=new Set()
  function reach(){
    if(!floods||floods.spread===spread)return
    spread=floods.spread
    const now=floods.touched
    for(const {key,box} of now)if(!touched.has(key))for(const t of have.values())if(meet(t.box,box)){
      // (One that waits to be made anew as a whole does not need this.)
      if(!t.stale||t.parts)(t.parts??=[]).push(box)
      t.stale=true
    }
    touched=new Set(now.map(q=>q.key));needed.clear();look.again=true
  }
  // Water that has risen or sunk needs other tiles.
  const stood=new Map()
  function compare(){
    if(!turns.moving&&stood.size)return
    let far=!stood.size
    for(const b of plan.bodies)if(b.index&&Math.abs(turns.rise(b.index,b.level??0)-(stood.get(b.index)??0))>.5*AHEAD)far=true
    if(!far)return
    for(const b of plan.bodies)stood.set(b.index,turns.rise(b.index,b.level??0))
    needed.clear();look.again=true
  }
  // The water in a cell of a region as it stands now: its level, metres, the
  // depth and how much faster it runs than at rest; null: none.
  function now(r,c){
    const b=r.body?r.body[c]:0,d=r.depth[c],bed=r.bed[c]/1000
    if(d>0){const l=bed+d/1000,y=l+turns.rise(b,l);return y>bed?{level:y,depth:y-bed,speed:turns.speed(b),body:b}:null}
    if(!(r.need?.[c]<Infinity))return null
    const l=r.over[c],rise=turns.rise(b,l),over=rise-r.need[c]
    if(!(over>0))return null
    const y=filled(l+rise,bed,over)
    return y>bed?{level:y,depth:y-bed,speed:0,body:b}:null
  }
  return {plan,tiles:have,
    // Once a frame, where the eye is.
    update(at,unseen=false){
      eye=at;compare();reach()
      if(work.hurry&&!rushing)work.rush(false)
      if(!making&&(missing()||stale()))makeAll()
      if(!settling&&unsettled())settleAll()
      // (thrice as much while some lie on a ground that is no more, eight times while nobody sees it: unseen)
      work.grant([...have.values()].some(t=>t.off>.02)?(unseen?8:3)*page:page)
    },
    // All that the eye at `at` needs, as fast as it goes.
    async settled(at){
      eye=at;compare();reach();look.again=true;rushing++;work.rush(true)
      try{
        while(!done()){
          makeAll();settleAll()
          await new Promise(go=>setTimeout(go,4))
          if(failed)throw failed
        }
      }finally{rushing--}
    },
    get busy(){return !done()},
    // The ground or the plan changed: every tile in the box is made anew. off: how much of one is
    // no longer as it lies (0 … 1), those that are wrong first.
    changed(box=null,off=null){needed.clear();look.again=true;for(const t of have.values())if(!box||meet(t.box,box)){t.stale=true;t.parts=null;t.off=off?off(t):0}},
    get wrong(){return [...have.values()].some(t=>t.off>.02)},
    // The water drawn at a place, from the finest tile that is there: null
    // where it is dry, undefined where nothing is known yet.
    at(x,z){
      for(let t=0;t<tiles.length;t++){
        const s=tiles[t].size,tile=have.get(keyOf(t,Math.floor(x/s),Math.floor(z/s))),r=tile?.water?.region
        if(tile?.ready&&!r)return null
        if(!r)continue
        const k=r.at(x,z),here=k<0?null:now(r,k)
        if(!here)return null
        // Between the middles of the wet cells around it.
        const {origin:[ox,oz],cell,width:n,height:m}=r,u=(x-ox)/cell-.5,v=(z-oz)/cell-.5,i=Math.floor(u),j=Math.floor(v)
        let sum=0,level=0,depth=0,fx=0,fz=0
        for(let q=0;q<4;q++){
          const a=i+(q&1),b=j+(q>>1)
          if(a<0||b<0||a>=n||b>=m)continue
          const c=b*n+a,w=(q&1?u-i:1-u+i)*(q>>1?v-j:1-v+j),s=w>0?now(r,c):null
          if(!s)continue
          sum+=w;level+=w*s.level;depth+=w*s.depth;fx+=w*s.speed*r.flowX[c]/1000;fz+=w*s.speed*r.flowZ[c]/1000
        }
        return {level:level/sum,depth:depth/sum,flow:[fx/sum,fz/sum],body:here.body}
      }
    },
    // The ground there with what stands on it, from the finest tile only:
    // undefined where there is none.
    bed(x,z){
      const s=tiles[0].size,r=have.get(keyOf(0,Math.floor(x/s),Math.floor(z/s)))?.water?.region
      if(!r)return
      const {origin:[ox,oz],cell,width:n,height:m,bed}=r,u=Math.min(Math.max((x-ox)/cell-.5,0),n-1.001),v=Math.min(Math.max((z-oz)/cell-.5,0),m-1.001),i=Math.floor(u),j=Math.floor(v),k=j*n+i
      const y=(bed[k]*(1-u+i)+bed[k+1]*(u-i))*(1-v+j)+(bed[k+n]*(1-u+i)+bed[k+n+1]*(u-i))*(v-j)
      return y<9e5?y/1000:undefined
    },
    stats:()=>({tiles:tiles.map((_,t)=>[...have.values()].filter(q=>q.t===t&&q.water).length),made,ms:Math.round(ms),
      settled:plan.reaches.filter(r=>r.result).length,stretches:plan.reaches.length,runs:plan.reaches.filter(r=>r.stats).map(r=>({key:r.key,ms:r.stats.ms,change:+r.stats.change.toFixed(3),volume:Math.round(r.stats.volume)})),
      megabytes:+([...have.values()].reduce((a,q)=>a+(q.water?.bytes??0),0)/2**20).toFixed(1)})}
}
