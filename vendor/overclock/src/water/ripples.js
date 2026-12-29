// The window of small waves around the eye (ripple-wgsl.js explains them).
// It reads the live window's level, depth, current and turbulence, adds the
// wind's waves to what it solves itself, and leaves height and slope of all
// of it in one texture for materials, `finer` times finer than its own cells.
import * as T from "../../three/build/three.webgpu.js"
import {uniform,texture,vec2} from "../../three/build/three.tsl.js"
import {EVENT_FIELDS,turnOf} from './flow-wgsl.js'
import {RIPPLE_FIELDS,rippleWgsl} from './ripple-wgsl.js'
import {uniformBlock,blockText,shaderModule,kernel,pingPong,sharedTexture,bindings,once} from './gpu-kit.js'

export const RIPPLE_DEFAULTS=Object.freeze({
  wavelengths:[.15,.3,.6,1.2], // metres, one a band
  linger:[1.1,1.7,2.4,3.2],    // seconds a wave of each band lives
  stones:.022,                 // height of the gravel the grid does not hold, metres
  eddies:8,                    // how hard those of the current push from below
  liveliness:1,g:9.81,
  wind:[1.1,.6]                // m/s over the water, x and z
})
const mod=(a,n)=>((a%n)+n)%n,EVERYWHERE=new Float32Array(24)
// Speed of crests in deep water, with surface tension.
export const crestSpeed=(lambda,g=9.81)=>{const k=2*Math.PI/lambda;return Math.sqrt(g/k+7.3e-5*k)}
// What the shader needs of a band. What pulls a wave back is two Laplacians:
// a wide one, whose spacing (about .4 of the band's wavelength) makes crests
// run at twice the speed of their energy, as in deep water; and one of a
// cell's width (`close`), which does `share` of it. The wide one alone does
// not feel waves as long as its own spacing. They would lie on the water like
// scratches, and a current over a rough bed would draw them deeper and deeper,
// all along the stream. What is much shorter than the band dies out sooner
// (`calm`: how fast what differs from its neighbours goes, a second).
export function rippleBand(lambda,linger,{cell=.04,g=9.81,share=.15,calm=.1}={}){
  const k=2*Math.PI/lambda,y=k*cell,pull=(k*crestSpeed(lambda,g))**2,rise=x=>x/Math.tan(x/2),want=(1-share*rise(y))/(1-share)
  let a=.5,b=6
  for(let i=0;i<50;i++){const x=(a+b)/2;if(rise(x)>want)a=x;else b=x}
  return {k,spacing:a/k,wide:(1-share)*pull/(12*(1-Math.cos(a))),close:share*pull/(2*(1-Math.cos(y))),damping:1/linger,calm:2*calm/(1-Math.cos(y))}
}
export const bandNumbers=list=>({bands:list.flatMap(b=>[b.k,b.wide,b.spacing,b.damping]),close:list.map(b=>b.close),calm:list.map(b=>b.calm)})

export const rippleKernels=device=>once(device,'water ripples',async()=>{
  const code=blockText('Ripples',RIPPLE_FIELDS)+blockText('Events',EVENT_FIELDS)+rippleWgsl
  const module=await shaderModule(device,'water ripples',code),make=async(entry,names)=>[entry,await kernel(device,{module,code,entry,names:names.split(' '),label:'water ripples '+entry})]
  return Object.fromEntries(await Promise.all([make('step','R smp rise0 pace0 rise1 pace1 surf flow foam V'),make('shape','R smp rise0 surf flow foam drift waves labels shapeOut'),make('reduce','mipIn mipOut')]))
})
export async function rippleWindow(renderer,{fields,cells=512,cell=.04,finer=2,snap=8,levels=7,...options}){
  const device=renderer.backend.device,s={...RIPPLE_DEFAULTS,...options},n=cells,K=await rippleKernels(device)
  const R=uniformBlock(device,'Ripples',RIPPLE_FIELDS,'water ripples')
  const rise=pingPong(device,{label:'ripple height',size:n,format:'rgba16float'}),pace=pingPong(device,{label:'ripple speed',size:n,format:'rgba16float'})
  const map=sharedTexture(renderer,{name:'water ripples',width:n*finer,mips:levels,anisotropy:8}),views=Array.from({length:levels},(_,m)=>map.view(0,m))
  const smp=once(device,'water sampler',()=>device.createSampler({label:'water',addressModeU:'repeat',addressModeV:'repeat',magFilter:'linear',minFilter:'linear'}))
  const live=fields.layer(0),groups=bindings()
  // Where the eye is, the span of the square, and how far from the eye it
  // surely reaches (0: not in use). The square moves in steps; what fades out
  // towards its rim goes by the eye, or it would jump with every step.
  const grid=uniform(new T.Vector4()),corner=uniform(new T.Vector2()),reach=(n-snap)*cell/2
  let origin=[0,0],before=[0,0],fresh=true,active=false,frames=0
  const none=once(device,'water stays where it is',()=>device.createTexture({label:'water stays where it is',size:[1,1],format:'rgba16float',usage:GPUTextureUsage.TEXTURE_BINDING}))
  return {
    settings:s,size:n*finer,grid,corner,node:texture(map.map,vec2(0)),map,bytes:map.bytes+rise.bytes+pace.bytes,
    get active(){return active},
    set(values){for(const [k,v] of Object.entries(values)){if(!(k in RIPPLE_DEFAULTS))throw RangeError('Ripples have no '+k);s[k]=v}},
    // events: the uniform buffer of the live window with its counts.
    // waves: wind-waves.js, shelter: how much of the wind gets here. labels: which water is
    // over each place where the waves of a sea carry it to and fro, {texture, span}
    // (swell.js), or null. view: {planes} of who looks at it (tiles.js), or null: all of it is seen.
    update({eye,seconds,time,events,encoder,waves,shelter=1,labels=null,view=null,on=true}){
      if(!on){if(active){grid.value.set(0,0,0,0);active=false;fresh=true}return}
      const at=k=>Math.round((eye[k]/cell-n/2)/snap)*snap,o=[at(0),at(1)]
      before=origin;origin=o
      const e=fields.grids.value.elements,w=waves.uniforms
      R.set({origin,before,offset:[mod(origin[0],n),mod(origin[1],n)],n,reset:fresh?1:0,dx:cell,dt:Math.min(Math.max(seconds,0),1/24),time:mod(time,600),turn:turnOf(++frames),
        g:s.g,stones:s.stones,eddies:s.eddies,liveliness:s.liveliness,reach,live:[e[0],e[1],e[2],e[3]],bodies:events.bodies,impulses:events.impulses,windX:s.wind[0],windZ:s.wind[1],seaLevel:fields.tide.value.x,seaHigh:fields.tide.value.y,inland:w.inland.value,
        ...bandNumbers(s.wavelengths.map((l,b)=>rippleBand(l,s.linger[b],{cell,g:s.g}))),
        tiles:w.tiles.value.toArray(),rough:w.rough.value.toArray(),gust:w.gust.value.toArray(),blur:w.blur.value.elements,finer,weight:fields.clock.value.x,shelter,eye,spans:labels?.span??1,
        planes:view?.planes??EVERYWHERE,datum:fields.datum.value,all:view?0:1}).flush()
      const pass=encoder.beginComputePass({label:'water ripples'})
      const run=(k,resources,x=n/8)=>k.run(pass,groups.get(k,resources),x,x)
      run(K.step,{R:R.buffer,smp,rise0:rise.read,pace0:pace.read,rise1:rise.write,pace1:pace.write,surf:live.surface[0],flow:live.flow,foam:live.foam,V:events.buffer})
      rise.swap();pace.swap()
      run(K.shape,{R:R.buffer,smp,rise0:rise.read,surf:live.surface[0],flow:live.flow,foam:live.foam,drift:live.drift,waves:waves.view,labels:labels?.texture??none,shapeOut:views[0]},n*finer/8)
      for(let m=1;m<levels;m++)run(K.reduce,{mipIn:views[m-1],mipOut:views[m]},Math.max(1,Math.ceil((n*finer>>m)/8)))
      pass.end()
      fresh=false;active=true
      grid.value.set(eye[0],eye[1],n*cell,reach);corner.value.set(origin[0]*cell,origin[1]*cell)
    },
    reset(){fresh=true},
    dispose(){map.dispose();rise.destroy();pace.destroy();R.destroy();groups.clear()}
  }
}
