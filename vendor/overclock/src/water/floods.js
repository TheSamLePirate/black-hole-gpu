// Water let loose in play: a dam that breaks, a pipe that bursts, a spell that
// pours a pond over a square, a wall that holds a river up. Anywhere; nothing
// has to be declared beforehand.
//
//   water.pour({at: [3, 8], radius: 2, volume: 60}, {over: 3})
//   water.pour({from: [0, 0], to: [6, 0], flow: 4, push: [0, 5]}, {id: 'pipe'})
//   water.stop('pipe', {over: 2})
//   water.drain({at: [9, 9], radius: 1, flow: .5})
//   water.wall({from: [0, 4], to: [9, 4], width: 1, height: 2}, {over: 1})
//   water.breach({from: [40, 0], to: [40, 12], width: 6, bottom: 3}, {over: 2})
//
// Metres, cubic metres, cubic metres a second. A wall reaches `height` above
// the ground or up to `top`; a breach goes `depth` into the ground (and what
// stands on it, a dam) or down to `bottom`. {time, over, id}: when it begins,
// how long it takes, and its name, by which it can be stopped: water that
// flows without an `over` flows until then; a wall that is stopped goes away,
// a breach is filled.
//
// These are records like all changes of the water (changes.js) and travel
// with them. What comes of them every machine works out for itself, to the
// same last digit (flood-sim.js); here is what is around that: the ground of
// each piece of land when the water gets there, times and ticks, and how the
// water stands at a place. No Three, no GPU, no clock.
import {floodSim,checkEvent,shaped,doneOf,endOf,TILE,LANES,RIM,WIDE,UNIT} from './flood-sim.js'
import {coarse,floodPictures,AS_EVER,TOUCHED,SHUT_X} from './flood-pictures.js'
import {floodBeside} from './flood-beside.js'
import {unpackX,unpackZ} from './flow-wgsl.js'
import {pieces} from './ground.js'

export {AS_EVER,TOUCHED,SHUT_X,SHUT_Z} from './flood-pictures.js'
// plan: plan.js. cell: metres; lazy: a late event is worked in over the next
// frames instead of at once. beside: () => a worker that runs flood-worker.js:
// then it is worked out there and not here (flood-beside.js).
export function waterFloods({plan,cell=1,rough,soak,most,window,lazy=false,beside=null,work=pieces(4)}){
  const land={cell,sea:plan.sea?.index??0,held:plan.held.map(({x,z,radius})=>({x,z,radius}))}
  const sim=beside?floodBeside({cell,rough,soak,most,window,...land},beside):floodSim({cell,rough,soak,most,window}),{rate,span}=sim,loading=new Map()
  if(!beside)sim.lazy=lazy
  const {picture,there}=beside?sim:floodPictures(sim)
  let failed=null,given=0,spread=0,sign='',kept=[],short=false
  // The tick a time falls into, and the one after which it is seen.
  const place=time=>time*rate
  const eventOf=r=>({...r.do,id:String(r.id),...(r.do.type==='stop'?{of:String(r.do.of)}:{}),tick:Math.ceil(r.time*rate-1e-6),ticks:Math.round(r.over*rate)})

  // ---- the ground of a tile and the water that lies there at rest
  async function load(q){
    const key=q.a+','+q.b
    if(sim.has(q.a,q.b)||loading.has(key))return loading.get(key)
    const job=(async()=>{
      const d=cell/LANES,n=WIDE*LANES
      // (Not as its rivers came to rest: that is worked out on the graphics
      // card, and no two of them agree.)
      const r=await plan.compose({origin:[q.a*span-RIM*cell,q.b*span-RIM*cell],cell:d,width:n,height:n},{settled:false,also:()=>true,work})
      if(beside)sim.take(q.a,q.b,r);else sim.give(q.a,q.b,coarse(r,land))
      given++
    })()
    loading.set(key,job)
    try{await job}catch(e){failed=e;throw e}finally{loading.delete(key)}
  }
  function fetch(){
    const jobs=sim.needs().map(q=>{const job=load(q);if(q.now)return job;job.catch(()=>{});return null}).filter(Boolean)
    short=jobs.length>0
    look()
    return jobs
  }
  function look(){
    let now=''
    for(const t of sim.known.values())if(t.isOpen||t.soon)now+=t.key+' '
    if(now!==sign){sign=now;spread++}
  }

  // ---- how it stands
  // Four cells around a place, [here, along x, along z, both] or null for those
  // that are as ever, and the weight of each. Water on the two sides of a wall
  // is no slope: only those count that water gets to from the nearest one; and
  // what lies dry behind a bank says nothing about the water before it.
  const X=[1,0,3,2],Z=[2,3,0,1],EVER=[{wet:false,walls:0},{wet:true,walls:0}]
  function reach(c,w,wet){
    const q=c.map(s=>s??EVER[+wet]),alongX=k=>!(q[k&2].walls&1),alongZ=k=>!(q[k&1].walls&2)
    const from=n=>{
      const r=[0,0,0,0],a=X[n],b=Z[n],x=alongX(n),z=alongZ(n)
      r[n]=1;if(x)r[a]=1;if(z)r[b]=1
      if(x&&alongZ(a)||z&&alongX(b))r[X[b]]=1
      return r
    }
    const most=ok=>{let n=-1;for(let k=0;k<4;k++)if(ok(k)&&(n<0||w[k]>w[n]))n=k;return n}
    let n=most(()=>true),r=from(n)
    if(!q[n].wet&&!r.some((on,k)=>on&&q[k].wet)){const m=most(k=>q[k].wet&&w[k]>0);if(m>=0)r=from(m)}
    const all=r.reduce((s,on,k)=>s+on*w[k],0)
    return r.map((on,k)=>on*w[k]/all)
  }

  const api={sim,cell,rate,
    get failed(){return failed},
    // Whether it cannot go on before some ground is read.
    get waits(){return short||sim.waits},
    // Another number whenever other land is touched than before (`touches`).
    get spread(){if(beside)look();return spread},
    // The tiles that `touches` speaks of: [{key, box}].
    get touched(){return [...sim.known.values()].filter(t=>t.isOpen||t.soon).map(t=>({key:t.key,box:[t.x,t.z,t.x+span,t.z+span]}))},
    // The ground of an area that lies in one tile: for whoever draws the water
    // (pager.js), so that it need not be read twice. Whole millimetres, as in a
    // liquidRegion; null: it does not, or is not as fine as that.
    async land({origin:[ox,oz],cell:d,width:w,height:h}){
      if(Math.abs(d*LANES-cell)>1e-9)return null
      const a=Math.floor((ox+w*d/2)/span),b=Math.floor((oz+h*d/2)/span)
      await load({a,b})
      const t=sim.tile(a,b)
      if(!t)return null
      const n=WIDE*LANES,i0=Math.round((ox-t.x)/d)+RIM*LANES,j0=Math.round((oz-t.z)/d)+RIM*LANES
      if(i0<0||j0<0||i0+w>n||j0+h>n)return null
      const bed=new Int32Array(w*h),{fine0,millimetres}=t
      for(let j=0,o=0;j<h;j++)for(let i=0,k=(j0+j)*n+i0;i<w;i++,k++){const y=millimetres?millimetres[k]:fine0[k]/UNIT*1000;bed[o++]=y>4e8?9e8:Math.round(y)}
      return bed
    },
    // Has the ground around some places here before anything happens there:
    // [[x, z], ...], metres. Ask every second or so.
    around(places,far){
      const ask=[]
      for(const [x,z] of places)for(let b=Math.floor((z-far)/span);b<=Math.floor((z+far)/span);b++)for(let a=Math.floor((x-far)/span);a<=Math.floor((x+far)/span);a++)ask.push({a,b,d:Math.hypot((a+.5)*span-x,(b+.5)*span-z)})
      ask.sort((p,q)=>p.d-q.d)
      kept=places.map(p=>[p,far+span])
      if(!loading.size){const q=ask.find(q=>!sim.has(q.a,q.b));if(q)load(q).catch(e=>console.error(e))}
      // (What nobody is near any more, and nothing happens on, may go.)
      if(sim.known.size>ask.length+24)sim.forget(ask.length+16,t=>kept.some(([[x,z],r])=>t.x<x+r&&t.x+span>x-r&&t.z<z+r&&t.z+span>z-r))
    },
    // Whether anything has been let loose whose traces are still there.
    get any(){return !sim.still||sim.events.length>0||sim.waits},
    // Whether water may be otherwise than at rest in [x0, z0, x1, z1], or
    // will soon be: the ground there is needed.
    touches(x0,z0,x1,z1){
      if(!sim.known.size)return false
      for(const t of sim.known.values())if((t.isOpen||t.soon)&&t.x<x1&&t.x+span>x0&&t.z<z1&&t.z+span>z0)return true
      return false
    },
    // ---- records (changes.js)
    check(r){
      for(const [k,v] of Object.entries(r.do))if(typeof v==='number'&&!Number.isFinite(v))throw TypeError(`Water: ${k} has to be a number`)
      checkEvent({...r.do,id:r.id})
      return r
    },
    apply:r=>sim.apply(eventOf(r)),
    drop:id=>sim.drop(String(id)),
    keeps:id=>sim.keeps(String(id)),
    save:()=>sim.save(),
    load:(state,records)=>sim.load(state,records.map(eventOf)),
    get lost(){return sim.lost},
    // Whether it is too late for something to happen at a time.
    past:time=>place(time)<sim.since,

    // As far as it has to be to be seen at `time`, and `ahead` ticks more;
    // until: () => whether it has used up its time. Returns whether it got
    // to `time`. (What is worked out beside the page has got there a moment
    // later.)
    run(time,{until=null,ahead=0}={}){
      const target=Math.floor(place(time))+1
      if(sim.tick>=target+ahead&&!sim.waits&&!(beside&&sim.behind))return true
      const there=sim.run(target,until??undefined,ahead)
      if(there&&ahead&&!beside)sim.run(target+ahead,until??undefined)
      fetch().forEach(job=>job.catch(e=>console.error(e)))
      return there
    },
    // The same for pictures that are made one by one: asked again and again, until it is there. The
    // time to read the ground comes with every frame (`work`, pager.js), and there is none meanwhile.
    caught(time){
      const there=api.run(time)
      if(!there)work.grant?.(6)
      return there
    },
    // The same without a frame that waits: resolves when it is there.
    async ready(time){
      const target=Math.floor(place(time))+1
      for(;;){
        const stop=performance.now()+4
        if(sim.run(target,()=>performance.now()>stop)){fetch();return}
        const jobs=fetch(),word=beside&&!jobs.length?sim.news():null
        if(jobs.length)await Promise.all(jobs)
        if(failed||sim.fault)throw failed??sim.fault
        await (word??pause())
      }
    },
    picture,
    // The tiles that are open at a tick.
    open:n=>[...sim.known.values()].filter(t=>sim.state(t,n)),
    // The tick a time falls into, as a number with its fraction.
    place:time=>Math.min(Math.max(place(time),sim.first??sim.since),sim.tick),
    // The walls and breaches at a time: [{e, done}]; as far as the water has
    // got by then (`place`), for whoever draws both.
    shapes(time,shown=false){
      const p=shown?api.place(time):place(time),list=[]
      for(const e of sim.shapes){const done=doneOf(e,p);if(done>0)list.push({e,done})}
      return list
    },
    // What is poured at a time, as it is seen then: [{e, much}], much: 1 as long as it runs, and
    // less and less for half a second more. (A burst is all there in one tick.)
    pours(time){
      const p=api.place(time),list=[]
      for(const e of sim.pours){const over=Math.max(0,p-endOf(e))/(.5*rate);if(p>=e.tick&&over<1)list.push({e,much:1-over})}
      return list
    },
    // The ground at a place with the walls and breaches in it, y without them.
    ground(x,z,y,time){
      if(!sim.shapes.length||y===null)return y
      let to=y
      for(const {e,done} of api.shapes(time))to=shaped(e,to,x,z,done,y)
      return to
    },
    // The water at a place and a time. rest: its level there without any of
    // this, or null; returns {level, flow: how much faster it runs, more: how
    // much of what is there is flood}, or null where all is as ever.
    at(x,z,time,rest=null){
      if(sim.still)return null
      const p=api.place(time),n=Math.floor(p),f=p-n
      const u=x/cell-.5,v=z/cell-.5,i=Math.floor(u),j=Math.floor(v)
      const cells=[],ends=[],weights=[]
      let known=false
      for(let k=0;k<4;k++){
        const a=one(i+(k&1),j+(k>>1),n),b=f>0?one(i+(k&1),j+(k>>1),n+1):a
        cells.push(a??b);ends.push(b??a);weights.push((k&1?u-i:1-u+i)*(k>>1?v-j:1-v+j));known||=!!(a??b)
      }
      if(!known)return null
      const w=reach(ends,weights,rest!==null)
      let level=0,fx=0,fz=0,any=false,more=0,all=0,deep=0
      for(let k=0;k<4;k++){
        const s=cells[k],e=ends[k]
        if(!(w[k]>0)||!s&&rest===null)continue
        all+=w[k]
        if(!s){level+=w[k]*rest;continue}
        deep+=w[k]*smooth((s.deep+(e.deep-s.deep)*f)/THIN/1.5-1/3)
        const y=s.level+(e.level-s.level)*f
        if(s.rise>AS_EVER){const r=s.rise+(e.rise-s.rise)*f;level+=w[k]*(rest===null?y:rest+r);if(r>.001||r<-.001){any=true;more+=w[k]*Math.min(1,Math.max(0,r*4))}}
        else if(s.rise===TOUCHED||e.rise===TOUCHED){level+=w[k]*y;any=true;more+=w[k]}
        else level+=w[k]*(rest===null?y:rest)
        fx+=w[k]*(s.u+(e.u-s.u)*f);fz+=w[k]*(s.v+(e.v-s.v)*f)
      }
      // (On land a film ends before the next cell that is dry: flood-wgsl.js, sinks.)
      if(rest===null)level-=.25*(1-smooth(2*deep/all))*all
      return any?{level:level/all,flow:[fx/all,fz/all],more:more/all}:null
    },
    stats:()=>({open:sim.open.length,known:sim.known.size,given,events:sim.events.length,volume:sim.volume(),tick:sim.tick,...(beside?{besideMs:+sim.cost.toFixed(2)}:{})}),
    dispose(){sim.dispose?.()}
  }
  // One cell of the world at a tick as `picture` has it, or null: at rest.
  function one(i,j,n){
    const a=Math.floor(i/TILE),b=Math.floor(j/TILE),t=sim.tile(a,b)
    if(!t||!there(t,n))return null
    const {data}=picture(t,n),o=((j-b*TILE)*TILE+i-a*TILE)*4,q=data[o+2],h=data[o+3]
    return {level:data[o],rise:data[o+1],u:unpackX(q),v:unpackZ(q),wet:h%SHUT_X>0,deep:h%SHUT_X/1000,walls:Math.floor(h/SHUT_X)}
  }
  return api
}
// How deep a film is that counts for nothing (flood-wgsl.js).
const THIN=.012
const smooth=v=>{const s=Math.min(1,Math.max(0,v));return s*s*(3-2*s)}
const pause=globalThis.setImmediate?()=>new Promise(go=>setImmediate(go)):()=>new Promise(go=>setTimeout(go,0))
