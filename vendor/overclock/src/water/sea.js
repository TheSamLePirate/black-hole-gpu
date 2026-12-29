// The long waves of a sea, in plain numbers: which waves there are, how the
// ground turns, slows, raises and breaks them, and how high the water stands
// at a place and a time. The graphics card draws the same waves from the same
// tables (sea-wgsl.js), and anything that floats asks here.
//
//   const state = seaState({wind: [7, 2], swell: [{height: .6, period: 8, towards: [0, -1]}]})
//   const map = seaMap({state, origin, cell, width, height, depth})
//   const sea = seaAt({state, maps: [map]})
//   sea.level(x, z, seconds)      metres above the level of rest
//   sea.at(x, z, seconds)         {level, slope: [x, z], velocity: [x, z]}
//
// For many players: a state is a few numbers and a seed, a map follows from
// the state and the ground, and a level follows from both and the shared
// clock. Nothing is sent, and no frame rate and no quality level enters into
// it. Waves shorter than `split` are for looks only (wind-waves.js).
//
// A map holds for each wave how far its phase runs behind that of the same
// wave over deep water (an eikonal equation, |grad S| = k(depth), solved by
// fast sweeping: Zhao 2005) and how much higher or lower it would stand if none
// ever broke (the flow of energy along the rays is kept). So crests turn towards
// a beach, bend around an island and leave a lee. And it says how high a wave can
// stand at each place, for all of them together: each breaks by its own height
// (`stands`).
//
// Over deep water, where nobody counts the crests that come in, two things are different
// (`deepShare` in sea-tile.js says how deep that is). The shorter of these waves give way to
// a tile of hundreds of them. And whatever is short rides on what is long: water in a wave
// goes round in a circle, forwards on the crest and back in the trough, and takes along what
// is on it. So a place asks which water is over it now, and where that belongs when the sea
// is flat; how high it stands follows from there. That by itself draws crests together until
// they are sharp and pulls troughs apart, and packs small waves on the tops of large ones.
import {gnoise,lap} from './noise.js'
import {windsOf,BLOWS} from './sea-winds.js'
import {windSpectrum,seaTile,raisesTile,deepShare,deepPart} from './sea-tile.js'
export {windSpectrum} from './sea-tile.js'

const G=9.81,TURN=2*Math.PI

// Wave number for an angular frequency over water `h` deep.
export function waveNumber(omega,h){
  const deep=omega*omega/G
  if(!(h>0))return Infinity
  if(deep*h>12)return deep
  let k=deep/Math.sqrt(Math.tanh(Math.max(deep*h,1e-6)))
  for(let i=0;i<5;i++){
    const t=Math.tanh(k*h)
    k-=(G*k*t-omega*omega)/(G*(t+k*h*(1-t*t)))
  }
  return k
}
// How fast energy runs (group speed) for a wave of `omega` and `k`.
export const groupSpeed=(omega,k,h)=>{const q=2*k*h;return .5*omega/k*(1+(q>50?0:q/Math.sinh(q)))}

function random(seed){
  let s=(seed>>>0)||1
  return()=>{s=s+0x6d2b79f5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/2**32}
}
const unit=v=>{const l=Math.hypot(v[0],v[1])||1;return [v[0]/l,v[1]/l]}

// No crest of a real sea runs on straight and equally high: waves that differ
// a little in length and direction travel together and get out of step. So
// each wave of the list stands for a handful of them: its phase and its height
// wander over some wavelengths, by a pattern that belongs to the place.
// (Without it two or three waves weave a cloth, which one sees from high up.)
// size: of a pattern in metres, one for waves up to a third of it; each is two
// numbers a place, sums of three sines: [x, z, turn] of each.
const part=v=>v-Math.floor(v)
export const WANDER=[80,200,480,1200].map((size,s)=>({size,sums:[0,1].map(f=>[.72,1,1.31].map((q,j)=>{
  const angle=Math.PI*((j+.5*f)/3+.23*s)+.4*(part(.618034*(6*s+3*f+j+1))-.5),k=TURN/size*q
  return [k*Math.cos(angle),k*Math.sin(angle),TURN*part(.7548777*(6*s+3*f+j+1))]
}))}))
// How much the height wanders: root mean square, of the wave's own.
export const SWELLS=.45
// What the patterns say at a place: eight numbers, as large as one on average.
const PATTERNS=Float64Array.from(WANDER.flatMap(o=>o.sums.flat(2)))
export function wander(x,z,out=new Float64Array(8)){
  for(let f=0,i=0;f<8;f++){let v=0;for(const end=i+9;i<end;i+=3)v+=Math.sin(PATTERNS[i]*x+PATTERNS[i+1]*z+PATTERNS[i+2]);out[f]=v*.8164966}
  return out
}
// What wave w makes of them: how far its phase is ahead there, and how high it
// goes against its mean.
const STEADY=1/Math.sqrt(1+SWELLS*SWELLS)
// turn: how far its direction wanders, radians on average. q: its place in the list.
function wanders(w,turn,q){
  const length=TURN/w.k,s=WANDER.findIndex(o=>length<.31*o.size),scale=s<0?WANDER.length-1:s
  const a=TURN*part(.618034*(q+1)),b=TURN*part(.7548777*(q+1)),far=turn*Math.SQRT2*w.k*WANDER[scale].size/TURN,high=SWELLS/Math.sqrt(1+SWELLS*SWELLS)
  return [scale,far*Math.cos(a),far*Math.sin(a),high*Math.cos(b),high*Math.sin(b)]
}
// Which way most of them go, and the one that all of them together are most like: by
// that crests are counted. `main`: its place in the list. (Where it blows now more and now
// less each counts by what it does in the usual wind and in the strongest: `heft`.)
const heft=w=>w.heft??w.amplitude
export function headOf(waves){
  const go=waves.reduce((s,w)=>[s[0]+w.x*heft(w)**2,s[1]+w.z*heft(w)**2],[0,1e-12]),l=Math.sqrt(go[0]**2+go[1]**2),way=go.map(v=>v/l)
  const energy=waves.reduce((s,w)=>s+heft(w)**2,1e-12),mean=['x','z'].map(c=>waves.reduce((s,w)=>s+w[c]*w.k*heft(w)**2,0)/energy),loud=Math.sqrt(Math.max(1e-12,...waves.map(w=>heft(w)**2)))
  const unlike=w=>(Math.hypot(w.x*w.k-mean[0],w.z*w.k-mean[1])+.05*Math.hypot(...mean))/(heft(w)/loud)
  return {way,main:waves.reduce((a,w,q)=>unlike(w)<unlike(waves[a])?q:a,0)}
}
// How much a wave has a hand in it where crests break: those that run with the
// others, for the wind drives those.
export const pushes=(w,way)=>Math.max(w.x*way[0]+w.z*way[1],0)**2
// The mean square of how tightly the waves of a sea pack its surface, against
// the weight of the water (wind-waves.js 'breaksAt'): of those longer than `split`.
// blown: how high each goes against its amplitude (sea-winds.js `gains`), null: as it is.
export const packs=(state,blown=null)=>state.waves.reduce((s,w,q)=>s+(w.k*w.amplitude*(blown?blown[q]:1)*pushes(w,state.towards))**2/2,0)
// And the mean square of how steep it is for them.
export const steepness=(state,blown=null)=>state.waves.reduce((s,w,q)=>s+(w.k*w.amplitude*(blown?blown[q]:1))**2/2,0)
// Both of them for each wind of the table, up to the strongest: [{speed, long, steep}, ...].
export const underWinds=(state,most)=>Array.from({length:BLOWS+1},(_,i)=>{
  const blown=state.waves.map(w=>w.grown[i])
  return {speed:most*i/BLOWS,long:packs(state,blown),steep:steepness(state,blown)}
})

// wind:   [x, z] m/s, the way it blows
// fetch:  metres of open water it blows over
// swell:  waves from far away: [{height, period, towards: [x, z], spread}],
//         height the significant one in metres, spread in degrees
// curl:   how readily its waves throw their lip where they break: 0 they only
//         crumble, 1 as the ground makes them, more: all the more of them
// count:  waves in all; split: metres, no shorter ones
// gale, winds, storms: how hard it may blow there, where and when (sea-winds.js)
// Returns {waves: [{x, z, k, omega, amplitude, phase, wander, grown, deep}], height, period,
// towards, split, wind, fetch, curl, shorter, winds, rises, seed, tile}: all of it as in the
// strongest wind there ever is. grown: how high a wave goes in each of BLOWS + 1 winds from none
// to that, against its amplitude, rises: the same of all of them together. deep: how much of a
// wave's energy is in the tile over deep water (sea-tile.js), if it is any; tile: whether
// there is one.
export function seaState({wind=[0,0],fetch=2e5,swell=[],curl=1,count=null,split=12,seed=1,gale=0,winds:map=null,storms=[]}={}){
  const winds=windsOf({wind,gale,winds:map,storms}),{usual,most}=winds,same=most===usual
  const rand=random(seed),blows=unit(wind),top=Math.sqrt(TURN*G/split),parts=[]
  count??=same?30:32
  for(const s of swell){
    if(!(s.height>0&&s.period>0))throw RangeError('A swell needs a height and a period')
    const w=TURN/s.period,density=q=>Math.exp(-(((q-w)/(.11*w))**2)/2)+.02*Math.exp(-(((q-w)/(.3*w))**2)/2)
    parts.push({energy:(s.height/4)**2,often:(s.height/4)**2,towards:unit(s.towards??[1,0]),spread:(s.spread??14)*Math.PI/180,from:.72*w,to:Math.min(1.45*w,top),density,draw:density})
  }
  // What a wind raises: how much of it is longer than `split`, and how much is not.
  const raised=s=>{let long=0,rest=0;for(let q=.3*s.peak,step=.004*s.peak;q<30*s.peak;q+=step){const e=s.density(q)*step;if(q<top)long+=e;else rest+=e}return [long,rest]}
  const wave=windSpectrum(most,fetch),[long,shorter]=raised(wave)
  if(long>1e-6&&.6*wave.peak<top){
    // Where it blows now more and now less one list of waves has to serve each of these
    // winds: a share of them for each, most for the usual one and for the strongest. even:
    // how much of that goes by the height of the waves; the rest goes by how steep they are.
    const from=.6*wave.peak,kinds=(same?[[most,1,.45]]:[[usual,2,.6],[most,2,.85],[.75*most,1.5,.85],[.55*most,1,.85],[.4*most,1,.85],[.28*most,1,.85]]).map(([u,much,even])=>({...windSpectrum(u,fetch),much,even})).filter(s=>.6*s.peak<top)
    const to=Math.min(top,4*Math.max(...kinds.map(s=>s.peak)))
    if(!same)for(const s of kinds){let all=0;for(let i=0;i<512;i++)all+=s.density(from+(i+.5)/512*(to-from))*(to-from)/512;s.much/=Math.max(all,1e-12)}
    const mean=(w,f)=>{let a=0,b=0;for(const s of kinds){const d=s.much*s.density(w);a+=d*f(s);b+=d}return a/Math.max(b,1e-30)}
    parts.push({energy:long,often:same?long:raised(windSpectrum(usual,fetch))[0],towards:blows,from,to,density:wave.density,
      draw:w=>kinds.reduce((a,s)=>a+s.much*s.density(w)*(s.even+(1-s.even)*(w/s.peak)**4),0),sharp:same?wave.spread:w=>mean(w,s=>s.spread(w)),
      winds:Array.from({length:BLOWS},(_,i)=>windSpectrum(most*i/BLOWS,fetch))})
  }
  const energy=parts.reduce((a,p)=>a+p.energy,0),often=parts.reduce((a,p)=>a+p.often,0),waves=[]
  // (Its shortest wave is that of the usual list.)
  const tile=split<=12&&long>1e-6&&raisesTile(most,fetch)
  for(const [n,p] of parts.entries()){
    // The spectrum is cut into one piece for each wave: finely where it is
    // strong, so that no two waves keep in step, and finely enough where it is
    // steep, for the short waves on the backs of the long ones.
    const of=n===parts.length-1?count-waves.length:Math.max(4,Math.round(count*(.25/parts.length+.75*(p.energy/energy+p.often/Math.max(often,1e-12))/2)))
    const steps=2048,sum=new Float64Array(steps+1),power=new Float64Array(steps+1)
    for(let i=0;i<steps;i++){
      const w=p.from+(i+.5)/steps*(p.to-p.from)
      power[i+1]=power[i]+p.density(w);sum[i+1]=sum[i]+p.draw(w)
    }
    const find=want=>{
      let a=0,b=steps
      while(b-a>1){const m=a+b>>1;if(sum[m]<want)a=m;else b=m}
      return a+(want-sum[a])/Math.max(sum[b]-sum[a],1e-30)
    }
    const total=q=>{const i=Math.min(steps-1,Math.floor(q));return power[i]+(power[i+1]-power[i])*(q-i)}
    // Directions in shuffled strata: neither a gap nor a favourite.
    const turns=Array.from({length:of},(_,i)=>(i+rand())/of)
    for(let i=of-1;i>0;i--){const j=Math.floor(rand()*(i+1));[turns[i],turns[j]]=[turns[j],turns[i]]}
    for(let i=0;i<of;i++){
      const omega=p.from+find((i+.15+.7*rand())/of*sum[steps])/steps*(p.to-p.from)
      const a=i?find(i/of*sum[steps]):0,b=i===of-1?steps:find((i+1)/of*sum[steps]),share=(total(b)-total(a))/power[steps]
      // How much there is of that piece in another wind.
      const piece=s=>{let e=0;for(let j=0;j<32;j++)e+=s.density(p.from+(a+(j+.5)/32*(b-a))/steps*(p.to-p.from));return e},whole=p.winds?piece(p):1
      const grown=p.winds?[...p.winds.map(s=>Math.sqrt(piece(s)/Math.max(whole,1e-30))),1]:new Array(BLOWS+1).fill(1)
      let angle
      if(p.sharp){
        const s=p.sharp(omega),bins=180,c=new Float64Array(bins+1)
        for(let j=0;j<bins;j++)c[j+1]=c[j]+Math.cos((j+.5-bins/2)/bins*Math.PI)**(2*s)
        let j=0;while(j<bins-1&&c[j+1]<turns[i]*c[bins])j++
        angle=((j+(turns[i]*c[bins]-c[j])/Math.max(c[j+1]-c[j],1e-30))/bins-.5)*2*Math.PI
      }else{
        // Of a bell curve, by the inverse of its sum (Acklam's middle part is enough).
        const u=Math.min(.985,Math.max(.015,turns[i]))-.5
        angle=p.spread*u*(2.50662823884+u*u*(-18.61500062529+u*u*(41.39119773534-25.44106049637*u*u)))/(1+u*u*(-8.4735109309+u*u*(23.08336743743+u*u*(-21.06224101826+3.13082909833*u*u))))
      }
      const co=Math.cos(angle),si=Math.sin(angle),k=omega*omega/G
      const amplitude=Math.sqrt(2*p.energy*share),deep=tile&&p.sharp?deepPart(TURN/k):0,usually=amplitude*(p.winds&&!same?Math.sqrt(piece(windSpectrum(usual,fetch))/Math.max(whole,1e-30)):1)
      waves.push({x:p.towards[0]*co-p.towards[1]*si,z:p.towards[0]*si+p.towards[1]*co,k,omega,amplitude,phase:rand()*TURN,grown,...(same?{}:{heft:Math.sqrt((amplitude**2+usually**2*energy/Math.max(often,1e-12))/2)}),...(deep>0?{deep}:{}),swell:!p.sharp})
    }
  }
  for(const [q,w] of waves.entries())w.wander=wanders(w,w.swell?.08:.16,q)
  for(const w of waves)delete w.swell
  const mean=waves.reduce((a,w)=>[a[0]+w.x*heft(w)**2,a[1]+w.z*heft(w)**2],[0,0]),pace=waves.reduce((a,w)=>a+w.omega*w.amplitude**2,0),all=waves.reduce((a,w)=>a+w.amplitude**2,0)
  return {waves,height:4*Math.sqrt(energy),period:waves.length?TURN*2*energy/pace:0,towards:waves.length?unit(mean):blows,split,wind,fetch,curl,shorter:4*Math.sqrt(shorter),
    seed,tile,winds,rises:Array.from({length:BLOWS+1},(_,i)=>i<BLOWS&&all>0?Math.sqrt(waves.reduce((a,w)=>a+(w.amplitude*w.grown[i])**2,0)/all):1)}
}

// ------------------------------------------------- what the ground does
// A wave runs in as high as it is until it is too high for the water under it, each by
// its own height: the high ones of a set break far out, the low ones close to the
// beach. How high that is against the depth was measured on thousands of waves in the
// field (Carini 2019, at Duck: .65 for those that spill, .75 for those that plunge).
export const BREAKS_AT=.7
// One of many stretches of a crest sooner than another. s: metres along the crest, u:
// its number. (On a gentle beach a hundredth of this is a metre of the way in. So it has
// to change slowly along a crest, or that would break here and there and nowhere peel.
// And where one wave broke first the next one often does.)
export const crestBreaks=(s,u)=>BREAKS_AT*(1+.3*gnoise(s/110,.45*u)+.1*gnoise(s/37+31,.7*u))
// Where the ground rises fast they get higher before they break, and more so long ones
// (Battjes 1974). rises: metres in a metre; h: of water; slow: (period / 2 pi)^2.
export const steeper=(rises,h,slow)=>Math.min(1.35,Math.max(.9,1+.14*Math.log(4*Math.max(rises,.003)*Math.sqrt(88*slow/Math.max(h,.1)))))
// What is broken loses height until it is low for the depth, and no more from there on
// (Dally, Dean and Dalrymple 1985). So it gets whole again over deeper water, and on
// ground that goes on rising it goes down with the depth, higher for it where that is
// steep. How fast goes by its own length, as in a bore: with this one number a wave that
// turned over loses a quarter of its energy in the first tenth of it and half in two, one
// that spills a fifth and a third, and what has been broken for long a seventh in each,
// as was measured (Carini 2019). high: what it would be so far on if nothing were lost; h:
// metres of water there; far: how far, against its length.
export const WEARS=6,WORN=.5
export function wear(high,h,far){
  const low=WORN*h
  return high>low?Math.sqrt(low*low+(high*high-low*low)*Math.exp(-WEARS*far)):high
}
// How high a wave stands at a place that would be `free` metres high there if none ever
// broke. most: how high one can be there before it breaks; worn: how high one is at the
// most that has been broken for long. (The higher it would be, the longer ago it broke.)
export function stands(free,most,worn){
  const w=Math.min(worn,.9*most),t=Math.min(20,Math.max(.2,free/Math.max(most,1e-4))),broken=Math.sqrt(w*w+(most*most-w*w)/(t*t*t*t*t*t))
  const less=Math.min(free,broken),r=less/Math.max(free,broken,1e-6),r4=r*r*r*r,r16=r4*r4*r4*r4
  return less*(1+r16)**-.0625
}
// Where waves lose height on their way in, the water that they carry in piles up before
// the beach, and where they are about to break it lies a little lower (Longuet-Higgins
// and Stewart 1964). So with each group of high ones that comes in the level goes up, and
// down again after it: on a flat beach that, more than any one wave, is what runs up.
// Metres above the level at rest. free: how high they would be there if none ever broke;
// deep: `sill`, metres; breaks: `crestBreaks`. (As high as was measured at the edge of
// beaches, a sixth to a third of the height far out: Guza and Thornton 1981, Stockdon 2006.)
// On land, less than nothing deep, it goes on rising until it meets the ground.
export const PILES=.17,SINKS=.03,SHALLOWEST=.12
export function raisedBy(free,deep,breaks){
  // (How deep it was where they broke: as shallow water raises them, by Green's law.)
  // (Nothing yet where it does not break: most places, so they are not worked out for nothing.)
  const brink=free<breaks*deep&&deep>SHALLOWEST?0:(free/breaks)**.8*Math.max(deep,SHALLOWEST)**.2
  return PILES*Math.min(Math.max(brink-deep,0),brink/(1-PILES))-SINKS*Math.max(deep,0)*Math.min(free/(BREAKS_AT*Math.max(deep,.01)),1)**2
}
// How far up a beach the waves of the open sea run, metres above its level at rest: one
// in fifty runs farther. The law of Stockdon and others, 2006, from ten beaches. rises:
// metres a metre that the beach does.
export function runUp(height,period,rises=.08){
  if(!(height>0))return 0
  const both=height*G*period*period/TURN,steep=rises*Math.sqrt(both)/height
  return steep<.3?.043*Math.sqrt(both):1.1*height*(.35*steep+.5*Math.hypot(.75*steep,.06*Math.sqrt(both)/height))
}
// The foam that breakers leave on a sea whose waves are so many metres high. foamLife: how
// long it lasts, seconds (flow-window.js); feeds: how much of the bubbles that they drive down
// comes up again as foam: in the surf of a gale, or of a swell as high as a room, so much that it is
// four fifths white all the time (counted in films and photographs), while an everyday surf
// is clear again before the next wave. lasts: how far it reaches behind them for that, against
// an everyday sea, as the live water shows it (barrels-wgsl.js `foam_left`). torn: how many
// metres, on top of what small waves do, the foam of such waves begins and ends beside where the
// book of breakers has it: high waves break in large pieces with torn edges.
export const surfFoam=high=>{
  const soft=t=>t*t*(3-2*t),from=(low,wide)=>soft(Math.min(1,Math.max(0,(high-low)/wide))),feeds=.5*from(1.2,2)
  return {foamLife:4.5+1.5*Math.min(high,6),feeds,lasts:1+feeds,torn:18*from(1.2,2.8)}
}
// All waves count as long ones where the water is shallower than this, metres.
export const SHALLOWS=.35
// High waves run faster than low ones: as if the water were so much deeper. Where they
// break they were seen to go 1.23 times as fast as low waves would (Carini 2019). tall: how
// high the waves of the sea are.
export function asDeep(h,tall){const x=Math.min(1,2.1*tall/Math.max(h,.01));return h*(1+.5*x*Math.sqrt(x))}
// (Height over depth from which on most waves of a sea break: of all of them, four times
// the root of their mean square.)
const MANY=.55
// depth: metres under the level of rest, one number a cell (0 and less: land)
// shallow: the least depth in each cell, if it is known: single stones
// outer: a coarser map around this one, or null: open water on every side
// Returns {origin, cell, width, height, count, lag, gain, surf, sill, worn, tall,
// loose, open, lee, depth}: per wave and cell `lag` (radians the phase is ahead of the
// deep-water wave's) and `gain` (its amplitude over the deep one's, if none ever
// broke); per cell `tall`, how high all of them would be together, metres; `sill`, how
// deep the water is for whoever is about to break there, against how deep it is (less
// behind a bar: as deep as it was over the bar); `worn`, how high one is there at the
// most that broke long ago, against the depth; `surf`, how much higher the waves are
// than the water lets them, 1 where most of them break; `loose`: 1 where the live
// water carries them by itself, 0 far from it; `open`: how much of the open sea a place is
// (`deepShare` in sea-tile.js), and `lee`: how high the waves of the tile go there, as those
// of the list that they stand for.
export function seaMap(options){
  const run=seaMapping(options)
  for(;;){const r=run.next();if(r.done)return r.value}
}
// The same in portions of a few milliseconds, one each `next()`, for a page
// or a server that has something else to do in between.
export function* seaMapping({state,origin,cell,width:w,height:h,depth,shallow=null,outer=null,shallowest=SHALLOWEST}){
  const n=w*h,waves=state.waves,slow=(state.period/TURN)**2,lag=new Float32Array(n*waves.length),gain=new Float32Array(n*waves.length)
  let main=0,pace=null;for(const [q,v] of waves.entries())if(v.amplitude>waves[main].amplitude)main=q
  const rim=(w+2)*(h+2),S=new Float64Array(rim),F=new Float64Array(rim),K=new Float64Array(rim),C=new Float64Array(rim),edge=new Uint8Array(rim)
  const own=c=>c+(w+3)+2*(c/w|0)     // the cell of the grid with a rim
  let deepest=0;for(let c=0;c<n;c++)deepest=Math.max(deepest,depth[c])
  const at=(i,j)=>[origin[0]+(i+.5)*cell,origin[1]+(j+.5)*cell]
  // Outside a map with nothing around it the coast is taken to go on as it
  // runs here: the depth falls along `off` (a plane laid through the ground),
  // the surer the better that plane fits.
  const rand=outer?null:border(w,h),off=outer?null:slopeOf(depth,w,h,deepest)
  yield
  for(const [q,wave] of waves.entries()){
    // Wave number and energy speed by depth, from a table in sqrt(depth).
    const N=512,reach=Math.sqrt(Math.min(deepest,16/wave.k)),tk=new Float64Array(N+2),tc=new Float64Array(N+2)
    for(let i=0;i<=N+1;i++){const d=Math.max(shallowest,(i/N*reach)**2);tk[i]=waveNumber(wave.omega,asDeep(d,state.height));tc[i]=groupSpeed(wave.omega,waveNumber(wave.omega,d),d)}
    if(q===main)pace=d=>{const x=Math.min(1,Math.sqrt(Math.max(d,0))/reach)*N,i=x|0;return tk[i]+(tk[i+1]-tk[i])*(x-i)}
    const c0=groupSpeed(wave.omega,wave.k,1e4)
    S.fill(1e30);F.fill(0);edge.fill(0)
    for(let c=0;c<n;c++){
      const x=Math.min(1,Math.sqrt(Math.max(depth[c],0))/reach)*N,i=x|0,f=x-i,e=own(c)
      K[e]=(tk[i]+(tk[i+1]-tk[i])*f)*cell;C[e]=tc[i]+(tc[i+1]-tc[i])*f
    }
    // Where the waves come in: along the edges they run away from, turned by
    // the ground outside as Snell's law has it on a straight coast; or as
    // the coarser map has them.
    const come=(i,j,nx,nz)=>{
      const c=j*w+i,[x,z]=at(i,j)
      if(!(depth[c]>shallowest))return
      if(outer){
        const o=readMap(outer,q,x,z),e=.5*outer.cell
        if(!o)return
        const gx=(readMap(outer,q,x+e,z)?.lag??o.lag)-(readMap(outer,q,x-e,z)?.lag??o.lag),gz=(readMap(outer,q,x,z+e)?.lag??o.lag)-(readMap(outer,q,x,z-e)?.lag??o.lag)
        if((wave.x*wave.k+gx/(2*e))*nx+(wave.z*wave.k+gz/(2*e))*nz<=0)return
        const a=own(c)
        S[a]=wave.k*(wave.x*x+wave.z*z)+o.lag;F[a]=o.gain**2*C[a]/c0;edge[a]=1
      }else{
        const v=turned[c]
        if(!(v[0]*nx+v[1]*nz>1e-9))return
        const a=own(c)
        S[a]=v[2];F[a]=v[3];edge[a]=1
      }
    }
    const turned=rand&&along({rand,off,wave,depth,shallowest,at,w,k:c=>K[own(c)]/cell})
    for(let i=0;i<w;i++){come(i,0,0,1);come(i,h-1,0,-1)}
    for(let j=0;j<h;j++){come(0,j,1,0);come(w-1,j,-1,0)}
    // Fast sweeping: four orders, until nothing changes. The grid has a rim
    // of its own that no wave reaches, so no cell needs to ask for its edge.
    for(let round=0;round<8;round++){
      let most=0
      for(let o=0;o<4;o++){most=Math.max(most,sweep(S,K,edge,w,h,o));yield}
      if(most<.01)break
    }
    // The energy that comes in through a cell's upwind sides leaves through
    // the others; the same orders carry it along in one or two rounds. (A
    // step of the phase over the wave number behind it is the share of the
    // flow that crosses that side.)
    for(let round=0;round<2;round++)for(let o=0;o<4;o++){carry(S,F,K,edge,w,h,o);yield}
    for(let j=0,b=q*n,a=w+3;j<h;j++,a+=2)for(let i=0;i<w;i++,b++,a++){
      const there=S[a]<1e29
      lag[b]=there?S[a]-wave.k*(wave.x*(origin[0]+(i+.5)*cell)+wave.z*(origin[1]+(j+.5)*cell)):0
      gain[b]=there?Math.sqrt(F[a]*c0/C[a]):0
    }
    yield
  }
  // They break where the water is too shallow for them, and what is lost over a bar is
  // missing behind it. So what the ground lets stand is carried along the way that they
  // run, against how high they would be: how deep the water was (`sill`), and what is
  // left of one that was as high as it could be (`worn`).
  const surf=new Float32Array(n),sill=new Float32Array(n),worn=new Float32Array(n),tall=new Float32Array(n),way=new Float64Array(n)
  const power=new Float64Array(n),lee=new Float32Array(n)
  let deeper=0
  for(const [q,v] of waves.entries()){
    for(let c=0,b=q*n,a=v.amplitude;c<n;c++,b++)power[c]+=(a*gain[b])**2
    if(v.deep>0){const much=v.deep*v.amplitude**2;deeper+=much;for(let c=0,b=q*n;c<n;c++,b++)lee[c]+=much*gain[b]**2}
    if((q&15)===15)yield
  }
  const open=new Float32Array(n)
  for(let c=0;c<n;c++){lee[c]=deeper>0?Math.sqrt(lee[c]/deeper):1;open[c]=deepShare(depth[c])}
  way.fill(1e30)
  if(waves.length)for(let j=0,c=0,b=main*n,v=waves[main];j<h;j++)for(let i=0;i<w;i++,c++,b++)
    if(gain[b]>0)way[c]=v.k*(v.x*(origin[0]+(i+.5)*cell)+v.z*(origin[1]+(j+.5)*cell))+lag[b]
  for(let c=0;c<n;c++)tall[c]=4*Math.sqrt(power[c]/2)
  yield
  const rises=new Float32Array(n)
  let wide=0,deep=0,past=0,up=0,turn=0,rise=0
  const come=(c,m)=>{
    const p=way[c]-way[m]
    if(!(p>0))return
    const s=p/tall[m]*Math.max(depth[m],.02)
    wide+=p;deep+=s*sill[m];past+=s*worn[m];up+=p*depth[m];turn+=p*p;rise+=p*rises[m]
  }
  for(const c of alongWay(way)){
    const i=c%w,j=c/w|0,d=Math.max(depth[c],.02),free=tall[c]=Math.max(tall[c],1e-6)
    wide=deep=past=up=turn=rise=0
    if(i)come(c,c-1);if(i<w-1)come(c,c+1);if(j)come(c,c-w);if(j<h-1)come(c,c+w)
    let far=0
    if(wide>0){
      // (So many metres on from where it comes from, and how fast the ground rises: over
      // the last few heights of the waves.)
      far=turn/wide/pace(d);deep/=wide;past/=wide
      rises[c]=rise/wide+(Math.max(0,up/wide-d)/far-rise/wide)*(1-Math.exp(-far/(4*state.height)))
    }else{
      const o=outer&&readMap(outer,main,...at(i,j)),of=o?Math.max(o.depth,.02)/Math.max(o.tall,1e-6):1
      deep=o?o.sill*of:1e6;past=o?o.worn*of:1e6;rises[c]=.02
    }
    // Significant height against the depth: single waves of a group are up to twice as
    // high and break earlier, so it gets white early.
    surf[c]=Math.min(4,Math.min(free,MANY*deep*free)/(MANY*d))
    sill[c]=Math.min(deep*free/d,steeper(rises[c],d,slow))
    worn[c]=Math.min(.9,wear(Math.min(past*free,.9*d),d,far/(TURN*Math.sqrt(slow*G*d)))/d)
  }
  yield
  // Land beside water goes on with what the water has, and with its phase, so that
  // what blends between cells stays right up to the waterline.
  for(let r=0;r<2;r++){
    const found=[]
    for(let c=0;c<n;c++){
      if(sill[c]>0)continue
      const i=c%w,j=c/w|0;let a=0,b=0,k=0
      const look=(ok,m)=>{if(ok&&sill[m]>0){a+=sill[m];b+=worn[m];k++}}
      look(i>0,c-1);look(i<w-1,c+1);look(j>0,c-w);look(j<h-1,c+w)
      if(k)found.push(c,a/k,b/k)
    }
    for(let f=0;f<found.length;f+=3){sill[found[f]]=found[f+1];worn[found[f]]=found[f+2]}
  }
  for(let c=0;c<n;c++)if(!(sill[c]>0)){sill[c]=1;worn[c]=.5}
  for(let q=0;q<waves.length;q++){
    const b=q*n
    let edge=[]
    for(let c=0;c<n;c++)if(!(gain[b+c]>0))edge.push(c)
    for(let r=0;r<2;r++){
      const found=[]
      for(const c of edge){
        const i=c%w,j=c/w|0;let sum=0,k=0
        const look=(ok,m)=>{if(ok&&(gain[b+m]!==0)){sum+=lag[b+m];k++}}
        look(i>0,c-1);look(i<w-1,c+1);look(j>0,c-w);look(j<h-1,c+w)
        if(k)found.push(c,sum/k)
      }
      for(let f=0;f<found.length;f+=2){lag[b+found[f]]=found[f+1];gain[b+found[f]]=-1e-6}
      edge=edge.filter(c=>gain[b+c]===0)
    }
    if((q&3)===3)yield
  }
  const m={origin,cell,width:w,height:h,count:waves.length,lag,gain,surf,sill,worn,tall,loose:new Float32Array(n),open,lee,depth,shallow}
  const by=looseBy(m,1)
  for(let c=0;c<n;c++){const t=1-Math.min(1,Math.max(0,by[c]));m.loose[c]=1-t*t*(3-2*t)}
  return m
}
// Near where they break, and around anything that stands in the water, the
// live water carries the waves by itself: all of them within the first of these
// metres of such a place, none beyond the second.
const LOOSE=[5,26]
// How far a place is inside of that, 1 and more: all of it, 0 and less: nothing of it.
// high: how high the waves are, against what the map was made for: the lower, the farther
// in they break.
function looseBy({cell,width:w,height:h,surf,tall,depth,shallow},high){
  const n=w*h,away=new Float32Array(n),wild=shallow??depth
  for(let c=0;c<n;c++)away[c]=(high<1?Math.min(surf[c],high*steepFor(tall[c],depth[c])):surf[c])>.72||wild[c]<.35?0:1e6
  const pass=(c,m,d)=>{if(away[m]+d<away[c])away[c]=away[m]+d}
  for(let j=0,c=0;j<h;j++)for(let i=0;i<w;i++,c++){if(i)pass(c,c-1,cell);if(j){pass(c,c-w,cell);if(i)pass(c,c-w-1,1.414*cell);if(i<w-1)pass(c,c-w+1,1.414*cell)}}
  for(let j=h-1,c=n-1;j>=0;j--)for(let i=w-1;i>=0;i--,c--){if(i<w-1)pass(c,c+1,cell);if(j<h-1){pass(c,c+w,cell);if(i<w-1)pass(c,c+w+1,1.414*cell);if(i)pass(c,c+w-1,1.414*cell)}}
  for(let c=0;c<n;c++)away[c]=1-(away[c]-LOOSE[0])/(LOOSE[1]-LOOSE[0])
  return away
}
// How high they would be for the depth if none ever broke, 1: most of them are too high.
const steepFor=(tall,depth)=>tall/(MANY*Math.max(depth,.02))
// The same for every height that they may have, for the cards, three numbers a cell: from
// which height on, in doublings against that of the map (less than nothing: from a lower
// one), half of them are loose there, over how many more none of them become all (as
// smoothstep goes, from the first less the second to both together), and how high the
// highest would be for the depth if none ever broke. (`sea_breaks` in sea-wgsl.js.)
export function loosens(m){
  const n=m.width*m.height,out=new Float32Array(3*n),T=Array.from({length:LOWER+1},(_,j)=>looseBy(m,2**(-j/2)))
  const last=LOWER/2
  for(let c=0;c<n;c++){
    // (So many doublings lower it is no more than that.)
    const falls=to=>{
      for(let j=1;j<=LOWER;j++)if(T[j][c]<=to){const a=Math.min(T[j-1][c],1.2),b=Math.max(T[j][c],-.2);return .5*(j-1+(a-to)/Math.max(a-b,1e-6))}
      return null
    }
    const first=T[0][c],end=T[LOWER][c]
    let half=.125,wide=.125
    if(first>=1){
      const a=falls(.75),b=falls(.25)
      if(a===null){half=-2*last-1;wide=1}
      else{
        wide=b===null?Math.min(64,(last-a)/Math.max(2*(.75-end),1e-3)):Math.max(b-a,.125);half=b===null?-a-.5*wide:-.5*(a+b)
        // (At the height of the map it is all of it, as the map says.)
        if(-half<wide){if(b===null)wide=Math.min(64,last/Math.max(2*(1-end),1e-3));else wide=-half;half=-wide}
      }
    }else if(first>0){
      const a=falls(.5*first)
      wide=Math.max(a===null?Math.min(64,last/Math.max(2*(first-end),1e-3)):a/first,.125);half=wide*(1-2*first)
    }
    out[3*c]=half;out[3*c+1]=wide;out[3*c+2]=Math.min(steepFor(m.tall[c],m.depth[c]),4e3)
  }
  return out
}
// (Half a doubling at a time, down to a sixteenth.)
const LOWER=8
// One of the four orders of a sweep: the phase of each cell from the two of
// its neighbours that the wave has passed already. Returns the largest change.
function sweep(S,K,edge,w,h,o){
  const W=w+2,di=o&1?-1:1,dj=o&2?-W:W
  let most=0
  for(let r=0,row=dj>0?W+1:h*W+1;r<h;r++,row+=dj)for(let k=0,c=di>0?row:row+w-1;k<w;k++,c+=di){
    if(edge[c])continue
    const l=S[c-1],m=S[c+1],u=S[c-W],v=S[c+W],a=l<m?l:m,b=u<v?u:v,g=K[c],d=a-b
    const s=d>=g?b+g:d<=-g?a+g:.5*(a+b+Math.sqrt(2*g*g-d*d))
    if(s<S[c]){if(S[c]-s>most)most=S[c]-s;S[c]=s}
  }
  return most
}
function carry(S,F,K,edge,w,h,o){
  const W=w+2,di=o&1?-1:1,dj=o&2?-W:W
  for(let r=0,row=dj>0?W+1:h*W+1;r<h;r++,row+=dj)for(let k=0,c=di>0?row:row+w-1;k<w;k++,c+=di){
    const s=S[c]
    if(edge[c]||s>1e29)continue
    let come=0,wide=0,leave=0,p
    p=s-S[c-1];if(p>0){come+=p*F[c-1];wide+=p}else if(p>-1e29)leave-=p/K[c-1]
    p=s-S[c+1];if(p>0){come+=p*F[c+1];wide+=p}else if(p>-1e29)leave-=p/K[c+1]
    p=s-S[c-W];if(p>0){come+=p*F[c-W];wide+=p}else if(p>-1e29)leave-=p/K[c-W]
    p=s-S[c+W];if(p>0){come+=p*F[c+W];wide+=p}else if(p>-1e29)leave-=p/K[c+W]
    if(!(wide>0))continue
    // Rays that cross would pile up without end.
    const plain=come/wide,kept=leave>.2?come/K[c]/leave:plain
    F[c]=Math.min(Math.max(kept,.6*plain),1.4*plain,5)
  }
}
// The cells in the order in which a wave gets to them; those it never gets to
// are left out.
function alongWay(way){
  let lo=Infinity,hi=-Infinity,count=0
  for(let c=0;c<way.length;c++)if(way[c]<1e29){const v=way[c];if(v<lo)lo=v;if(v>hi)hi=v;count++}
  if(!count)return []
  // Into fine steps first, then in order within a step.
  const steps=1<<17,scale=(steps-1)/Math.max(hi-lo,1e-9),first=new Uint32Array(steps+1),out=new Uint32Array(count)
  for(let c=0;c<way.length;c++)if(way[c]<1e29)first[((way[c]-lo)*scale|0)+1]++
  for(let s=0;s<steps;s++)first[s+1]+=first[s]
  for(let c=0;c<way.length;c++)if(way[c]<1e29)out[first[(way[c]-lo)*scale|0]++]=c
  for(let k=1;k<count;k++){
    const c=out[k],v=way[c];let m=k
    while(m&&way[out[m-1]]>v){out[m]=out[m-1];m--}
    out[m]=c
  }
  return out
}
// The cells of a grid's edge, once around.
function border(w,h){
  const out=[]
  for(let i=0;i<w;i++)out.push(i)
  for(let j=1;j<h;j++)out.push(j*w+w-1)
  for(let i=w-2;i>=0;i--)out.push((h-1)*w+i)
  for(let j=h-2;j>0;j--)out.push(j*w)
  return out
}
// The way in which the ground falls off, [x, z], and how sure that is, 0..1.
function slopeOf(depth,w,h,deepest){
  let n=0,mx=0,mz=0,md=0
  const each=f=>{for(let j=0,c=0;j<h;j++)for(let i=0;i<w;i++,c++)f(i,j,Math.min(Math.max(depth[c],-.1*deepest),deepest))}
  each((i,j,d)=>{n++;mx+=i;mz+=j;md+=d})
  mx/=n;mz/=n;md/=n
  let xx=0,zz=0,xd=0,zd=0,dd=0
  each((i,j,d)=>{xx+=(i-mx)**2;zz+=(j-mz)**2;xd+=(i-mx)*(d-md);zd+=(j-mz)*(d-md);dd+=(d-md)**2})
  const gx=xd/Math.max(xx,1e-9),gz=zd/Math.max(zz,1e-9),l=Math.hypot(gx,gz)
  if(!(l>1e-9)||!(dd>1e-9))return [1,0,0]
  const fit=Math.min(1,Math.max(0,(gx*xd+gz*zd)/dd))
  return [gx/l,gz/l,Math.min(1,Math.max(0,(fit-.15)/.45))]
}
// A wave along the edge of a map: for each cell its wave number as a vector,
// its phase, and its energy flux over that of the wave over deep water. The
// part of the wave number along the coast stays; the rest follows the depth.
function along({rand,off,wave,depth,shallowest,at,w,k}){
  const out=[],n=rand.length
  let start=0;for(let r=1;r<n;r++)if(depth[rand[r]]>depth[rand[start]])start=r
  for(const c of rand){
    const wet=depth[c]>shallowest,here=wet?k(c):wave.k
    let x=wave.x,z=wave.z,f=1
    if(off[2]>0){
      const run=wave.x*off[0]+wave.z*off[1],side=wave.k*(wave.z*off[0]-wave.x*off[1]),rest=Math.sqrt(Math.max(here*here-side*side,.02*here*here))
      // Waves that run out from the coast never came from there.
      const to=run<0?-rest:rest,X=to*off[0]-side*off[1],Z=to*off[1]+side*off[0],l=Math.hypot(X,Z)
      x+=(X/l-x)*off[2];z+=(Z/l-z)*off[2]
      const m=Math.hypot(x,z)||1;x/=m;z/=m
      f+=(Math.min(2,Math.max(Math.abs(run),.05)*l/rest)-1)*off[2]
    }
    out[c]=[x*here,z*here,0,f]
  }
  const [x,z]=at(rand[start]%w,rand[start]/w|0)
  out[rand[start]][2]=wave.k*(wave.x*x+wave.z*z)
  for(const step of [1,-1])for(let r=1,last=rand[start];r<=n>>1;r++){
    const c=rand[((start+step*r)%n+n)%n],a=out[last],b=out[c],p=at(last%w,last/w|0),q=at(c%w,c/w|0)
    b[2]=a[2]+.5*((a[0]+b[0])*(q[0]-p[0])+(a[1]+b[1])*(q[1]-p[1]))
    last=c
  }
  return out
}
// What a map holds at a place, blended between its cells, or null outside.
function readMap(m,q,x,z){
  const u=(x-m.origin[0])/m.cell-.5,v=(z-m.origin[1])/m.cell-.5
  if(u<-.5||v<-.5||u>m.width-.5||v>m.height-.5)return null
  const i=Math.min(m.width-2,Math.max(0,Math.floor(u))),j=Math.min(m.height-2,Math.max(0,Math.floor(v)))
  const f=Math.min(1,Math.max(0,u-i)),g=Math.min(1,Math.max(0,v-j)),n=m.width*m.height,a=j*m.width+i,b=q*n
  const mix=t=>(t[a]*(1-f)+t[a+1]*f)*(1-g)+(t[a+m.width]*(1-f)+t[a+m.width+1]*f)*g
  const part=(t,o)=>(t[o+a]*(1-f)+t[o+a+1]*f)*(1-g)+(t[o+a+m.width]*(1-f)+t[o+a+m.width+1]*f)*g
  return {lag:part(m.lag,b),gain:part(m.gain,b),surf:mix(m.surf),sill:mix(m.sill),worn:mix(m.worn),tall:mix(m.tall),depth:m.depth?mix(m.depth):0}
}

// The level at a place. maps: finest first. Outside all of them the waves
// run as over deep water. high: how high they go against what the state says.
// winds: how hard it blows where and when (sea-winds.js `seaWinds`), null: everywhere as
// hard as it ever does.
// Water that is drawn together stands higher in what is short: such waves are a little
// higher on the crests of long ones than in their troughs. packs: how much it is.
const squeezed=packs=>Math.min(.5,Math.max(-.5,packs))
// Nowhere does the water of a wave run faster over the ground (m/s).
const FASTEST=4
// The wind draws the top of the open sea along, and what floats on it: by this share of itself.
export const DRIFTS=.03
export function seaAt({state,maps=[],winds=null}){
  const waves=state.waves,N=waves.length,{way,main}=headOf(waves),tile=seaTile(state),blown_=state.winds?.way??[0,0],most_=state.winds?.most??0
  // What the maps say of a place: how much each counts there, for they blend over their
  // border, and between which of its cells it lies. (All of this and the lists below are only
  // there so that a question leaves nothing behind.)
  const slots=maps.map(m=>({m,s:0,a:0,w:new Float64Array(4)})),on=[]
  let left=1
  function where(x,z){
    on.length=0;left=1
    for(const o of slots){
      const m=o.m,e=Math.min(x-m.origin[0],z-m.origin[1],m.origin[0]+m.width*m.cell-x,m.origin[1]+m.height*m.cell-z)
      if(e<=0)continue
      const t=Math.min(1,e/(4*m.cell+16)),s=t*t*(3-2*t)*left
      if(s>0){
        const u=(x-m.origin[0])/m.cell-.5,v=(z-m.origin[1])/m.cell-.5,i=Math.min(m.width-2,Math.max(0,Math.floor(u))),j=Math.min(m.height-2,Math.max(0,Math.floor(v)))
        const f=Math.min(1,Math.max(0,u-i)),g=Math.min(1,Math.max(0,v-j))
        o.s=s;o.a=j*m.width+i;o.w[0]=(1-f)*(1-g);o.w[1]=f*(1-g);o.w[2]=(1-f)*g;o.w[3]=f*g
        on.push(o)
      }
      left-=s
      if(left<=1e-4)break
    }
  }
  const read=({m,a,w},of,b=0)=>of[b+a]*w[0]+of[b+a+1]*w[1]+of[b+a+m.width]*w[2]+of[b+a+m.width+1]*w[3]
  // Metres of water at rest (less than nothing on land): by the finest map there, or
  // as good as endless.
  const deep=()=>on.length&&on[0].m.depth?read(on[0],on[0].m.depth):1e3
  // How much of the open sea it is.
  const opens=()=>{let t=left;for(const o of on)t+=o.s*(o.m.open?read(o,o.m.open):1);return Math.min(t,1)}
  const blow=(x,z,seconds)=>winds?winds.at(x,z,seconds):Infinity
  // The waves, by what is asked of them; how far each has turned here and how high it goes, by
  // itself (turn, tall) and with what the maps make of it (goes, much).
  const row=f=>Float64Array.from(waves,f),none=()=>new Float64Array(N)
  const UX=row(v=>v.x),UZ=row(v=>v.z),K=row(v=>v.k),KX=row(v=>v.k*v.x),KZ=row(v=>v.k*v.z),OMEGA=row(v=>v.omega),DEEPER=row(v=>v.deep??0)
  const mood=new Float64Array(8),turn=none(),tall=none(),goes=none(),much=none(),high_=tile?new Float32Array(tile.bands):null
  function stand(x,z,seconds,high,u,t){
    wander(x,z,mood)
    const blown=winds&&winds.gains(u)
    for(let q=0;q<N;q++){
      const v=waves[q],w=v.wander,o=2*w[0]
      turn[q]=v.phase-v.omega*seconds+w[1]*mood[o]+w[2]*mood[o+1]
      tall[q]=high*(w[3]*mood[o]+w[4]*mood[o+1]+STEADY)*v.amplitude*(blown?blown[q]:1)*(t>0&&DEEPER[q]>0?Math.sqrt(1-DEEPER[q]*t*t):1)
    }
  }
  // Where the water that is over a place now belongs, [X, Z]: as far off as the waves have
  // carried it, found in so many steps.
  let X=0,Z=0
  function ride(x,z,t,steps){
    X=x;Z=z
    for(let n=0;n<steps;n++){
      let dx=0,dz=0
      for(let q=0;q<N;q++){
        if(much[q]===0)continue
        const d=much[q]*Math.sin(KX[q]*X+KZ[q]*Z+goes[q]);dx+=UX[q]*d;dz+=UZ[q]*d
      }
      X=x+t*dx;Z=z+t*dz
    }
  }
  // Which way a wave goes at a place: by the slope of its phase, for the ground has turned it.
  const wx_=[0,0]
  function wayOf(v,{m,a,w},b){
    const L=m.lag,l0=L[b+a],l1=L[b+a+1],l2=L[b+a+m.width],l3=L[b+a+m.width+1]
    const gx=v.k*v.x+((l1-l0)*(w[0]+w[1])+(l3-l2)*(w[2]+w[3]))/m.cell,gz=v.k*v.z+((l2-l0)*(w[0]+w[2])+(l3-l1)*(w[1]+w[3]))/m.cell,l=Math.sqrt(gx*gx+gz*gz)
    if(l>1e-9&&gx*v.x+gz*v.z>0){wx_[0]=gx/l;wx_[1]=gz/l}else{wx_[0]=v.x;wx_[1]=v.z}
    return wx_
  }
  // more: takes how steep it is and how fast the water runs on top, [x, z] each. (Where the
  // ground has a hand in it only how fast: `at` below asks for the slope another way.)
  function level(x,z,seconds,high=1,more=null){
    if(!(high>0)){if(more)more.fill(0);return 0}
    where(x,z)
    const h=deep(),t=opens(),u=blow(x,z,seconds)
    let sill=left,worn=.5*left,lee=left
    for(const o of on){sill+=o.s*read(o,o.m.sill);worn+=o.s*read(o,o.m.worn);if(tile)lee+=o.s*read(o,o.m.lee)}
    stand(x,z,seconds,high,u,t)
    if(t>0){
      let sum=0
      for(let q=0;q<N;q++){
        if(!on.length){goes[q]=turn[q];much[q]=tall[q];sum+=Math.abs(tall[q]);continue}
        let c=left,s=0
        for(const o of on){const b=q*o.m.width*o.m.height,g=o.s*Math.max(read(o,o.m.gain,b),0),l=read(o,o.m.lag,b);c+=g*Math.cos(l);s+=g*Math.sin(l)}
        goes[q]=turn[q]+Math.atan2(s,c);much[q]=tall[q]*Math.sqrt(c*c+s*s);sum+=Math.abs(much[q])
      }
      // Where the ground has nothing to say to them, as nearly everywhere at sea, they just
      // add up.
      if(t>=.9999&&2*sum<.28*sill*h){
        ride(x,z,1,2)
        let y=0,dx=0,dz=0,ux=0,uz=0,sx=0,sz=0,wx=0,wz=0,vx=0,vz=0,a=0,b=0,c=0
        for(let q=0;q<N;q++){
          if(much[q]===0)continue
          const p=KX[q]*X+KZ[q]*Z+goes[q],up=much[q]*Math.cos(p),on_=much[q]*Math.sin(p)
          y+=up;dx+=UX[q]*on_;dz+=UZ[q]*on_;ux+=UX[q]*up;uz+=UZ[q]*up;sx-=KX[q]*on_;sz-=KZ[q]*on_;wx+=KX[q]*up;wz+=KZ[q]*up
          a+=KX[q]*UX[q]*up;c+=KZ[q]*UZ[q]*up
          if(more){const w=OMEGA[q]*up;vx+=UX[q]*w;vz+=UZ[q]*w;b+=KX[q]*UZ[q]*up}
        }
        // (The last little step by how steep it is there.)
        const nx=x+dx,nz=z+dz
        y+=sx*(nx-X)+sz*(nz-Z)+.5*(ux*wx+uz*wz-dx*sx-dz*sz)
        if(tile){
          const f=high*lee*(1+squeezed(a+c))
          y+=f*tile.at(nx,nz,seconds,tile.gains(u,high_),more)
          if(more){sx+=f*more[0];sz+=f*more[1];vx+=f*more[2];vz+=f*more[3]}
        }
        // (Where water is drawn together what is steep gets steeper.)
        if(more){const fold=Math.max((1-a)*(1-c)-b*b,.2);more[0]=((1-c)*sx+b*sz)/fold;more[1]=((1-a)*sz+b*sx)/fold;more[2]=vx+DRIFTS*Math.min(u,most_)*blown_[0];more[3]=vz+DRIFTS*Math.min(u,most_)*blown_[1]}
        return y
      }
      ride(x,z,t,3)
    }else{X=x;Z=z}
    let y=0,ex=0,ey=0,sum=0,all=1e-9,count=0,sure=0,packs=0,vx=0,vz=0,cx=0,cz=0
    if(t>0){
      let dx=0,dz=0,ux=0,uz=0,sx=0,sz=0,wx=0,wz=0
      for(let q=0;q<N;q++){
        if(much[q]===0)continue
        const p=KX[q]*X+KZ[q]*Z+goes[q],up=much[q]*Math.cos(p),on_=much[q]*Math.sin(p)
        dx+=UX[q]*on_;dz+=UZ[q]*on_;ux+=UX[q]*up;uz+=UZ[q]*up;sx+=KX[q]*on_;sz+=KZ[q]*on_;wx+=KX[q]*up;wz+=KZ[q]*up;packs+=K[q]*up
      }
      y=.5*t*(ux*wx+uz*wz+dx*sx+dz*sz)
    }
    for(let q=0;q<N;q++){
      const v=waves[q],here=KX[q]*X+KZ[q]*Z+turn[q],high=tall[q]
      if(high===0&&q!==main)continue
      const number=v.k/Math.sqrt(Math.tanh(v.k*Math.max(h,SHALLOWS))),whole=Math.exp(-.72*number*number)
      // (Metres a second for each metre that it stands up.)
      const fast=more?v.omega/Math.tanh(Math.max(v.k*Math.max(h,0)/Math.sqrt(Math.tanh(Math.max(v.k*h,1e-4))),.05)):0
      for(let p=left>1e-4?-1:0;p<on.length;p++){
        const o=p<0?null:on[p],b=o?q*o.m.width*o.m.height:0,gain=o?read(o,o.m.gain,b):1
        if(!(gain>0))continue
        const s=o?o.s:left,a=high*gain,phase=o?here+read(o,o.m.lag,b):here,c=Math.cos(phase),e=whole*s*a
        y+=s*crest(phase,a,v.k,(1-whole)*(1-t));ex+=e*c;ey+=e*Math.sin(phase);sum+=e*number;all+=e
        if(more){const to=o?wayOf(v,o,b):[v.x,v.z],f=s*a*fast;vx+=f*c*to[0];vz+=f*c*to[1];cx+=whole*f*to[0];cz+=whole*f*to[1]}
        if(q===main&&s>sure){count=phase;sure=s}
      }
    }
    // They stand no higher than the ground lets them, and all go down together there.
    const e=Math.sqrt(ex*ex+ey*ey),number=sum/all,[free,stand_,raised]=leftOf(e,number,h,x*-way[1]+z*way[0],-count/TURN-.0875,sill,worn),g=free>0?stand_/free:1
    const stands=ridge(g*ex,g*ey,number,Math.max(h+Math.max(raised,0),0),stand_,t)-g*ex
    y=g*y+stands
    if(more){vx=g*vx+cx/all*stands;vz=g*vz+cz/all*stands}
    if(tile&&t>0){
      const f=t*high*lee*(1+squeezed(t*packs))
      y+=f*tile.at(X,Z,seconds,tile.gains(u,high_),more)
      if(more){vx+=f*more[2];vz+=f*more[3]}
    }
    y+=raised
    if(more){
      // (Water thrown up runs slower than it is high.)
      const f=h/Math.max(h+Math.max(y,0),.05),most=FASTEST/Math.max(Math.sqrt(vx*vx+vz*vz)*f,FASTEST)
      const d=t>0?DRIFTS*t*Math.min(u,most_):0
      more[0]=more[1]=0;more[2]=vx*f*most+d*blown_[0];more[3]=vz*f*most+d*blown_[1]
    }
    return y
  }
  const told=new Float64Array(4)
  return {state,maps,level,
    at(x,z,seconds,high=1,e=.4){
      if(!(high>0))return {level:0,slope:[0,0],velocity:[0,0]}
      where(x,z)
      if(opens()>=.9999){const y=level(x,z,seconds,high,told);return {level:y,slope:[told[0],told[1]],velocity:[told[2],told[3]]}}
      const slope=[(level(x+e,z,seconds,high)-level(x-e,z,seconds,high))/(2*e),(level(x,z+e,seconds,high)-level(x,z-e,seconds,high))/(2*e)]
      return {level:level(x,z,seconds,high,told),slope,velocity:[told[2],told[3]]}
    },
    // How high its waves are there, as sailors tell it: the mean of the highest third of
    // them, metres from trough to crest.
    height(x,z,seconds,high=1){
      where(x,z)
      const h=deep(),blown=winds&&winds.gains(blow(x,z,seconds))
      let all=0,sill=left,worn=.5*left
      for(const o of on){sill+=o.s*read(o,o.m.sill);worn+=o.s*read(o,o.m.worn)}
      for(const [q,v] of waves.entries()){
        let gain=left
        for(const o of on)gain+=o.s*Math.max(read(o,o.m.gain,q*o.m.width*o.m.height),0)
        all+=(high*v.amplitude*(blown?blown[q]:1)*gain)**2/2
      }
      const free=4*Math.sqrt(all)
      return h>0&&free>1e-6?stands(free,Math.max(sill*h,.01)*BREAKS_AT,worn*h):0
    }}
}
// How high all of them together would be at a place, crest over trough, if none ever
// broke, how high they are, and how much they raise the water. e: half of that as they are
// drawn, for whatever is long enough (`ridgeOf`); number: their wave number, h: depth at
// rest, less than nothing on land; s:
// metres along their crests, u: the number of the one there; sill, worn: what the maps
// say. The same as `sea_left` in sea-wgsl.js.
export function leftOf(e,number,h,s,u,sill,worn){
  const free=freeHeight(e,number,h),deep=h>0?sill*h:h
  if(free<.28*deep)return [free,free,raisedBy(free,deep,BREAKS_AT)]
  const breaks=crestBreaks(s,u-lap(u)),raised=raisedBy(free,deep,breaks),d=Math.max(h+Math.max(raised,0),0)
  return [free,stands(free,Math.max(sill*d,.01)*breaks,worn*d),raised]
}
// One wave: crests a little sharper than troughs (Stokes), more so the
// steeper it is. share: how much of that.
export function crest(turn,amplitude,k,share=1){
  const c=Math.cos(turn),sharp=share*Math.min(.22,1.1*k*amplitude)
  return amplitude*(c+sharp*(2*c*c-1))
}
// What the long waves do together. As a sum of sines they would be as deep as
// they are high; but over a shallow a swell stands up as a narrow ridge with a
// long flat trough before it (cnoidal waves), and in deep water its crests are
// sharper than its troughs (Stokes). Both are one law: how much of a second
// wave, half as long, runs with the first. [ex, ey]: all of them as one, its
// height turned by its phase; number: their wave number there; h: depth.
// Returns metres above the level at rest: `ridgeWgsl` of sea-wgsl.js, number
// for number.
// How narrow such a ridge is (the square of that), and how much higher it stands for it.
function narrowOf(tall,number,h){
  const x=Math.min(5,Math.max(.05,number*h)),s=Math.sinh(x),c=Math.cosh(x),u=.25*number*tall*c*(1+2*c*c)/(s*s*s)
  return Math.min(36,1+u*(10.3-6.3/(1+4*u)))
}
export function freeHeight(tall,number,h){
  const t=Math.min(1,Math.max(0,(narrowOf(tall,number,h)-2)/18))
  return 2*tall*(1+.3*t*t*(3-2*t))
}
// high: metres from its trough to its crest, if that is known. rides: how much of that the
// water does by itself that is drawn together there (`deepShare`).
export function ridgeOf(tall,number,h,high=freeHeight(tall,number,h),rides=0){const narrow=narrowOf(tall,number,h);return [Math.min(.5*high,.6*h),narrow+(1-narrow)*rides]}
export function ridge(ex,ey,number,h,high,rides=0){
  const tall=Math.sqrt(ex*ex+ey*ey)
  if(tall<1e-6)return ex
  const [a,narrow]=ridgeOf(tall,number,h,high,rides),up=tall+ex
  return 2*a*(up/Math.max(up+narrow*(tall-ex),1e-9)-1/(1+Math.sqrt(narrow)))
}
