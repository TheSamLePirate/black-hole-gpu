// The water that all players share: the same level at the same place and time
// on every machine, whatever it draws, how fast, or whether it draws at all.
//
// On a server, or wherever there is no graphics card:
//
//   const water = await sharedWater({ground, solids, bodies, within})
//                                    the same plain words as for createWater
//   water.at(x, z, time)             {type, body, level, depth, flow} or null; lies(x, z,
//                                    time): the same, as it lies around waves that break
//   water.bed(x, z, time)            the ground under it, as diggers and floods have left it
//   water.breaking(x, z, time)       the breaker that a place in the sea is in, or null:
//                                    {height, since, ahead, white, push, ...}
//   water.breakers({at, reach}, time)   all of them around a place, and where each
//                                    comes down at this moment (both: barrel-book.js)
//   water.change({'lake.level': 9.5, rain: .4}, {time, over: 20})
//   water.storm({at, radius, wind, moving}, {time, over: 120, id: 'x'})
//                                    a storm comes up over the sea; calm('x', {over})
//                                    lets it die down (sea-winds.js)
//   water.windAt(x, z, time), wavesAt(x, z, time)   how hard it blows there, m/s, and
//                                    how high the waves of the sea are, metres
//   const m = water.news(client.water); if (m) send(m)
//
// and on every client, whose createWater has the same thing as water.shared:
//
//   water.receive(m)                 and send back water.have now and then
//
// What can be changed is in `dials`: the level of each lake and sea
// ('<name>.level'), what a river carries ('<name>.flow', cubic metres a
// second), how high the waves of a sea go ('<name>.waves', 0..1 of what was
// described), how hard it blows over all of it ('wind', m/s) and 'rain', 0..1. A
// body has the `name` it was given; without one the first lake is 'lake', the
// second 'lake2'. Levels and flows go down freely, and up to the `upTo` of the
// body, the wind up to the `gale` of the sea. How changes travel, what happens
// when some are lost, late or guessed: changes.js.
//
// And water can be let loose anywhere: pour, drain, wall, breach, stop
// (floods.js). It runs over the land for everybody alike, and `at` has it
// too. 'flood.mud' says how muddy it is, 0..16 (looks.js).
//
// What only one machine sees, splashes, wakes, foam and the last of the waves
// on the beach, is not in here, and nobody has to agree on it.
import {waterPlan} from './plan.js'
import {waterChanges} from './changes.js'
import {seaState} from './sea.js'
import {seaCharts} from './sea-ground.js'
import {seaWinds,seaStorms,BLOWS} from './sea-winds.js'
import {seaBreakers,MOST_AROUND} from './barrel-book.js'
import {pieces} from './ground.js'
import {waterFloods} from './floods.js'

// Lets whatever else is waiting have its turn.
const turn=()=>new Promise(go=>setTimeout(go))
// The way it blows where nobody said so, m/s, and how hard it may where there is no sea
// whose waves were chosen for some strongest wind.
export const BREEZE=Object.freeze([1.6,.8]),STRONGEST=40

// kept: how many squares of a sea's coast stay in memory, 384 m from one to
// the next, 36 MB each. plan: one that is there already. floods: how what is
// let loose is worked out, {cell: metres, rough, soak, most, window} (flood-sim.js),
// and how muddy it is, `mud`. lazy: an event that comes late is worked in with
// the next `flood.run`, and not when somebody asks. beside: () => a worker that
// does it instead (flood-beside.js), as on a page. wind: [x, z] m/s, for whom has no
// sea with a wind of its own. breaks: how it is worked out what breaks at a coast, {beside: () =>
// a worker that does most of it (barrel-beside.js), as on a page, many: how many of them share it
// where storms may come}.
export async function sharedWater({ground,solids=[],bodies=[],within=null,look=null,detail=.25,kept=4,work=pieces(),plan=null,floods={},breaks={},wind=null}={}){
  plan??=await waterPlan({ground,solids,bodies,within,look,detail,work})
  const sea=plan.sea,spec=sea?.spec,state=spec&&(spec.wind||spec.swell)?seaState(spec):null
  // How hard it blows. The waves of a sea were chosen for the strongest wind that is ever to
  // blow there (sea.js); where there are none it only ruffles the water.
  const raises=state?.winds.most>0,[wx,wz]=spec?.wind??wind??BREEZE
  const air=raises?state:{winds:{usual:Math.sqrt(wx*wx+wz*wz),most:STRONGEST,map:null,storms:[],only:false},rises:new Array(BLOWS+1).fill(1),waves:[]}
  const {mud:brown=10,...how}=floods,flood=waterFloods({plan,...how}),storms=seaStorms({most:air.winds.most}),stain=plan.flood.key+'.mud'
  const dials={rain:{value:0,least:0,most:1},wind:{value:air.winds.usual,least:0,most:air.winds.most},[stain]:{value:brown,least:0,most:16}}
  for(const [name,{value,least,most}] of Object.entries(plan.dials))dials[name]={value,least,most}
  const names=Object.keys(dials),list=waterChanges(Object.fromEntries(names.map(n=>[n,dials[n].value])),{limits:Object.fromEntries(names.map(n=>[n,[dials[n].least,dials[n].most]])),floods:flood,storms})
  const waves=sea?sea.spec.key+'.waves':null,stands=sea?sea.spec.key+'.level':null,seen=[]
  // A number that goes up each time that something is said anew of some dials, or of the
  // storms, that still matters. (What is over and too long ago for anybody to ask leaves the
  // list: that is nothing new.)
  function teller(dials_,all=()=>[]){
    let told=-1,was=null,count=0,still=true
    const text=({dials,storms})=>JSON.stringify([dials.map(([from,records])=>{
      let k=records.length-1
      for(;k>=0;k--){const end=records[k][0]+records[k][1];if(end<=list.since&&!(records[k+1]?.[0]<end))break}
      return [k<0?from:records[k][2],...records.slice(k+1)]
    }),storms.filter(s=>s.until+s.fades>list.since)])
    const ask=()=>{
      if(told===list.version)return
      const now={dials:dials_.map(n=>[list.at(n,-Infinity),list.list.filter(r=>r.set?.[n]!==undefined).map(r=>[r.time,r.over,r.set[n]])]),storms:all()}
      if(was&&text(was)!==text(now))count++
      told=list.version;was=now;still=!now.storms.length&&now.dials.every(([from,records],k)=>from===dials[dials_[k]].value&&!records.length)
    }
    return {count(){ask();return count},still(){ask();return still}}
  }
  const heard=teller(['wind'],()=>storms.list),winds=seaWinds(air,{usual:time=>list.at('wind',time),steady:heard.still,storms:()=>storms.list,said:()=>list.said('wind')})
  const charts=state?seaCharts({state,ground:plan.ground,kept,work:pieces(3),winds:raises?winds:null}):null
  // Which waves of the sea break where and when (barrel-book.js). That hangs on how
  // high they go, how hard it blows and how high the water stands, and on nothing else in the
  // list.
  const books=charts?seaBreakers({state,rising:time=>list.at(waves,time),tide:time=>list.at(stands,time),version:teller([waves,stands]).count,...(raises?{winds,blown:heard.count}:{}),beside:breaks.beside??null,many:raises?breaks.many:1}):null
  // How the water stands at a time (plan.js `turns`), worked out once for
  // each of the last few times that anybody asked for.
  function turns(time){
    const any=flood.any
    let q=seen.find(q=>q.time===time&&q.version===list.version&&q.any===any)
    if(!q){
      q={time,version:list.version,any,turns:plan.turns(Object.fromEntries(names.map(n=>[n,list.at(n,time)])))}
      if(any&&plan.flood.index)(q.turns??=[])[plan.flood.index]={rise:0,speed:1,back:-Infinity,mud:list.at(stain,time)}
      seen.unshift(q);if(seen.length>8)seen.pop()
    }
    return q.turns
  }
  const tide=time=>sea?sea.level+(turns(time)?.[sea.index]?.rise??0):0
  const act=type=>(what,options)=>list.act({type,...what},options)
  // The book that knows what breaks around a place: null where nothing can, undefined
  // as long as none does.
  function book(at,reach,time){
    if(!books)return null
    const key=charts.keyOf(...at,tide(time)),chart=charts.here.find(c=>c.key===key)
    if(!chart){charts.get(...at,tide(time)).catch(()=>{});return undefined}
    return books.find(chart,{at,reach},time)??undefined
  }
  // Where a wave breaks the water does not stand as the sum of all waves has it (`lies` in
  // barrel-book.js): y metres above its level at rest by that. As far as it is known by now.
  function led(x,z,time,y,run){
    if(!books)return y
    const key=charts.keyOf(x,z,tide(time)),chart=charts.here.find(c=>c.key===key)
    return (chart&&books.known(chart,[x,z],time))?.lies(x,z,time,y,run)??y
  }
  const api={plan,sea:state,charts,books,dials,turns,tide,flood,winds,led,
    // How high the waves go now, against how they were described.
    high:time=>waves?list.at(waves,time):0,
    // How hard it blows over the water at a place, m/s, and how high the waves of the sea
    // are there by then, as sailors tell it: the mean of the highest third, metres from
    // trough to crest. (On land, or without a sea: none.)
    windAt:(x,z,time)=>winds.at(x,z,time),
    wavesAt:(x,z,time)=>charts?charts.height(x,z,time,tide(time),list.at(waves,time)):0,
    value:(name,time)=>list.at(name,time),
    at(x,z,time,floor=plan.ground.height(x,z),breaks=false){
      const q=plan.at(x,z,floor,turns(time)),sea=charts&&q?.type==='sea',run=sea?[0,0]:q?.flow??[0,0]
      let level=q?.level??null
      if(sea){const y=charts.level(x,z,time,tide(time),list.at(waves,time),run);level+=breaks?led(x,z,time,y,run):y}
      // (And what a river brings along where it runs into it.)
      if(sea){run[0]+=q.flow[0];run[1]+=q.flow[1]}
      if(!flood.any)return q&&{type:q.type,body:q.body,level,depth:Math.max(0,level-floor),flow:run}
      if(!flood.sim.lazy)flood.run(time)
      const f=flood.at(x,z,time,level),bed=flood.ground(x,z,floor,time)
      if(f)level=f.level
      if(level===null||!(level>bed))return null
      return {type:q?.type??'flood',body:q?.body??plan.flood.index,level,depth:level-bed,flow:f?[run[0]+f.flow[0],run[1]+f.flow[1]]:run}
    },
    // The same as it lies where waves break, for what floats there and stands in it: low
    // before the foot of one, and as high as its white water. That is known where somebody
    // asked for what breaks (`ready` with breaking), else it is what `at` says.
    lies(x,z,time){return api.at(x,z,time,undefined,true)},
    bed(x,z,time){const y=plan.ground.height(x,z);return flood.any?flood.ground(x,z,y,time):y},
    // Which waves of the sea break at a place, and around it: the same for everybody
    // at the same moment, and the same that the picture shows. Undefined as long as that
    // is not worked out yet: the first time somebody asks in some part of the coast
    // that takes a second or two (`ready`), and next to nothing from then on.
    breaking(x,z,time){const b=book([x,z],0,time);return b&&b.at(x,z,time)},
    breakers({at,reach=60},time){const r=Math.min(reach,MOST_AROUND),b=book(at,r,time);return b?b.near({at,reach:r},time):b===null?[]:undefined},
    // The waves of a sea are worked out square by square, some seconds each:
    // resolves when those are there that these places need. Until then `at`
    // tells what the next best knows of them. For what floats and moves ask
    // every second or so where it is and will be; it costs nothing for what
    // is there. It also runs on whatever was let loose, up to that time. breaking:
    // what breaks there is wanted too.
    async ready(places,time=0,{breaking=false}={}){
      await Promise.all([charts?.ready(places,tide(time)),flood.any?flood.ready(time):null])
      if(breaking&&books)for(const [x,z] of places)await books.ready(await charts.get(x,z,tide(time)),[[x,z]],time,turn)
    },
    knows:(x,z,time=0)=>!charts||charts.knows(x,z,tide(time)),
    changes:list,
    change(set,options){
      for(const [name,v] of Object.entries(set)){
        const d=dials[name]
        const more=v>d?.most&&(/(level|flow)$/.test(name)?'the body with upTo':name==='wind'&&raises?'the sea with gale':null)
        if(d&&(v>d.most||v<d.least))throw RangeError(more?`Water: ${name} cannot go up to ${v}, only to ${+d.most.toFixed(3)}: describe ${more}: ${v}`:`Water: ${name} goes from ${d.least} to ${d.most}, not to ${v}`)
      }
      return list.change(set,options)
    },
    // What is let loose, {at or from, to, radius, volume or flow, ...} and
    // {time, over, id} (floods.js); stop(id) ends it.
    pour:act('pour'),drain:act('drain'),wall:act('wall'),breach:act('breach'),stop:(of,options)=>list.act({type:'stop',of},options),
    // A storm over the sea, {at: [x, z], radius, wind, moving: [x, z], lasts} and {time,
    // over, id}: over so many seconds it comes up; calm(id) lets it die down.
    storm:act('storm'),calm:(of,options)=>list.act({type:'calm',of},options),
    // An event that was only guessed and is refused goes again.
    drop:id=>list.drop(id),
    news:n=>list.news(n),receive:m=>list.receive(m),
    // (Whoever missed so much that he cannot work it out needs all of it.)
    get have(){return flood.lost?undefined:list.have}
  }
  return api
}
