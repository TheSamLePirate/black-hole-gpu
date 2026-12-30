// The waves a wind raises, from a dozen metres down to a few centimetres:
// thousands of them, summed by Fourier transforms on the graphics card into
// three tiles of different size (wind-waves-wgsl.js). Lakes, seas and ponds
// share them; how much of each a place gets depends on the wind that
// reaches it. For looks only: what a game must agree on are the long waves
// (sea.js) and the water itself.
//
// Where long and short waves together are too steep they break, and are white
// (`water_caps`): how steep that is follows from how much of a sea is white
// at this wind.
//
//   const waves = await windWaves(renderer, {wind: [6, 2], fetch: 2e4})
//   each frame: waves.update({encoder, time, seconds})
//   waves.set({wind: [9, 0]})       any time: the sea follows within a frame
import * as T from "../../three/build/three.webgpu.js"
import {texture,uniform,vec2} from "../../three/build/three.tsl.js"
import {WIND_FIELDS,FADES,KEPT,AROUND,WAYS,ROWS,windWgsl} from './wind-waves-wgsl.js'
import {RIDES} from './sea-wgsl.js'
import {uniformBlock,blockText,shaderModule,kernel,gpuTexture,sharedTexture,once,bindings} from './gpu-kit.js'

const G=9.81,PI=Math.PI
// The spectrum of heights over wave number of a wind sea, m^3: Elfouhaily,
// Chapron, Katsaros and Vandemark, J. Geophys. Res. 102 (1997), which fits
// both the long waves and the slopes Cox and Munk measured in the glitter.
// speed: of the wind 10 m up, m/s. fetch: metres of water it blew over.
//
// They wrote it for seas of an age up to 5. A gale on a lake makes younger ones, up to 20 on
// a pond, and the same formulas hold for those too: from 20 m of water to 3 km, and from 5 to 22
// m/s, the waves are as high as JONSWAP measured (Hasselmann et al., 1973) and all in all as
// steep as Cox and Munk did, both within a sixth (water-lakes.test.js). Only how fast it falls off
// from the longest waves to the shorter ones may not grow with the age any more (YOUNG): there
// would be nothing between waves of some metres and ripples, and a lake in a storm would be ironed.
const YOUNG=2.5
export function windSea(speed,fetch){
  const U=Math.max(speed,.1),X=Math.min(Math.max(fetch,1),1e7)*G/(U*U)
  // Inverse wave age: .84 a fully grown sea, 5 a young one.
  const age=Math.min(25,.84*Math.tanh((X/2.2e4)**.4)**-.75),kp=G*(age/U)**2,cp=U/age
  const drag=Math.sqrt((.8+.065*U)*1e-3)*U,km=370,cm=.23
  const am=.01*(drag<cm?Math.max(0,1+Math.log(drag/cm)):1+3*Math.log(drag/cm)),ap=.006*Math.sqrt(age)
  const peak=age<=1?1.7:1.7+6*Math.log10(age),wide=.08*(1+4/age**3)
  const celerity=k=>Math.sqrt(G/k*(1+(k/km)**2))
  return {speed:U,age,kp,cp,am,ap,peak,wide,drag,
    height(k){
      const c=celerity(k),r=Math.sqrt(k/kp),bump=peak**Math.exp(-((r-1)**2)/(2*wide*wide)),low=Math.exp(-1.25*(kp/k)**2)
      const long=.5*ap*cp/c*low*bump*Math.exp(-Math.min(age,YOUNG)/Math.sqrt(10)*(r-1)),short=.5*am*cm/c*low*Math.exp(-.25*(k/km-1)**2)
      return (long+short)/k**3
    }}
}
// Mean square slope of the waves between two wave numbers.
export function slopes(sea,from,to,steps=64){
  let sum=0
  const step=Math.log(to/from)/steps
  for(let i=0;i<steps;i++){const k=from*Math.exp((i+.5)*step);sum+=k**3*sea.height(k)*step}
  return sum
}
export const significantHeight=(sea,from,to,steps=256)=>{
  let sum=0
  const step=Math.log(to/from)/steps
  for(let i=0;i<steps;i++){const k=from*Math.exp((i+.5)*step);sum+=k*sea.height(k)*step}
  return 4*Math.sqrt(sum)
}
// How tightly a crest of these waves is packed for each metre it stands high:
// their mean wave number, the high ones first.
export const packing=(sea,from,to,steps=32)=>{
  let all=0,high=0
  const step=Math.log(to/from)/steps
  for(let i=0;i<steps;i++){const k=from*Math.exp((i+.5)*step),h=k*sea.height(k);all+=k*h;high+=h}
  return all/Math.max(high,1e-30)
}

// As far along a crest and across it as the surface counts together where it
// breaks, metres: the harder the wind the longer the waves that break, and the
// larger each white crest is.
export const roundness=speed=>{const m=Math.min(.045*speed**1.2,1.6);return [1.5*m,.75*m]}
// What such a mean leaves of the packing of the waves between two wave
// numbers: mean square, each length and direction by itself.
export function packed(sea,from,to,[across,along],steps=32,turns=24){
  let sum=0
  const step=Math.log(to/from)/steps,whole=AROUND.reduce((s,o)=>s+o[2],0)
  for(let i=0;i<steps;i++){
    const k=from*Math.exp((i+.5)*step),c=Math.sqrt(G/k*(1+(k/370)**2)),spread=Math.tanh(.1733+4*(c/sea.cp)**2.5+.13*sea.drag/.23*(.23/c)**2.5)
    let all=0,left=0
    for(let j=0;j<turns;j++){
      const a=(j+.5)/turns*2*PI,x=Math.cos(a),z=Math.sin(a),ways=(1+spread*(2*x*x-1))*(1+Math.tanh(4*x))
      all+=ways;left+=ways*(AROUND.reduce((s,o)=>s+o[2]*Math.cos(k*(o[0]*across*z+o[1]*along*x)),0)/whole)**2
    }
    sum+=k**3*sea.height(k)*step*left/all
  }
  return sum
}

// Share of the sea that is white at a wind: Monahan and O'Muircheartaigh, J.
// Phys. Oceanogr. 10 (1980).
export const whiteShare=speed=>Math.min(3.84e-6*speed**3.41,.3)
// How far from its mean a number of a normal distribution lies that only a
// share p of them exceeds, in standard deviations.
export const rarity=p=>{const t=Math.sqrt(-2*Math.log(Math.min(Math.max(p,1e-9),.5)));return t-(2.30753+.27061*t)/(1+.99229*t+.04481*t*t)}
// What of its own weight the water in a crest may lack before it breaks.
// short, fine, long: mean square slopes of the waves of the first and the
// second tile and of those longer than both. Places remember their crests for
// a while (FADES): on average KEPT of the usual packing of the short ones and
// as much as is usual of the long ones, and by about .6 of either that varies.
// Counted from pictures of seas of 5, 9.5 and 17 m/s from above: foam floats on
// a bit more than the share that Monahan's photographs show as white, and
// covers a bit less than that. (It comes out at .33, .34 and .29: that more of a
// sea is white the harder it blows follows from its waves nearly alone.)
// No wave stands steeper than about .3 of its weight, however little of a lake
// is white; and where they never come near that (9) nobody needs to look for
// crests. of: how large these numbers are against those of all the waves there
// are, where some have less of a hand in it (`packed`, sea.js `packs`).
// least: the least packing at which one breaks. grown: how much of a sea is white against a
// grown one in the same wind.
export function breaksAt(speed,short,fine,long,of=1,{least=.27,grown=1}={}){
  const mean=KEPT[0]*Math.sqrt(short)+Math.sqrt(long),spread=Math.sqrt(.32*short+.115*fine+.37*long)
  return speed>1&&mean+6*spread>(least+.03)*of?Math.max(least*of,mean+spread*(1.21*rarity(grown*whiteShare(speed))-1.23)):9
}
// On a lake the waves are short and steep: they break sooner, for the few tenths of a metre
// that such a crest is wide are not all of what stands there, and less of it is white than of a sea
// (as the speed of the longest waves goes: Zhao and Toba, J. Oceanogr. 57, 2001). The scale of
// Beaufort has crested wavelets on inland waters from 8 m/s on.
export const inlandBreaks=sea=>({least:.2,grown:Math.max(1,sea.age)**-1.09})
// Its last number, `of`, from two mean squares: of what crests count together, and of all
// these waves. (A pond in a breeze has next to nothing of either, and then
// nothing is left out: without the small numbers here it broke everywhere.)
export const handIn=(counted,all)=>Math.sqrt((counted+1e-6)/(all+1e-6))

function random(seed){
  let s=(seed>>>0)||1
  return()=>{s=s+0x6d2b79f5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/2**32}
}

const ramp=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
// How much more of the waves of each tile there is on the open sea than that spectrum has, and
// of what is too short for them. In a gale it has too few of those of half a metre to some
// metres: beside photographs of force 8 and 9 the sea looks ironed, all silk between its
// crests, and as a whole it is not as steep as Cox and Munk measured (.09 against .12 at 22
// m/s; with these .11); and it has too many ripples.
export const rougher=speed=>{const s=ramp(7,16,speed);return [1+.3*s,1+s,1-.25*s,1-.25*s]}
// How far crests of each tile lean together there, and how far on with the wind (WIND_FIELDS).
// (That fronts are steeper than backs, and more so in more wind, is what makes the glitter
// that they saw lopsided.)
export const leaning=speed=>{const s=ramp(4,16,speed);return {chop:[1+.8*s,1+.8*s,1],bow:[2.7*s,2.7*s,s]}}
export const WAVE_TILES=Object.freeze([93.1,22.7,3.73])   // metres
const CUTS=[2.6,.42,.062]                                   // shortest wave of each, metres
const AGAIN=7.13                                            // the last one is used once more, this much smaller
const N=256,LEVELS=8,GUSTY=.42
// Which way a wind blows, for the patches it makes on the water (`water_gust`): in
// twenty-fourths of a turn from the x axis towards z.
export const gustWay=([x,z])=>(Math.atan2(z,x)/2/Math.PI*WAYS+WAYS)%WAYS
export const windKernels=device=>once(device,'wind waves',async()=>{
  const code=blockText('Wind',WIND_FIELDS)+windWgsl
  const module=await shaderModule(device,'wind waves',code),make=async(entry,names)=>[entry,await kernel(device,{module,code,entry,names:names.split(' '),label:'wind waves '+entry})]
  return Object.fromEntries(await Promise.all([make('grow','W dice start'),make('rows','W start lines'),make('columns','W lines fieldsA fieldsB'),
    make('crests','W smp heights leans before waves'),make('reduce','W mipIn mipOut')]))
})
// wind: [x, z] m/s, the way it blows. split: metres; longer waves are left
// to sea.js. long: how tightly those pack (sea.js `packs`), steep: their mean
// square slope. chop: how far crests lean together, 1 as in nature.
// winds: [{speed, long, steep}, ...] from none up: where it does not blow alike everywhere
// `levels` says what each of these would make of the same tiles, for places where it blows
// so (sea-winds.js, `lively` in sea-wgsl.js).
// sea: {tile}, for a sea: its middling waves (sea-tile.js), if it has any. They are the
// fourth layer of the picture, and the fifth says where the water over a place belongs. What
// crests leave behind them is then the business of whitecaps.js, and the short waves ride on
// the long ones (`ww_ride`). `carried` then has the
// picture of which water is where that the long waves of the sea carry to and fro (swell.js
// writes it: `rides` in sea-wgsl.js), and where its square lies.
// What of a lake's waves gets up its shore. sea: as windSea gives it, height: that of the highest third.
// high: how far up and down from the still level, metres; turn: how fast they come, radians a second. (Hunt's
// formula of 1959 for run-up, on a slope of one in seven and for waves as steep as wind makes them: .7 of their
// height from the lowest to the highest. Less than a second apart they run into each other.)
export const lapping=(sea,height)=>({high:Math.min(.09,.3*height),turn:2*PI/Math.max(1.2,2*PI*(sea?.cp??0)/G)})

// inland: metres of water that it blew over on the lakes of a world that has a sea, whose waves
// the tiles hold: `inland` in the uniforms says how much of them those lakes have.
export async function windWaves(renderer,{wind=[1.5,.8],fetch=60,inland=null,split=12,long=0,steep=long,chop=1,seed=1,tiles=WAVE_TILES,winds=null,sea:open=null}={}){
  const device=renderer.backend.device,count=tiles.length,middle=open?.tile??null,all=count+(middle?1:0),layers=count+(middle?2:0),K=await windKernels(device)
  const W=uniformBlock(device,'Wind',WIND_FIELDS,'wind waves')
  const buffer=(label,bytes,use=0)=>device.createBuffer({label:'wind waves '+label,size:bytes,usage:GPUBufferUsage.STORAGE|use})
  const dice=buffer('dice',count*N*N*8,GPUBufferUsage.COPY_DST),start=buffer('start',all*N*N*16,GPUBufferUsage.COPY_DST),lines=buffer('lines',all*N*N*32)
  {
    const r=random(seed*7919+17),d=new Float32Array(count*N*N*2)
    for(let i=0;i<d.length;i+=2){const a=Math.sqrt(-2*Math.log(1-r())),b=2*PI*r();d[i]=a*Math.cos(b);d[i+1]=a*Math.sin(b)}
    device.queue.writeBuffer(dice,0,d)
    if(middle)device.queue.writeBuffer(start,count*N*N*16,middle.start())
  }
  const layered=(label,layers=all,format='rgba16float')=>{
    const t=device.createTexture({label:'wind waves '+label,size:[N,N,layers],format,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.COPY_SRC|GPUTextureUsage.COPY_DST})
    return {texture:t,view:t.createView({dimension:'2d-array'})}
  }
  const a=layered('heights'),b=layered('leans'),before=layered('foam before',open?1:count)
  // height, slope x, slope z, foam of breaking crests: what everybody reads.
  const map=sharedTexture(renderer,{name:'wind waves',width:N,layers,mips:LEVELS,nearest:true})
  const rides=open?sharedTexture(renderer,{name:'water that waves carry',width:RIDES.cells}):null
  const views=Array.from({length:LEVELS},(_,m)=>map.texture.createView({dimension:'2d-array',baseMipLevel:m,mipLevelCount:1}))
  const smp=once(device,'water sampler',()=>device.createSampler({label:'water',addressModeU:'repeat',addressModeV:'repeat',magFilter:'linear',minFilter:'linear'}))
  const groups=bindings()
  // For materials: tile sizes; the slope each tile holds in the open, and the
  // speed of the wind; the level of detail at which a tile begins and ends to
  // blur into roughness.
  // gust: which way the wind blows, how strong its patches are, and how far they
  // have come.
  // caps: how tightly packed waves break; what of that a place forgets in a
  // second; how much what the long waves add varies, where nothing is known of
  // them, and how much it is on average.
  // rows: the way of the wind, how much foam it draws out into rows.
  const uniforms={tiles:uniform(new T.Vector4(...tiles,tiles[count-1]/AGAIN)),rough:uniform(new T.Vector4()),blur:uniform(new T.Matrix4()),fine:uniform(0),gust:uniform(new T.Vector4(0,GUSTY,0,0)),creep:uniform(new T.Vector2()),inland:uniform(new T.Vector4(1,1,0,0)),lap:uniform(new T.Vector4()),caps:uniform(new T.Vector4(9,FADES,0,0)),rows:uniform(new T.Vector4(1,0,0,0))}
  let s={wind,fetch,inland,split,long,steep,chop},grown=false,sea=null,height=0,last=null,levels=null,laps={high:0,turn:1},blown=[0,0]
  // Mean square slopes of the waves of each tile (of the last one once more, smaller), and
  // of those too short for all of them.
  const finest=2*PI/CUTS[count-1]*AGAIN,cuts=[2*PI/split,...CUTS.slice(0,count).map(l=>2*PI/l),finest,2*PI/.003]
  const raised=speed=>{const sea=speed<.3?null:windSea(speed,s.fetch);return cuts.slice(1).map((k,c)=>sea?slopes(sea,cuts[c],k):0)}
  let each=null,over=null,rise=1
  const bands=new Float32Array(32).fill(1)
  function plan(){
    const speed=Math.hypot(...s.wind),dir=speed>1e-3?[s.wind[0]/speed,s.wind[1]/speed]:[1,0]
    // The shape of a light breeze is kept when there is less: a current that
    // stirs the water uses it too. `lively` is what the wind makes of it.
    // (And that of so much water that its waves are three metres long, where there is less:
    // something of all lengths has to be in the tiles.)
    const shape=windSea(Math.max(speed,2.2),Math.max(s.fetch,Math.min(5000,9000/Math.max(speed,2.2))))
    sea=windSea(speed,s.fetch)
    const low=[2*PI/s.split,2*PI/CUTS[0],2*PI/CUTS[1]].slice(0,count),high=CUTS.slice(0,count).map(l=>2*PI/l)
    const held=low.map((k,c)=>slopes(shape,k,high[c])),now=low.map((k,c)=>speed<.3?0:slopes(sea,k,high[c]))
    const more=open?rougher(speed):[1,1,1,1],lively=held.map((h,c)=>more[c]*Math.sqrt(now[c]/Math.max(h,1e-12)))
    uniforms.rough.value.set(...held.map(h=>Math.sqrt(h)),speed)
    const finest=high[count-1]*AGAIN,small=speed<.3?0:slopes(sea,high[count-1],finest)
    uniforms.fine.value=speed<.3?0:more[3]**2*slopes(sea,finest,2*PI/.003)
    height=speed<.3?0:more[0]*significantHeight(sea,low[0],high[count-1])
    // What of the first tile's packing is left where crests count together,
    // and how much of a hand the second still has in it.
    // (Where whitecaps.js knows how long a crest has been breaking, each place speaks for
    // itself. And on a lake crests are as short as in the wind that raises such waves at sea.)
    const like=open?speed:Math.min(speed,.84*sea.cp),round=open?[0,0]:roundness(like),tight=open?1:Math.sqrt(packed(shape,low[0],high[0],round)/Math.max(held[0],1e-12)),finer=1-.7*ramp(6,17,like)
    const e=uniforms.blur.value.elements
    for(let c=0;c<count;c++){
      const cell=tiles[c]/N
      e[c*4]=lively[c]
      e[c*4+1]=Math.log2(2*PI/high[c]/cell)-1.9     // its shortest waves begin to go
      e[c*4+2]=Math.log2(2*PI/low[c]/cell)-.9       // its longest are gone
      e[c*4+3]=[packing(shape,low[0],high[0])*tight,tight,finer][c]??0
    }
    e[12]=more[3]*Math.sqrt(small/Math.max(held[count-1],1e-12));e[13]=e[9];e[14]=e[10]
    uniforms.rows.value.set(...dir,ROWS.lie*ramp(ROWS.from,ROWS.to,speed),0)
    uniforms.caps.value.set(breaksAt(speed,now[0]*tight*tight,(now[1]??0)*finer*finer,s.long,handIn(now[0]*tight*tight+s.long,now[0]+s.steep),open?{}:inlandBreaks(sea)),FADES,.37*s.long,Math.sqrt(s.long))
    // A lake in a world with a sea: how much of the waves of the first two tiles there is on it.
    {
      const lake=open&&s.inland&&speed>=.3?windSea(speed,Math.min(s.inland,s.fetch)):null
      const tall=open?lake?significantHeight(lake,low[0],high[count-1]):0:height,shoal=1.5*tall
      uniforms.inland.value.set(...[0,1].map(c=>lake?Math.min(1.5,Math.sqrt(slopes(lake,low[c],high[c])/Math.max(now[c],1e-12))/more[c]):1),shoal,0)
      e[15]=open?1:-shoal
      laps=lapping(open?lake:sea,tall)
    }
    if(winds){
      // (What a wind raises does not change, only the tiles that have to show it.)
      if(over!==s.fetch){each=winds.map(w=>raised(w.speed));over=s.fetch}
      const lively=new Float32Array(4*winds.length)
      const more=winds.map(w=>open?rougher(w.speed):[1,1,1,1])
      for(const [j,of] of each.entries()){for(let c=0;c<count;c++)lively[4*j+c]=more[j][c]*Math.sqrt(of[c]/Math.max(held[c],1e-12));lively[4*j+3]=more[j][3]*Math.sqrt(of[count]/Math.max(held[count-1],1e-12))}
      levels={lively,fine:each.map((of,j)=>more[j][3]**2*of[count+1]),limits:each.map((of,j)=>{
        const {speed,long,steep}=winds[j],own=of[0]*tight*tight
        // (Where they never break: more than there ever is.)
        return Math.min(1,breaksAt(speed,own,of[1]*finer*finer,long,handIn(own+long,of[0]+steep)))
      })}
    }
    // (Where it is calm at the eye and blows farther off those out there are taken from
    // the same picture: it is not made of less than some wind.)
    if(middle){const g=middle.gains(Math.max(speed,.3*middle.most));rise=middle.rise(g);for(const [b,v] of g.entries())bands[4*b]=v}
    W.set({dir,kp:shape.kp,cp:shape.cp,ap:shape.ap,am:shape.am,peak:shape.peak,wide:shape.wide,age:Math.min(shape.age,YOUNG),drag:shape.drag,
      ...(({chop,bow})=>({chop:[...chop.map(v=>v*s.chop),1,1,1].slice(0,count).concat([1,1,1,1]).slice(0,4),bow:[...bow.slice(0,count),0,0,0,0].slice(0,4)}))(leaning(speed)),tile:[...tiles,...(middle?[middle.size]:[]),1,1,1].slice(0,4),low:[...low,0,0,0].slice(0,4),high:[...high,0,0,0].slice(0,4),fades:FADES,round,keeps:open?0:1,bands})
    grown=false
  }
  plan()
  // only: nothing but the middling waves.
  function run(encoder,time,seconds,only=false){
    // Every wave comes round after ten minutes, all of them together.
    const first=only?count:0
    W.set({time:((time%600)+600)%600,seconds,first}).flush()
    if(!open)encoder.copyTextureToTexture({texture:map.texture,mipLevel:0},{texture:before.texture},[N,N,count])
    const pass=encoder.beginComputePass({label:'wind waves'}),go=(k,r,x,y=1,z=1)=>k.run(pass,groups.get(k,r),x,y,z)
    if(!grown&&!only){go(K.grow,{W:W.buffer,dice,start},N/8,N/8,count);grown=true}
    go(K.rows,{W:W.buffer,start,lines},N,all-first)
    go(K.columns,{W:W.buffer,lines,fieldsA:a.view,fieldsB:b.view},N,all-first)
    go(K.crests,{W:W.buffer,smp,heights:a.view,leans:b.view,before:before.view,waves:views[0]},N/8,N/8,all-first)
    for(let m=1;m<LEVELS;m++)go(K.reduce,{W:W.buffer,mipIn:views[m-1],mipOut:views[m]},Math.max(1,(N>>m)/8),Math.max(1,(N>>m)/8),layers-first)
    pass.end()
  }
  return {
    node:texture(map.map,vec2(0)),map,uniforms,count,view:map.texture.createView({dimension:'2d-array'}),
    bytes:map.bytes+(rides?.bytes??0)+N*N*(count*8+all*(16+32+2*8)+(open?1:count)*8),
    // How tightly the middling waves pack the water where it belongs (picture 'leans').
    leans:b.view,smp,middle,
    carried:rides&&{node:texture(rides.map,vec2(0)),texture:rides.texture,bytes:rides.bytes,grid:uniform(new T.Vector4())},
    // How high their picture stands now, against the strongest wind.
    get rise(){return rise},
    // They alone, as they stand at a time: for the water that runs ahead (water.js).
    middling({encoder,time}){if(middle)run(encoder,time,0,true)},
    // height: of these waves together, crest to trough (the highest third).
    get settings(){return {...s}},get sea(){return sea},get height(){return height},
    // For each of `winds`: lively, four numbers: how high it makes the waves of each tile,
    // against what is in it (the first row of `blur`); fine: what is too short for all of
    // them, mean square; limits: how tightly packed waves break.
    get levels(){return levels},
    set(values){s={...s,...values};plan()},
    // gone: metres the wind has blown so far, for who knows that. Else it is added up from
    // frame to frame: when the wind changes its patches go on from where they are.
    // wind: that of the moment, when it turns more often than new waves are made.
    update({encoder,time,seconds=0,gone=null,wind=s.wind}){
      const speed=Math.hypot(...s.wind),small=uniforms.tiles.value.w,on=last!==null&&Math.abs(time-last)<=1.5
      const [x,z]=blown=gone??s.wind.map((v,i)=>on?blown[i]+v*(time-last):v*time)
      uniforms.gust.value.set(gustWay(wind),GUSTY,x*.8,z*.8)
      if(gone)uniforms.creep.value.set(x*.1%small,z*.1%small)
      else if(speed>.3)uniforms.creep.value.set(s.wind[0]/speed*.2*time%small,s.wind[1]/speed*.2*time%small)
      // (Nobody was looking for a while, or it is the first frame: which
      // crests went through here in the last seconds?)
      if(!open&&uniforms.caps.value.x<4&&(last===null||Math.abs(time-last)>1.5))for(let t=8;t>.2;t-=.4){
        const e=device.createCommandEncoder({label:'wind waves before'})
        run(e,time-t,.4);device.queue.submit([e.finish()])
      }
      last=time
      const l=uniforms.lap.value,went=Math.min(Math.max(seconds,0),1.5)
      l.set(laps.high,(l.y+laps.turn*went)%(128*PI),(l.z+1.43*laps.turn*went)%(2*PI),(l.w+.1*went)%64)
      run(encoder,time,went)
    },
    dispose(){for(const t of [a,b,before])t.texture.destroy();for(const v of [dice,start,lines])v.destroy();map.dispose();rides?.dispose();W.destroy();groups.clear()}
  }
}
