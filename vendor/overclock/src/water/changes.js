// What happens to the water in play, as a short list of plain records: the
// level of a lake or of the sea, how much a river carries, how high the
// waves go, how hard it blows and rains; what is let loose at a place, poured,
// drained, walled up or broken open (floods.js); and the storms that come up over
// a sea (sea-winds.js). Nothing else about the water is ever sent.
//
//   const list = waterChanges({'lake.level': 12, 'river.flow': 3, rain: 0})
//   list.change({'lake.level': 9.5}, {time: 40, over: 20})
//   list.at('lake.level', 50)            10.75, on every machine
//   list.act({type: 'pour', at: [3, 8], volume: 60}, {time: 41, over: 3})
//
// A value at a time follows from the records up to that time and from nothing
// else: not from when they arrived, in which order or how often, nor from
// anybody's frame rate. Who asks for a moment that has passed gets what was
// true then: a server that looks back, a client that is ahead and is
// corrected.
//
// Sending them, whatever is lost, late, doubled or overtaken on the way:
//
//   whoever decides    const m = list.news(client.water); if (m) send(m)
//   everybody else     list.receive(m), and send back `list.have` now and then
//
// `client.water` is the last `have` that came back, or undefined for someone
// who just came in: he gets all of it. All messages are plain JSON.
//
//   record    {id, n, time, over, set: {name: value, ...}}  time, over: seconds
//          or {id, n, time, over, do: {type, ...}}
//   snapshot  {n, base: {name: value}, list: [record, ...], since, flood}
//
// flood: how the water that was let loose stands (flood-sim.js), for whoever
// was not there or missed so much that he cannot work it out any more.
//
// Only + - * / of ordinary numbers: no two machines round differently.

const ease=(a,b,s)=>s>=1?b:s<=0?a:a+(b-a)*(s*s*(3-2*s))
// What a value is at a time that went from `from` on through changes {time, over, to}, in order.
export function valueAt(from,changes,time){
  let to=from,t0=0,over=0
  for(const c of changes){
    if(c.time>time)break
    from=over>0?ease(from,to,(c.time-t0)/over):to
    to=c.to;t0=c.time;over=c.over
  }
  return over>0?ease(from,to,(time-t0)/over):to
}
const NONE=Object.freeze([])
// By time; those of the same moment by their names, so that all agree.
const before=(a,b)=>a.time-b.time||(a.id<b.id?-1:a.id>b.id?1:0)
const copy=c=>c.do?{...c,do:{...c.do}}:{...c,set:{...c.set}}
const alike=(a,b)=>a.time===b.time&&a.over===b.over&&JSON.stringify(a.do)===JSON.stringify(b.do)

// base: every name there is, with its value at the start. limits: {name:
// [least, most]}. floods: who works out what is let loose (floods.js), storms: who
// keeps the storms (`seaStorms`); without them there is no such thing.
export function waterChanges(base,{limits={},floods=null,storms=null}={}){
  let start={...base},since=-Infinity     // what was true at the oldest moment that still counts
  let records=[],acts=[],byName=new Map(),known=new Set(),settled=new Map(),version=0,follows=false
  // made: the number of the last record; have: all up to this one are here;
  // folded: the last one that went into the start.
  let made=0,have=0,folded=0,ahead=new Set()
  // Who an event belongs to, and whether anybody still has to know of it.
  const keeper=r=>storms?.knows(r.do.type)?storms:floods
  const stays=r=>keeper(r)===storms?storms.keeps(r,since):floods.keeps(r.id)
  const takeBack=r=>{if(keeper(r)===storms)storms.drop(r);else floods.drop(r.id);version++}

  function sort(){
    records.sort(before);byName=new Map()
    for(const c of records)for(const [name,to] of Object.entries(c.set))(byName.get(name)??byName.set(name,[]).get(name)).push({id:c.id,time:c.time,over:c.over,to})
    version++
  }
  function check(c){
    if(!c||typeof c.id!=='string'&&typeof c.id!=='number')throw TypeError('Water: a change needs an id')
    if(!Number.isFinite(c.time)||!Number.isFinite(c.over)||c.over<0)throw TypeError('Water: a change needs a time and how long it takes, in seconds')
    if(c.do){
      const of=keeper(c)
      if(!of)throw TypeError('Water: nothing can be let loose here')
      return of.check(c)
    }
    if(!c.set||!Object.keys(c.set).length)throw TypeError('Water: a change without anything in it')
    for(const [name,to] of Object.entries(c.set)){
      if(!Object.hasOwn(start,name))throw RangeError(`Water: there is no "${name}" here, only ${Object.keys(start).join(', ')}`)
      if(!Number.isFinite(to))throw TypeError(`Water: ${name} has to be a number`)
    }
    return c
  }
  function put(c){
    const r=copy(c)
    known.add(r.id)
    if(r.do){acts.push(r);keeper(r).apply(r);version++;return}
    for(const name of Object.keys(r.set)){
      // (Something later is in the start already.)
      const l=settled.get(name)
      if(l&&before(l,r)>0){delete r.set[name];continue}
      if(limits[name])r.set[name]=Math.min(limits[name][1],Math.max(limits[name][0],r.set[name]))
    }
    if(Object.keys(r.set).length)records.push(r)
  }
  // Takes a record that may have come before. Whether it was new.
  function take(c){
    const {n}=c
    if(known.has(c.id)||n<=have||ahead.has(n))return false
    if(n>have){ahead.add(n);made=Math.max(made,n);while(ahead.delete(have+1))have++}
    put(c)
    return true
  }
  // What was over by `since` goes into the start.
  function fold(){
    const last=new Map()
    for(const [name,list] of byName)for(let k=list.length-1;k>=0;k--){
      // The last that came to its end by then, and before another took over.
      const c=list[k],end=c.time+c.over
      if(end<=since&&!(list[k+1]?.time<end)){start={...start,[name]:c.to};settled.set(name,{time:c.time,id:c.id});last.set(name,k);break}
    }
    if(!last.size)return
    const seen=new Map(),left=[]
    for(const c of records){
      const set={}
      for(const [name,to] of Object.entries(c.set)){
        const k=seen.get(name)??0;seen.set(name,k+1)
        if(!(k<=last.get(name)))set[name]=to
      }
      if(Object.keys(set).length)left.push({...c,set})
      if(Object.keys(set).length<Object.keys(c.set).length)folded=Math.max(folded,c.n??0)
    }
    records=left;sort()
  }
  // What was let loose and is over, and too long ago for anybody to ask.
  function leave(){
    const gone=new Set(acts.filter(r=>!stays(r)))
    if(!gone.size)return
    for(const r of gone){folded=Math.max(folded,r.n??0);if(keeper(r)===storms)storms.drop(r)}
    acts=acts.filter(r=>!gone.has(r))
  }
  const api={
    names:Object.keys(start),
    // Goes up with every change, for whoever keeps what he has worked out.
    get version(){return version},
    get have(){return have},
    // What was over by then is in the start.
    get since(){return since},
    get list(){return records.map(copy)},get acts(){return acts.map(copy)},
    at:(name,time)=>valueAt(start[name],byName.get(name)??NONE,time),
    // The same as plain data for `valueAt`, for whoever works it out somewhere else.
    said:name=>({from:start[name],changes:(byName.get(name)??NONE).map(({time,over,to})=>({time,over,to}))}),
    // Something happens at `time` and takes `over` seconds. Returns its
    // record. An id of your own makes it one and the same change however often
    // it is made (a lever that two players pull at once).
    // For whoever decides. Somebody who listens to another may guess ahead
    // under the id that the real record will have; it takes the place of his.
    change(set,{time,over=0,id=`${made+1}@${time}`}={}){
      const c=check({id,...(follows?{}:{n:made+1}),time,over,set})
      if(!known.has(id)){
        if(time<=since)throw RangeError(`Water: what was true at ${time} s is settled; changes have to come after ${since} s`)
        take(c);sort()
      }
      return copy(records.find(r=>r.id===id)??c)
    },
    // The same for something that is let loose at a place: {type: 'pour', ...}
    // (floods.js), and for a storm. An id counts once; it is what a `stop` or a
    // `calm` names.
    act(what,{time,over=0,id=`${made+1}@${time}`}={}){
      const c=check({id,...(follows?{}:{n:made+1}),time,over,do:what})
      if(!known.has(id)){
        if(keeper(c)===storms?time<=since:floods.past(time))throw RangeError(`Water: ${time} s is too long ago for anything to happen then`)
        take(c)
      }
      return copy(acts.find(r=>r.id===id)??c)
    },
    // What somebody lacks who has everything up to number `n`, or null:
    // nothing, or it is not here yet and will be when asked again (`snapshot`).
    news(n){
      if(n>=made)return null
      leave()
      return n>=folded?[...records,...acts].filter(c=>c.n>n).sort((a,b)=>a.n-b.n).map(copy):api.snapshot()
    },
    // Takes in a record, a list of them or a snapshot. Returns whether
    // anything was new.
    receive(message){
      follows=true
      if(message&&!Array.isArray(message)&&message.base)return api.restore(message)
      let fresh=false
      for(const c of (Array.isArray(message)?message:[message]).map(check)){
        const guess=records.findIndex(r=>r.id===c.id&&r.n===undefined),deed=acts.findIndex(r=>r.id===c.id&&r.n===undefined)
        if(guess>=0&&c.n!==undefined){records.splice(guess,1);known.delete(c.id)}
        if(deed>=0&&c.n!==undefined){if(!alike(acts[deed],c))takeBack(acts[deed]);acts.splice(deed,1);known.delete(c.id)}
        fresh=take(c)||fresh
      }
      if(fresh){sort();if(since>-Infinity)fold()}
      return fresh
    },
    // All of it, for somebody new or to be saved. On a page null the first
    // time, for a moment, once something was let loose: that is worked out
    // beside the page (flood-beside.js) and has to be asked for.
    snapshot(){
      leave()
      const flood=floods?.save()
      if(floods&&flood===undefined)return null
      return {n:made,base:{...start},list:[...records,...acts].filter(c=>c.n!==undefined).map(copy),since:since===-Infinity?null:since,...(flood?{flood}:{})}
    },
    restore(s){
      if(!s||!Array.isArray(s.list)||!s.base)throw TypeError('Water: this is no snapshot')
      s.list.forEach(check)
      const lost=!!floods?.lost,later=[...records,...acts].filter(c=>c.n===undefined||c.n>s.n)
      if(floods&&(lost||s.n>=have))floods.load(s.flood??null,[...s.list,...later].filter(c=>c.do&&keeper(c)===floods))
      // (It was overtaken: everything in it is here already.)
      if(s.n<have)return lost
      storms?.clear()
      start={...start,...s.base};since=s.since??-Infinity;settled=new Map();folded=s.n;records=[];acts=[];known=new Set()
      ahead=new Set([...ahead].filter(n=>n>s.n));have=s.n;made=Math.max(made,s.n)
      while(ahead.delete(have+1))have++
      for(const c of s.list)put(c)
      for(const c of later)if(!known.has(c.id))put(c)
      sort()
      return true
    },
    // Takes a guess back that was refused.
    drop(id){
      const k=records.findIndex(r=>r.id===id&&r.n===undefined),d=acts.findIndex(r=>r.id===id&&r.n===undefined)
      if(k>=0){records.splice(k,1);known.delete(id);sort()}
      if(d>=0){takeBack(acts[d]);acts.splice(d,1);known.delete(id)}
    },
    // Forgets what is later than `time`: before the same moments are played
    // once more with better knowledge.
    rewind(time){
      for(const c of acts)if(c.time>time){known.delete(c.id);takeBack(c)}
      acts=acts.filter(c=>c.time<=time)
      const left=records.filter(c=>c.time<=time)
      if(left.length===records.length)return
      for(const c of records)if(c.time>time)known.delete(c.id)
      records=left;sort()
    },
    // Nobody will ask for anything older than `time` again: what was over by
    // then goes into the start, and the list stays short.
    forget(time){if(time>since){since=time;fold()}leave()}
  }
  return api
}
