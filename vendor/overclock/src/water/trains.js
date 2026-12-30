// The standing waves of a fast current in the live window (train-wgsl.js
// explains them). flow-window.js runs them before it makes the surface, and
// lays them on the level it draws; the solver itself does not know them.
import {FLOW_FIELDS} from './flow-wgsl.js'
import {TRAIN_FIELDS,trainWgsl} from './train-wgsl.js'
import {rippleBand,bandNumbers,crestSpeed} from './ripples.js'
import {uniformBlock,blockText,shaderModule,kernel,gpuTexture,pingPong,bindings,once} from './gpu-kit.js'

export const TRAIN_DEFAULTS=Object.freeze({
  wavelengths:[2,3.4,5.8,9.9], // metres, one a band
  linger:[3.5,4.5,6,8],        // seconds a wave of each band lives
  gain:.75                     // measured against the exact flow over a low bump
})
export const trainKernel=device=>once(device,'water trains',async()=>{
  const code=blockText('Flow',FLOW_FIELDS)+blockText('Trains',TRAIN_FIELDS)+trainWgsl
  return kernel(device,{module:await shaderModule(device,'water trains',code),code,entry:'train',label:'water trains',
    names:'P R smp rise0 pace0 rise1 pace1 surf raftIn foamIn base trainOut'.split(' ')})
})
// Where nothing makes any: what the passes read instead.
export const noTrains=device=>once(device,'water no trains',()=>gpuTexture(device,{label:'water no trains',size:1,format:'rgba16float'}))
// cells, cell: of the live window, both ways, and metres. g: metres a second squared.
export async function currentTrains(device,{cells,cell=.125,g=9.81,...options}){
  const s={...TRAIN_DEFAULTS,...options},size=cells.map(k=>k/2),K=await trainKernel(device),groups=bindings()
  const R=uniformBlock(device,'Trains',TRAIN_FIELDS,'water trains')
  const rise=pingPong(device,{label:'water train height',size,format:'rgba16float'}),pace=pingPong(device,{label:'water train speed',size,format:'rgba16float'})
  const out=gpuTexture(device,{label:'water trains',size,format:'rgba16float'})
  return {
    settings:s,bytes:rise.bytes+pace.bytes+out.bytes,texture:out.texture,
    // Height and speed of each band (tests, tools).
    get rise(){return rise.read},get pace(){return pace.read},
    // surf: the surface drawn last, with its levels.
    run(pass,{P,smp,surf,raftIn,foamIn,base,time}){
      R.set({...bandNumbers(s.wavelengths.map((l,b)=>rippleBand(l,s.linger[b],{cell:2*cell,g,calm:.05}))),pace:s.wavelengths.map(l=>2*Math.PI*crestSpeed(l,g)/l),gain:s.gain,time:time%600}).flush()
      K.run(pass,groups.get(K,{P,R:R.buffer,smp,rise0:rise.read,pace0:pace.read,rise1:rise.write,pace1:pace.write,surf,raftIn,foamIn,base,trainOut:out.texture}),Math.ceil(size[0]/8),Math.ceil(size[1]/8))
      rise.swap();pace.swap()
    },
    dispose(){rise.destroy();pace.destroy();out.destroy();R.destroy();groups.clear()}
  }
}
