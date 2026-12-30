// The scene drawn so far, copied once a render the moment the first water
// of that render is about to be drawn: colour and depth, kept per render
// target so that a mirror view and the main view do not share one. (Three's
// own viewport nodes copy once a frame, in whichever render comes first.)
// The colour has smaller levels: a ripple mirrors a wide piece of the wood
// into one pixel, and picking one leaf of it gives specks.
import * as T from "../../three/build/three.webgpu.js"
import {texture,Fn,If} from "../../three/build/three.tsl.js"
import {veiledSky} from '../render/veil.js'

const copies=new WeakMap(),size=new T.Vector2()
const pictureOf=()=>{
  const t=new T.FramebufferTexture(1,1)
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=16
  return t
}
// (What stands in until the first copy is filtered like one: three.js writes
// other code for a texture without filters, and every material that reads
// this would be compiled once before the first frame and again in it.)
export const colourCopy=texture(pictureOf()),depthCopy=texture(new T.DepthTexture(1,1))
// What stands behind water at a place of the picture. Clouds in space are laid
// over a picture at its end, so the copy has a bare sky without them: a lip of
// clear water before a grey sky had a blue rim. Open sky takes the clouds that
// the last picture had there.
export const seenThrough=(uv,level)=>Fn(()=>{
  const seen=colourCopy.sample(uv).level(level).rgb.toVar(),z=depthCopy.sample(uv).level(0).r.toVar()
  If(z.equal(1).or(z.equal(0)),()=>{seen.assign(veiledSky(seen,uv))})
  return seen
})()
// What lies on the ground, pebbles or the pits of a rock, no depth tells of;
// the colour does, where gaps are dark and tops are light. This is how many
// metres a top stands above a gap e times as dark, for pebbles of a hand's
// breadth. (picture-wgsl.js lets the water's edge run around such tops,
// wet-ground.js lets its film follow them.)
export const TOPS=.011

// The pass three is drawing, stopped for a moment: `work(encoder, half)`
// records copies and passes of its own between its two halves. half: the
// attachments of that pass, as its description names them, and the size of
// the picture. (three.js stops its pass the same way for every single copy
// of the picture; here all that the water needs of it goes into one stop. On
// graphics cards that draw in tiles each stop writes the picture out and
// reads it in again.) False where three is not drawing.
export function between(renderer,work){
  const backend=renderer.backend,context=renderer._currentRenderContext,data=context&&backend.get(context)
  if(!data?.currentPass||!data.encoder)return false
  const half=data.descriptor
  data.currentPass.end()
  work(data.encoder,half,context)
  for(const a of half.colorAttachments)if(a)a.loadOp='load'
  if(context.depth)half.depthStencilAttachment.depthLoadOp='load'
  if(context.stencil)half.depthStencilAttachment.stencilLoadOp='load'
  data.currentPass=data.encoder.beginRenderPass(half)
  backend._resetRenderContextData(data)
  if(context.viewport)backend.updateViewport(context)
  if(context.scissor)backend.updateScissor(context)
  return true
}

const whole={x:0,y:0,z:1,w:1}
function copy(renderer,encoder,context,to){
  const backend=renderer.backend
  renderer._textures.updateTexture(to,{renderTarget:context.renderTarget})
  const from=to.isDepthTexture
    ?context.renderTarget?backend.get(context.depthTexture).texture:backend.textureUtils.getDepthBuffer(context.depth,context.stencil)
    :context.renderTarget?backend.get(context.textures[0]).texture:backend.context.getCurrentTexture()
  whole.z=to.image.width;whole.w=to.image.height
  backend._copyFramebufferToTexture(encoder,to,from,backend.get(to).texture,whole,0,to.generateMipmaps)
}

// Returns the copy: {colour, depth, width, height}. more(encoder, half, context,
// copy): what else to do in the same stop. wanted: false where nobody seems to
// need the copy itself; what it holds is then old, or nothing.
export function sceneSoFar(renderer,{more=null,wanted=true}={}){
  const target=renderer.getRenderTarget(),key=target??renderer
  let c=copies.get(key)
  if(!c){
    c={colour:pictureOf(),depth:new T.DepthTexture(1,1),call:-1,width:0,height:0}
    copies.set(key,c)
  }
  const fresh=wanted&&c.call!==renderer.info.render.calls
  if(fresh||more){
    if(fresh)c.call=renderer.info.render.calls
    if(target)size.set(target.width,target.height);else renderer.getDrawingBufferSize(size)
    c.width=size.x;c.height=size.y
    for(const t of [c.colour,c.depth])if(t.image.width!==size.x||t.image.height!==size.y){
      t.image.width=size.x;t.image.height=size.y;t.needsUpdate=true
    }
  }
  const stopped=(fresh||more)&&between(renderer,(encoder,half,context)=>{
    for(const t of [c.colour,c.depth])if(fresh)copy(renderer,encoder,context,t);else renderer._textures.updateTexture(t,{renderTarget:context.renderTarget})
    more?.(encoder,half,context,c)
  })
  // (Not in the middle of a pass of WebGPU's: three.js knows what to do.)
  if(fresh&&!stopped)for(const t of [c.colour,c.depth])renderer.copyFramebufferToTexture(t)
  colourCopy.value=c.colour;depthCopy.value=c.depth
  return c
}
