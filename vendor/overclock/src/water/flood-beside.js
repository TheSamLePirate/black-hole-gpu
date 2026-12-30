// The simulation of water let loose (flood-sim.js) beside the page. A broken
// dam takes some milliseconds sixteen times a second, and no frame should wait
// for that: a worker does the work and sends for every tick what whoever draws
// or asks needs, pictures of the tiles (flood-pictures.js).
//
//   const sim = floodBeside({cell, ..., sea, held}, () => new Worker(...))   on the page
//   serveFlood(self)                                                        in the worker
//
// floods.js uses it as it uses a floodSim. The numbers are the same to the
// last digit; what differs is when they are here. An event is worked in while
// the page goes on, and until then all is as if it had not happened yet. What
// was before the last second the page does not know any more.
//
// Messages to the worker: begin, take (the ground of a tile), apply, drop,
// load, run, host, forget. Each that changes what comes has a number, `seq`;
// an answer says which of them it takes into account, `heard`.
import {floodSim,floodRate,tidy,arrange,keyOf,TILE} from './flood-sim.js'
import {coarse,floodPictures} from './flood-pictures.js'

const SIZE=TILE*TILE*16

// ---------------------------------------------------------------- the page
// spawn: () => a Worker, or anything with postMessage and onmessage. It is
// asked for with the first event, or the first ground. Where it does not
// start the page has to do the work after all, a little at a time.
export function floodBeside({cell=1,rough,soak,most=36,window=3,sea=0,held=[]}={},spawn){
  const rate=floodRate(cell),span=TILE*cell,known=new Map(),frames=[],spare=[],seen=new Set()
  let port=null,said=[],events=[],shaping=[],lacks=[],waiting=[],snapshot,fault=null
  let want=-Infinity,asked=0,heard=0,loaded=0,marks=0,version=0,since=-Infinity,volume=0,cost=0
  let lost=false,stuck=false,still=true,hosts=false,renew=false,ended=false
  function listen(p){
    port=p
    p.onmessage=({data})=>{said=null;hear(data)}
    p.onerror=e=>{if(ended)return;if(said)instead(e);else fail(e?.message)}
  }
  function instead(e){
    console.warn('Water let loose is worked out on the page: its worker did not start. '+(e?.message??''))
    const {port1,port2}=new MessageChannel()
    serveFlood(port2,3);listen(port1);for(const m of said)port1.postMessage(m)
  }
  // (Until it has answered once nothing is given away for good.)
  // (And once it is over nothing starts it again, like a tile whose ground
  // was still on its way.)
  function tell(message,give){
    if(ended)return
    if(!port){
      try{listen(spawn())}catch(e){instead(e)}
      tell({do:'begin',cell,rough,soak,most,window,sea,held})
    }
    said?.push(message)
    port.postMessage(message,said?[]:give)
  }
  function fail(e){fault=Error('Water let loose: '+e);console.error(fault);woken()}
  const woken=()=>{const l=waiting;waiting=[];for(const go of l)go()}
  const last=()=>frames[frames.length-1]
  // Buffers go back and forth. A picture is given back when no tick has it.
  function hold(tiles,key,q){tiles.set(key,q);q.p.uses++}
  function release(f){for(const {p} of f.tiles.values())if(--p.uses===0)spare.push(p.data.buffer)}
  function hear(m){
    if(m.here)return
    if(m.error){fail(m.error);return}
    lacks=m.lacks
    for(const key of m.forgotten)known.delete(key)
    for(const t of known.values())t.soon=m.soon.includes(t.key)
    // (What it says of the time before somebody else's state came counts no more.)
    if(m.heard>=loaded){
      heard=m.heard;({since,lost,volume,still,cost}=m);stuck=m.waits
      if(renew){while(frames.length)release(frames.pop());renew=false}
      for(const f of m.frames)add(f)
      if(m.gone.length){events=events.filter(e=>!m.gone.includes(e.id));shaping=arrange(events)}
      if(m.snapshot!==undefined)snapshot=m.snapshot
    }
    version++;woken()
  }
  function add({tick,tiles}){
    // (A late event: these ticks went otherwise.)
    while(frames.length&&last().tick>=tick)release(frames.pop())
    const before=last(),now=new Map(),picture=p=>p&&{data:new Float32Array(p.data),fast:p.fast,deep:p.deep,mark:++marks,uses:0}
    for(const {key,open,p,rest} of tiles){
      const was=before?.tiles.get(key)
      if(rest&&before&&!was)hold(before.tiles,key,{p:picture(rest),open:false})
      const own=picture(p)??was?.p
      if(own)hold(now,key,{p:own,open})
    }
    frames.push({tick,tiles:now})
    while(frames.length>2&&frames[1].tick<=tick-rate)release(frames.shift())
    for(const t of known.values())t.isOpen=!!now.get(t.key)?.open
  }
  const frameAt=n=>{for(let k=frames.length-1;k>=0;k--)if(frames[k].tick<=n)return frames[k];return frames[0]}
  const sim={cell,rate,span,known,
    get fault(){return fault},
    get tick(){return last()?.tick??-Infinity},
    // (It may have got as far as it was told to.)
    get since(){return Math.max(since,want-Math.round(window*rate))},
    // The first tick that can still be asked for.
    get first(){return frames[0]?.tick??-Infinity},
    get lost(){return lost},
    get waits(){return heard<loaded||stuck},
    // Whether something has not been worked in yet.
    get behind(){return heard<asked},
    get still(){return still&&heard>=asked},
    get version(){return version},
    get events(){return events.map(({halt,...e})=>e)},
    get shapes(){return shaping},
    get pours(){return events.filter(e=>e.type==='pour')},
    get open(){return [...known.values()].filter(t=>t.isOpen)},
    // Milliseconds that a tick takes there.
    get cost(){return cost},
    volume:()=>volume,
    apply(e){
      if(seen.has(e.id))return false
      events.push(tidy(e));seen.add(e.id);shaping=arrange(events)
      tell({do:'apply',e,seq:++asked})
      return true
    },
    drop(id){
      if(!events.some(e=>e.id===id))return
      events=events.filter(e=>e.id!==id);seen.delete(id);shaping=arrange(events)
      tell({do:'drop',id,seq:++asked})
    },
    // It goes on by itself up to `target`, and `ahead` ticks more. Whether it
    // is there, with all that it was told.
    run(target,until,ahead=0){
      if(ended)return true
      if(target+ahead>want){want=target+ahead;const back=spare.splice(0);tell({do:'run',to:want,back},back)}
      return sim.tick>=target&&!sim.behind&&!sim.waits
    },
    // Resolves with the next answer.
    news:()=>new Promise(go=>waiting.push(go)),
    needs:()=>ended?[]:lacks.filter(q=>!known.has(keyOf(q.a,q.b))),
    has:(a,b)=>known.has(keyOf(a,b)),
    keeps:id=>events.some(e=>e.id===id),
    tile:(a,b)=>known.get(keyOf(a,b))??null,
    // The ground of a tile and the water at rest on it (a liquidRegion).
    take(a,b,r){
      const key=keyOf(a,b)
      if(known.has(key))return
      known.set(key,{a,b,key,x:a*span,z:b*span,isOpen:false,soon:false,millimetres:r.bed})
      const {origin,depth,flowX,flowZ,body}=r,bed=r.bed.slice()
      tell({do:'take',a,b,region:{origin:[...origin],bed,depth,flowX,flowZ,body}},[bed,depth,flowX,flowZ,body].map(l=>l.buffer))
    },
    forget(keep=2*most,near=()=>false){
      const keys=[]
      for(const t of known.values()){if(known.size-keys.length<=keep)break;if(!t.isOpen&&!t.soon&&!near(t))keys.push(t.key)}
      if(keys.length)tell({do:'forget',keys})
    },
    // The state for somebody who comes late (flood-sim.js), as it was within
    // the last second or so. undefined: ask again a little later.
    save(){
      if(!asked)return null
      if(!hosts){hosts=true;tell({do:'host'})}
      return snapshot
    },
    load(s,list=[]){
      s??={tick:-Infinity,cell,tiles:[]}
      if(s.cell!==cell||!Array.isArray(s.tiles))throw TypeError('Flood: this is no state of a flood on cells of '+cell+' m')
      events=list.map(tidy)
      for(const e of events)seen.add(e.id)
      shaping=arrange(events)
      // (Nothing was let loose so far, here or there.)
      if(!asked&&!list.length&&!s.tiles.length)return sim
      loaded=++asked;renew=true;lost=false;snapshot=undefined
      tell({do:'load',state:s,list,seq:asked})
      return sim
    },
    state:(t,n=sim.tick)=>t&&frameAt(n)?.tiles.get(t.key)?.open?t:null,
    there:(t,n)=>!!frameAt(n)?.tiles.get(t.key)?.open,
    picture(t,n){
      let q=frameAt(n)?.tiles.get(t.key)
      for(let k=frames.length-1;k>=0&&!q;k--)q=frames[k].tiles.get(t.key)
      return q?.p??null
    },
    dispose(){ended=true;port?.terminate?.();port?.close?.();port=null;woken()}
  }
  return sim
}

// -------------------------------------------------------------- the worker
// slice: milliseconds after which it looks whether there is something new.
export function serveFlood(port,slice=8){
  const now=()=>performance.now(),spare=[],sent=new Map()
  let sim=null,pictures=null,land=null
  let want=-Infinity,heard=0,took=0,goal=-Infinity,made=-Infinity,ids=[],gone=[],forgotten=[],batch=[]
  let running=false,fresh=false,hosts=false,fact=false,saved='',cost=0,spent=0
  const on={
    begin({sea,held,do:_,...options}){sim=floodSim(options);sim.lazy=true;pictures=floodPictures(sim);land={cell:options.cell,sea,held}},
    take({a,b,region}){sim.give(a,b,coarse(region,land));fact=true},
    apply({e,seq}){if(sim.apply(e))ids.push(e.id);heard=seq;fact=true},
    drop({id,seq}){sim.drop(id);ids=ids.filter(i=>i!==id);heard=seq;fact=true},
    load({state,list,seq}){sim.load(state,list);ids=list.map(e=>e.id);waste(batch);batch=[];sent.clear();made=-Infinity;saved='';heard=seq;fresh=fact=true},
    run({to,back}){want=Math.max(want,to);spare.push(...back)},
    host(){hosts=fact=true;saved=''},
    forget({keys}){sim.forget(0,t=>!keys.includes(t.key));forgotten.push(...keys.filter(key=>!sim.known.has(key)));fact=true}
  }
  port.onmessage=({data})=>{try{on[data.do](data);go()}catch(e){wrong(e)}}
  const wrong=e=>port.postMessage({error:String(e?.stack??e)})
  const buffers=frames=>frames.flatMap(f=>f.tiles.flatMap(q=>[q.p,q.rest])).filter(Boolean).map(p=>p.data)
  const waste=frames=>spare.push(...buffers(frames))
  function draw(t,n){const data=new Float32Array(spare.pop()??new ArrayBuffer(SIZE));return {data:data.buffer,...pictures.draw(t,n,data)}}
  // The tiles that are open now, each with its picture unless that is the same
  // as in the tick before, and those that have just closed.
  function frame(){
    const n=sim.tick,tiles=[],before=made
    for(const t of sim.known.values()){
      const open=!!sim.state(t,n),was=sent.get(t.key)
      if(!open&&!was)continue
      const marks=pictures.marksOf(t,n)
      // (Whoever is between two ticks needs both, also of one that has just opened.)
      const rest=open&&before>-Infinity&&!sim.state(t,before)?draw(t,before):null
      tiles.push({key:t.key,open,p:was&&was.every((m,q)=>m===marks[q])?null:draw(t,n),rest})
      if(open)sent.set(t.key,marks);else sent.delete(t.key)
    }
    made=n
    return {tick:n,tiles}
  }
  // done: whether what it was told is in what it says.
  function answer(done){
    const second=Math.floor(sim.tick/sim.rate)+' '+sim.still
    let snapshot
    if(done)took=heard
    if(hosts&&done&&second!==saved){saved=second;snapshot=sim.save()}
    // (What is over is over for whoever sends states only together with one.)
    if(!hosts||snapshot!==undefined){gone=ids.filter(id=>!sim.keeps(id));ids=ids.filter(id=>sim.keeps(id))}
    const lacks=sim.needs(),soon=[]
    for(const t of sim.known.values())if(t.soon)soon.push(t.key)
    const frames=done?batch.splice(0):[]
    port.postMessage({heard:took,frames,lacks,soon,gone,forgotten,snapshot,since:sim.since,lost:sim.lost,waits:sim.waits,still:sim.still,volume:sim.volume(),cost},buffers(frames))
    gone=[];forgotten=[];fact=false
  }
  async function go(){
    if(running)return
    running=true
    try{
      let start=now()
      for(;;){
        // A late event took it back: what was made of the ticks since then is
        // void, and is made anew up to where it was before anybody hears of it.
        if(sim.tick<made){
          goal=Math.max(goal,made);waste(batch.filter(f=>f.tick>sim.tick));batch=batch.filter(f=>f.tick<=sim.tick)
          sent.clear();made=batch.length?batch[batch.length-1].tick:sim.tick
        }
        if(fresh&&want>-Infinity){goal=want;fresh=false}
        if(sim.waits||want>sim.tick){
          // (Of what is older than a second nobody needs to hear.)
          const from=sim.tick>-Infinity?sim.tick+1:Math.min(...sim.events.map(e=>e.tick))
          const next=Math.min(want,Math.max(from,want-sim.rate)),began=now(),was=sim.tick
          if(want>-Infinity&&sim.run(next,()=>now()-start>slice)){
            batch.push(frame())
            const t=spent+now()-began,n=was>-Infinity?sim.tick-was:1
            cost+=(t/n-cost)*(cost>0?Math.min(1,n/16):1);spent=0
            if(sim.tick>=goal)answer(true)
          }else if(want===-Infinity||sim.waits||sim.needs().some(q=>q.now)){
            // It needs ground, and goes on when that comes.
            answer(false);break
          }else spent+=now()-began
        }else{
          if(fact)answer(true)
          break
        }
        if(now()-start>slice){await breathe();start=now()}
      }
    }catch(e){wrong(e)}finally{running=false}
  }
  port.postMessage({here:true})
}
// Lets what has come in be heard.
const breathe=globalThis.setImmediate?()=>new Promise(go=>setImmediate(go)):
  ()=>new Promise(go=>{const c=new MessageChannel();c.port1.onmessage=()=>{c.port1.close();go()};c.port2.postMessage(0)})
