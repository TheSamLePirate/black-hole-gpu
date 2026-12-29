// How hard it blows over a sea, at each place and moment, and what its waves make of it.
//
// A sea is not equally rough everywhere. A storm stands over one part of it and moves on,
// a bay lies in the lee of its hills, and in play somebody turns the wind up. All of that
// is plain data, and the same for all players:
//
//   {type: 'sea', wind: [1.2, -5],                    its usual wind, m/s: the way it blows
//    gale: 24,                                        the strongest that will ever blow there,
//                                                     for what comes up in play
//    winds: {origin, cell, width, height, speed},     a map of the usual wind, a number a cell
//    storms: [{at: [400, 900], radius: 350, wind: 22, moving: [-3, -6], from: 60, until: 400, over: 40}]}
//
//   water.change({wind: 14}, {over: 300})             it freshens everywhere
//   water.storm({at, radius, wind, moving}, {over: 120, id: 'x'})
//   water.calm('x', {over: 200})
//   water.windAt(x, z)                                m/s
//   water.wavesAt(x, z)                               how high the waves are there, metres
//
// `radius`: metres from its middle to where a storm has half a hold on the sea. (In a sky of
// this engine the word says the same: world.placeWeather.) Where several lie over one place
// each takes its share of what those before it left; so there can be a calm in a gale too.
//
// The waves of a sea are chosen once, for all the winds that will ever blow there (sea.js
// `seaState`), and each knows how high it goes in each of them: a light wind raises the
// short ones only, and the harder it blows the longer are those that grow. So a storm that
// comes changes nothing but how high each wave goes at a place. None begins anew, no crest
// leaps, and whoever comes late sees the same sea. They all run the way of the sea's `wind`,
// and swell from far away does not care what blows here.
//
// The cards work out the same from the same table (`sea_blow` in sea-wgsl.js).

// Steps of the table, from no wind to the strongest.
export const BLOWS=16
// As many storms count at once for what one sees: those that have most to say where the eye is.
export const MOST_STORMS=8

const ease=s=>s>=1?1:s>0?s*s*(3-2*s):0
const number=(v,what)=>{if(!Number.isFinite(v))throw TypeError(`Water: ${what} has to be a number`);return v}
const place=(v,what)=>{if(!Array.isArray(v)||v.length!==2)throw TypeError(`Water: ${what} has to be [x, z]`);v.forEach(n=>number(n,what));return [v[0],v[1]]}

// A storm as it is kept. from: when it comes up, over: seconds until it is all there, until:
// when it begins to die down, fades: seconds that this takes. All of them can be left out:
// then it is always there.
export function stormOf({at,radius,wind,moving=[0,0],from=-Infinity,over=0,until=Infinity,fades=over}){
  const s={at:place(at,'where a storm is'),radius:number(radius,'the radius of a storm'),wind:number(wind,'the wind of a storm'),moving:place(moving,'how a storm moves'),from,over,until,fades}
  if(!(s.radius>0))throw RangeError('Water: a storm needs a radius, metres to where it has half a hold')
  if(!(s.wind>=0))throw RangeError('Water: the wind of a storm is a speed, metres a second')
  if(!(over>=0&&fades>=0))throw RangeError('Water: a storm cannot take less than no time to come or to go')
  return s
}
// How much of a storm is there at a moment, and where its middle is then.
const strength=(s,t)=>(t>=s.from+s.over?1:t>s.from?ease((t-s.from)/s.over):0)*(t>=s.until?t>=s.until+s.fades?0:1-ease((t-s.until)/s.fades):1)
const middle=(s,t,k)=>s.at[k]+s.moving[k]*(s.from>-Infinity?t-s.from:t)

// What the description of a sea says about its wind: {usual, most, map, storms}, the
// strongest that ever blows among it. only: nothing of it ever changes and it is the same
// everywhere.
export function windsOf({wind=null,gale=0,winds=null,storms=[]}={}){
  const [x,z]=wind?place(wind,'the wind of a sea'):[0,0],usual=Math.sqrt(x*x+z*z),list=storms.map(stormOf)
  let most=Math.max(usual,number(gale,'the gale of a sea')),map=null
  for(const s of list)most=Math.max(most,s.wind)
  if(winds){
    const {origin,cell,width,height,speed}=winds
    if(!(cell>0&&width>=2&&height>=2&&speed?.length===width*height))throw TypeError('Water: a map of winds is {origin: [x, z], cell, width, height, speed: one number a cell}, with two cells or more each way')
    if(!(usual>0))throw RangeError('Water: with a map of winds a sea needs its usual `wind` too: the way it blows, and what the map is measured by')
    // (Against the usual one: when that freshens all of the map does.)
    map={origin:place(origin,'the corner of a map of winds'),cell,width,height,share:Float32Array.from(speed,v=>{if(!(v>=0))throw RangeError('Water: a map of winds holds speeds, metres a second');return v/usual})}
    map.most=0
    for(const v of speed){most=Math.max(most,v);map.most=Math.max(map.most,v/usual)}
  }
  if((gale||winds||list.length)&&most>0&&!(usual>0))throw RangeError('Water: a sea needs its usual `wind` too, for the way that a gale blows: a breeze is enough')
  return {usual,most,way:usual>0?[x/usual,z/usual]:[0,0],map,storms:list,only:most===usual&&!map&&!list.length}
}
// A map's number at a place. Beyond its rim it goes on as it is there.
export function mapAt(m,x,z){
  const u=Math.min(m.width-1,Math.max(0,(x-m.origin[0])/m.cell-.5)),v=Math.min(m.height-1,Math.max(0,(z-m.origin[1])/m.cell-.5))
  const i=Math.min(m.width-2,Math.floor(u)),j=Math.min(m.height-2,Math.floor(v)),f=u-i,g=v-j,a=j*m.width+i,t=m.share
  return (t[a]*(1-f)+t[a+1]*f)*(1-g)+(t[a+m.width]*(1-f)+t[a+m.width+1]*f)*g
}

// The wind over the water where its world has one, [x, z] in m/s (render/shared-wind.js).
// That is the usual one then. u: how hard a dial, a map or a storm of the water say that it
// blows, usual: how hard they say as a rule. What is more than that comes on top of the
// world's, and where they say none it is calm. way: the way it blows where the world has no
// wind just now.
export function windOver([x,z],{u,usual,way}){
  const own=Math.sqrt(x*x+z*z),speed=u<usual?own*u/usual:own+u-usual
  return own>1e-3?[x/own*speed,z/own*speed]:[way[0]*speed,way[1]*speed]
}

// How hard it blows over a sea. usual: time => m/s, steady: () => whether that stays what
// the description says, storms: () => those that came up in play (`seaStorms`), beside what
// the description has.
//   at(x, z, time)      m/s
//   gains(u)            how high each wave goes in such a wind, against the strongest: a list,
//                       or null where that is it
//   rise(u)             the same of all of them together
//   peak(time)          no more than that anywhere, m/s
//   seen([x, z], time)  for the cards: {usual, storms: [x, z, 1 / radius^2, share, wind, ...]}
//   said()              for a worker, as plain data: {usual: {from, changes} (changes.js), storms,
//                       even}; null where nobody says what `usual` goes by
// said: () => that of the usual wind.
export function seaWinds(state,{usual=null,steady=()=>!usual,storms=()=>none,said=null}={}){
  const {winds,rises}=state,{most,map}=winds,N=state.waves.length,scale=most>0?BLOWS/most:0
  const table=new Float32Array((BLOWS+1)*N),kept=new Float64Array(N)
  for(const [q,w] of state.waves.entries())for(let i=0;i<=BLOWS;i++)table[i*N+q]=w.grown[i]
  let last=NaN
  const now=time=>usual?usual(time):winds.usual,each=[winds.storms,none]
  function at(x,z,time){
    let u=now(time)*(map?mapAt(map,x,z):1)
    each[1]=storms()
    for(const list of each)for(const s of list){
      const share=strength(s,time)
      if(!(share>0))continue
      const dx=x-middle(s,time,0),dz=z-middle(s,time,1),q=(dx*dx+dz*dz)/(s.radius*s.radius)
      u+=(s.wind-u)*share/(1+q*q)
    }
    return u<most?u:most
  }
  return {
    state,at,most,
    // Whether it blows as hard as ever, everywhere and all the time.
    get even(){return winds.only&&steady()&&!storms().length},
    said:said&&function(){return {usual:said(),storms:storms(),even:this.even}},
    gains(u){
      if(!(u<most))return null
      if(u!==last){
        const c=Math.max(0,u*scale),i=Math.min(BLOWS-1,Math.floor(c)),p=c-i,a=i*N,b=a+N
        for(let q=0;q<N;q++)kept[q]=table[a+q]+(table[b+q]-table[a+q])*p
        last=u
      }
      return kept
    },
    rise(u){
      if(!(u<most))return rises[BLOWS]
      const c=Math.max(0,u*scale),i=Math.min(BLOWS-1,Math.floor(c))
      return rises[i]+(rises[i+1]-rises[i])*(c-i)
    },
    peak(time){
      let u=now(time)*(map?.most??1)
      each[1]=storms()
      for(const list of each)for(const s of list)if(s.wind>u&&strength(s,time)>0)u=s.wind
      return Math.min(u,most)
    },
    seen([x,z],time){
      const all=[...winds.storms,...storms()].map((s,order)=>{
        const share=strength(s,time),a=middle(s,time,0),b=middle(s,time,1)
        return {order,share,far:((x-a)**2+(z-b)**2)/(s.radius*s.radius)/Math.max(share,1e-6),data:[a,b,1/(s.radius*s.radius),share,s.wind,0,0,0]}
      }).filter(s=>s.share>0)
      if(all.length>MOST_STORMS){all.sort((a,b)=>a.far-b.far||a.order-b.order);all.length=MOST_STORMS;all.sort((a,b)=>a.order-b.order)}
      return {usual:now(time),storms:all.flatMap(s=>s.data)}
    }
  }
}
const none=Object.freeze([])

// The storms that come up in play and die down, for the list of what all players share
// (changes.js): {type: 'storm', at, radius, wind, moving, lasts} comes up at its time, over
// so many seconds, and {type: 'calm', of: its id} lets it die down. lasts: seconds that it
// stays once it is all there, if nobody calms it before.
export function seaStorms({most,name='sea'}){
  const came=new Map(),calmed=new Map()
  let list=none
  const TYPES=['storm','calm'],before=(a,b)=>a.time-b.time||(a.id<b.id?-1:a.id>b.id?1:0)
  function sort(){
    list=[...came.values()].sort(before).map(({id,time,over,do:s})=>{
      // (Whichever comes first ends it.)
      const c=calmed.get(id),end=s.lasts===undefined?Infinity:time+over+s.lasts
      return stormOf({...s,from:time,over,...(c&&c.time<end?{until:Math.max(c.time,time),fades:c.over}:{until:end,fades:over})})
    })
  }
  const gone=id=>{const s=came.get(id),c=calmed.get(id);return s?Math.min(c?Math.max(c.time,s.time)+c.over:Infinity,s.do.lasts===undefined?Infinity:s.time+2*s.over+s.do.lasts):Infinity}
  return {
    knows:type=>TYPES.includes(type),
    get list(){return list},
    check(c){
      if(c.do.type==='calm'){if(typeof c.do.of!=='string'&&typeof c.do.of!=='number')throw TypeError('Water: name the storm that dies down by its id');return c}
      const {wind}=stormOf({...c.do,over:c.over})
      if(c.do.lasts!==undefined&&!(c.do.lasts>=0))throw RangeError('Water: a storm lasts for some seconds')
      if(wind>most)throw RangeError(`Water: the waves of the ${name} are made for winds up to ${+most.toFixed(2)} m/s, not for a storm of ${wind}: describe it with gale: ${wind}`)
      return c
    },
    apply(r){if(r.do.type==='calm'){const was=calmed.get(r.do.of);if(!was||before(r,was)<0)calmed.set(r.do.of,r)}else came.set(r.id,r);sort()},
    // Whether anybody who asks for a moment after `since` still has to know of it.
    keeps:(r,since)=>r.do.type==='calm'?came.has(r.do.of)?gone(r.do.of)>since:r.time+r.over>since:gone(r.id)>since,
    drop(r){if(r.do.type==='calm'){if(calmed.get(r.do.of)?.id===r.id)calmed.delete(r.do.of)}else came.delete(r.id);sort()},
    clear(){came.clear();calmed.clear();list=none}
  }
}
