import * as T from "../../three/build/three.webgpu.js"
import {fragmentLayout} from './three-adapter.js'
import {perRender} from './per-render.js'
import { Fn, If, vec2, vec3, vec4, float, uniform, texture, mix, uv, smoothstep, mrt, output, positionView, positionLocal, positionPrevious, modelViewMatrix, nodeObject, wgslFn } from "../../three/build/three.tsl.js"

// Match the lifetime of Three's previous matrix, which is keyed
// by object even across a change of output layout.
const origins=new WeakMap(),rebase=new T.Matrix4()

// What the eye saw a frame ago from where a draw stands today, put together
// before it is rounded. A draw near the eye keeps that as its own model
// matrix. Draws that share their place and say it once a picture have a
// uniform for it (`stands` in virtual/nodes.js). null: Three's two matrices do.
export const earlierView=(node,{plantOrigin,userData:{virtual}})=>virtual?.stand?virtual.stand.was??node.previousCameraViewMatrix:
  plantOrigin?node.previousModelWorldMatrix:null

// Three r187 skins both poses with today's bindMatrixInverse. With the
// default attached binding this is inverse(current world). The previous
// bones already contain the previous world transform. Undo the current
// inverse once, or a walk counts both the bones' and the mesh's travel.
// A detached skeleton has a fixed bind inverse and needs ordinary motion.
//
// A pixel gets two points before the eye, where its surface is and where it
// was, and only finds out where the lens shows them. The first is there for
// the light anyway. The second is worked out at the corners as the first is,
// in the same steps: what stands still under an eye that does has not moved by
// a single bit. A surface that is rebuilt at the pixel (overrideNodes) and is
// where it was within its object needs one matrix for the second. At the pixel
// itself, from the place within the object, all of that took ten times the work.
//
// All draws that stand beside the eye (`stands`, virtual/nodes.js) share one matrix
// for the last view, so they are told of it once a picture and not one by one, and
// nothing has to be remembered of each.
const together=o=>o.userData.virtual?.stand??null
class SurfaceVelocity extends T.VelocityNode {
  static get type(){return 'SurfaceVelocity'}
  constructor(){
    super()
    this.lens=perRender(new T.Vector4());this.shift=perRender(new T.Vector4())
    this.oldLens=perRender(new T.Vector4());this.oldShift=perRender(new T.Vector4())
    this.back=uniform(new T.Matrix4())
    this.rebuilt=new WeakSet()
    this.eye=this.turn=null
  }
  getUpdateType(frame){return together(frame.object)?.was?'render':super.getUpdateType(frame)}
  getUpdateAfterType(frame){return together(frame.object)?'none':super.getUpdateAfterType(frame)}
  setup(builder){
    const {object:o,material,context:{overrideNodes:there}}=builder
    // Keep model and view together for objects with a distant origin.
    const oldView=earlierView(this,o)??this.previousCameraViewMatrix.mul(this.previousModelWorldMatrix)
    let now=positionView,before=null
    if(there?.get(positionView)){
      const [here,then]=[positionLocal,positionPrevious].map(p=>there.get(p)?.(builder))
      if(here&&here===then&&!o.plantOrigin){this.rebuilt.add(material);before=this.back.mul(positionView).xyz}
    }else if(surfaceMotion.corners&&!material.vertexNode&&material.setupPositionView===T.NodeMaterial.prototype.setupPositionView)
      before=oldView.mul(positionPrevious).xyz.toVarying('v_positionViewPrevious')
    // Whatever else decides by itself where the eye sees it: as if it did not.
    if(!before){now=modelViewMatrix.mul(positionLocal).xyz;before=oldView.mul(positionPrevious).xyz}
    return onScreen({p:now,lens:this.lens,shift:this.shift}).sub(onScreen({p:before,lens:this.oldLens,shift:this.oldShift}))
  }
  update(frame){
    super.update(frame)
    const {object:o,camera,frameId}=frame
    if(this.eye!==camera||this.turn!==frameId){
      this.eye=camera;this.turn=frameId
      lensOf(this.currentProjectionMatrix.value,this.lens.value,this.shift.value)
      lensOf(this.previousProjectionMatrix.value,this.oldLens.value,this.oldShift.value)
    }
    if(this.rebuilt.has(frame.material))this.back.value.copy(o.matrixWorld).invert().premultiply(this.previousModelWorldMatrix.value)
      .premultiply(this.previousCameraViewMatrix.value).multiply(camera.matrixWorld)
    if(o.isSkinnedMesh&&o.bindMode===T.AttachedBindMode)this.previousModelWorldMatrix.value.copy(o.matrixWorld)
    if(o.plantOrigin&&!o.userData.virtual?.stand){
      // Both local vertices come from this frame's compacted list.
      // Express the old parent in today's coordinates, then combine
      // it with the previous camera before rounding either to float.
      const from=origins.get(o)??o.plantOrigin,to=o.plantOrigin
      const m=this.previousModelWorldMatrix.value
      m.multiply(rebase.makeTranslation(to.x-from.x,to.y-from.y,to.z-from.z))
      m.premultiply(this.previousCameraViewMatrix.value)
    }
  }
  updateAfter(frame){
    super.updateAfter(frame)
    const o=frame.object
    if(o.plantOrigin&&!o.userData.virtual?.stand){
      const old=origins.get(o)
      if(old)old.copy(o.plantOrigin)
      else origins.set(o,o.plantOrigin.clone())
    }
  }
}

// Where on the picture, from -1 to 1, a lens shows a point before the eye. Of a
// projection that is eight numbers: how large, how far aside, what it adds and
// what it divides by. (One that turns the picture as well would need them all.)
const onScreen=wgslFn(`
fn onScreen(p: vec3f, lens: vec4f, shift: vec4f) -> vec2f {
  return fma(p.xy, lens.xy, fma(vec2f(p.z), lens.zw, shift.xy)) * (1.0 / fma(p.z, shift.z, shift.w));
}`)
function lensOf({elements:e},lens,shift){
  lens.set(e[0],e[5],e[8],e[9])
  shift.set(e[12],e[13],e[11],e[15])
}

// Set `corners` to false before the materials are made to have where a surface
// was worked out at each pixel, for a comparison.
export const surfaceMotion={corners:true}

function peak(rgb){
  return rgb.r.max(rgb.g).max(rgb.b)
}

// Allocate before any optional effect attachments. All finishes use
// the same type and sampling for the eye depth in the third lane.
export function motionTexture(pass){
  const velocity=pass.getTexture('velocity')
  velocity.type=T.HalfFloatType
  velocity.magFilter=velocity.minFilter=T.NearestFilter
  return velocity
}

// Only the standard velocity layout promises linear eye depth and
// a zero fourth component on opaque, non-diffusing grass.
const standardMotion=new WeakMap()
export const hasStandardMotion=layout=>standardMotion.has(layout)&&standardMotion.get(layout)===layout.get('velocity')

// For what writes that motion without a material of Three: {node}, where
// node.update({camera,frameId,object}) brings the lenses and the matrices of
// this picture and the one before, or null if all motion is zero. undefined
// for any other layout. Afterwards call node.updateAfter({object}).
const motions=new WeakMap()
export const motionOf=layout=>hasStandardMotion(layout)?motions.get(layout):undefined

// A draw that writes no colour writes no motion either. Its pixels do not
// work it out, and its corners do not carry what it is made of. Set `skip`
// to false before the materials are made to have it all the same, for a
// comparison: the picture does not depend on it.
export const unseenMotion={skip:true}

// The ordinary finish can use the fourth lane for additive radiance.
// The map path owns that lane for diffusion and has separate effect masks.
export function motionOutputs(enabled,projection,extra={},{gain,reactive=false}={}) {
  // Keep the projection unjittered. A private node avoids leaking
  // projection state into another renderer using the same Three.
  const motion=nodeObject(new SurfaceVelocity())
  motion.setProjectionMatrix(projection)
  // r187 replaces additional outputs even on a fully transparent quad.
  // A blended effect has no single surface. Emit a transparent zero on
  // these attachments and ask Three to use the material's blend state.
  // Opaque draws (including NoBlending water) replace the entire record.
  const surface=make=>Fn(({material:m})=>{
    if(m.blending!==T.NoBlending&&(m.transparent||m.blending!==T.NormalBlending))return vec4(0)
    if(unseenMotion.skip&&m.colorWrite===false)return vec4(0)
    // The unit sphere Three draws for a sky has no metric depth.
    if(m.name==='Background.material'&&!m.depthWrite)return vec4(0)
    return make(m)
  })()
  const base=surface(m=>vec4(enabled?(gain?motion.mul(gain):motion):vec2(0),
    positionView.z.negate(),reactive?float(0):(m.diffusionNode??float(0))))
  // With Three's additive blend the RGB of a zero velocity cannot
  // modify the surface underneath, and alpha adds with unit weight.
  // Use the emitted colour after texturing, including its opacity.
  const light=(m,c)=>vec4(0,0,0,peak(c.rgb).mul(m.premultipliedAlpha?1:c.a).clamp())
  const packed=reactive?Fn(({material:m})=>
    m.blending===T.AdditiveBlending?light(m,output):base)():base
  const layers={output,velocity:packed,...extra}
  if(extra.reflector)layers.reflector=surface(()=>extra.reflector)
  if(extra.receiver)layers.receiver=surface(()=>vec4(extra.receiver,0,0,1))
  const blend=new T.BlendMode(T.MaterialBlending)
  const outputs=mrt(layers).setBlendMode('velocity',blend)
  if(layers.velocity===packed)standardMotion.set(outputs,packed)
  if(!gain)motions.set(outputs,{node:enabled?motion:null})
  if(reactive)outputs.setClearColor('velocity',0,0)
  if(extra.reflector)outputs.setBlendMode('reflector',blend)
  if(extra.receiver)outputs.setBlendMode('receiver',blend).setClearColor('receiver',0,0)
  return fragmentLayout(outputs,(colour,material)=>{
    // An ordered output struct already supplies its own complete layout.
    // Named outputs, like material.mrtNode, override just those entries.
    if(colour.isOutputStructNode&&!colour.isMRTNode)return colour
    const layer=colour.isMRTNode?colour:mrt({output:colour})
    let filled=outputs.merge(layer)
    if(reactive&&material.blending===T.AdditiveBlending&&!layer.has('velocity')&&layer.has('output'))
      filled=filled.merge(mrt({velocity:light(material,layer.get('output'))}))
    return material.mrtNode?filled.merge(material.mrtNode):filled
  })
}

function radicalInverse(n,b) {
  let value=0, divisor=b
  while(n>0) {
    value+=(n%b)/divisor
    divisor*=b
    n=Math.floor(n/b)
  }
  return value
}
export const jitter=Array.from({length:16},(_,i)=>[radicalInverse(i+1,2)-.5,radicalInverse(i+1,3)-.5])

// Perspective velocity already includes both unjittered projection matrices.
// Reproject a lens pull. Reject abrupt changes in focal length, including
// camera.zoom, or any change without a motion-vector attachment.
export function lensCut(previous,current,enabled){
  if(previous===current)return false
  return !enabled||!(previous>0&&current>0)||Math.abs(Math.log(current/previous))>.04
}

export function resolutionBudget() {
  let limit,scale,ema,wait=0,sample=0
  return (s,data)=>{
    const max=s.scale
    if(!s.dynamicResolution || limit!==max) {
      limit=max;scale=max;wait=0;sample=data.gpuSample;ema=null
      return max
    }
    if(data.gpuSample===sample || !(data.gpuMs>0)) return scale
    sample=data.gpuSample
    ema=ema==null?data.gpuMs:ema*.88+data.gpuMs*.12
    // Hysteresis prevents resize and render target churn around the budget.
    if(++wait>=36 && (ema>16 || ema<11.5)) {
      wait=0
      const step=ema>16?-.0625:.03125
      scale=T.MathUtils.clamp(scale+step,Math.min(.5,max),max)
    }
    return scale
  }
}

function fullScreen(node) {
  const m=new T.NodeMaterial()
  m.fragmentNode=node
  m.depthTest=m.depthWrite=false
  return new T.QuadMesh(m)
}

// Approximate separable cubic interpolation with five linear taps.
// Leave depth linear. The colour is clipped against the current
// neighbourhood before it can be used for another frame.
function reproject(map,coord,pixel){
  const linear=texture(map,coord).toVar(),rgb=linear.rgb.toVar()
  const cell=coord.div(pixel).sub(.5).toVar(),f=cell.fract().toVar()
  const mid=f.mul(f.oneMinus()).toVar()
  If(mid.x.add(mid.y).greaterThan(.005),()=>{
    const tension=2/3
    const outer=mid.mul(-tension)
    const a=outer.mul(f.oneMinus()),d=outer.mul(f),bc=outer.oneMinus().toVar()
    const c=f.mul(f).mul(f.mul(tension-2).add(3-tension)).sub(outer).toVar()
    const start=cell.floor().add(.5)
    const center=start.add(c.div(bc)).mul(pixel).toVar()
    const lo=start.sub(1).mul(pixel),hi=start.add(2).mul(pixel)
    const at=(x,y)=>texture(map,vec2(x,y)).level(0).rgb
    const row=at(lo.x,center.y).mul(a.x).add(at(hi.x,center.y).mul(d.x))
    const col=at(center.x,lo.y).mul(a.y).add(at(center.x,hi.y).mul(d.y))
    const sum=at(center.x,center.y).mul(bc.x.mul(bc.y)).add(row.mul(bc.y)).add(col.mul(bc.x))
    rgb.assign(sum.div(outer.x.mul(outer.y).oneMinus()))
  })
  return vec4(rgb,linear.a)
}

export function resolveNode(color,velocityBuffer,old,texel,retention,game,spells,edges=float(0),skyCoverage=float(0),reconstruction,reactive=false) {
  return Fn(()=>{
    const pixel=uv()
    // The raster and the output have different centres. Select the
    // closest actual observation, including its own depth and velocity.
    const native=reconstruction?.native
    const raster=reconstruction?pixel.add(reconstruction.shift).toVar():pixel
    const delta=native?reconstruction.shift.div(texel).toVar():
      reconstruction?raster.div(texel).fract().sub(.5).toVar():null
    const st=native||!delta?pixel:raster.sub(delta.mul(texel)).toVar()
    const sample=texture(color,st)
    const center=sample.rgb.toVar()
    const packed=texture(velocityBuffer,st).toVar()
    // The clear velocity record is also used by the sky. During a
    // turn, its motion follows the lens just like a distant silhouette.
    // Leave the shared attachment untouched for lighting and effects.
    let skyFlow
    if(reconstruction?.sky){
      const ndc=pixel.mul(vec2(2,-2)).add(vec2(-1,1)).toVar()
      const ray=reconstruction.sky.mul(vec3(ndc,1)).toVar()
      // A ray behind the old camera must fail the history bounds test.
      skyFlow=ray.z.greaterThan(0).select(ndc.sub(ray.xy.div(ray.z.max(.00001))),vec2(4)).toVar()
    }
    // Use one sky direction over the footprint. Preserve any explicit
    // velocity in a custom layer, even if its depth is zero.
    const velocityAt=t=>skyFlow?t.z.equal(0).and(t.xy.dot(t.xy).equal(0)).select(skyFlow,t.xy):t.xy
    const flow=velocityAt(packed).toVar()
    const z0=packed.z.toVar(),z1=packed.z.toVar()
    const depthVariation=native?float(0).toVar():null
    // Signed offset towards the background and number of far taps.
    const border=native?vec2(0).toVar():null
    const depthFraction=.04,depthSlack=.08
    const tolerance=packed.z.mul(depthFraction).add(depthSlack)
    const emission=reactive?packed.w.toVar():null
    const disagreement=float(0).toVar(),blocked=float(0).toVar()
    const lower=center.toVar(),upper=center.toVar()
    for(const [x,y] of [[0,1],[1,0],[0,-1],[-1,0]]) {
      const q=st.add(texel.mul(vec2(x,y)))
      const neighbor=texture(color,q).rgb
      lower.assign(lower.min(neighbor))
      upper.assign(upper.max(neighbor))
    }
    If(edges.greaterThan(0),()=>{
      for(const [x,y] of [[0,1],[1,0],[0,-1],[-1,0]]) {
        const q=st.add(texel.mul(vec2(x,y)))
        const sample=texture(velocityBuffer,q).level(0).toVar()
        if(reactive)emission.assign(emission.max(sample.w))
        const d=velocityAt(sample).sub(flow).div(texel).mul(.5)
        disagreement.assign(disagreement.max(d.dot(d)))
        blocked.addAssign(sample.z.greaterThan(0).toFloat())
        if(native){
          depthVariation.addAssign(sample.z.sub(packed.z).abs())
          const offset=x?delta.x:delta.y
          const far=sample.z.greaterThan(packed.z.add(tolerance))
          border.addAssign(vec2(x+y>0?offset:offset.negate(),1).mul(far.toFloat()))
        }
        z0.assign(z0.min(sample.z))
        z1.assign(z1.max(sample.z))
      }
    })
    const motion=flow.mul(vec2(.5,-.5))
    const prior=pixel.sub(motion)
    const history=reconstruction?reproject(old,prior,reconstruction.display):texture(old,prior)
    const speed=reconstruction?smoothstep(.02,.45,motion.div(reconstruction.display).length()).toVar():null
    const compatible=history.w.sub(packed.z).abs().lessThan(tolerance)
    const inside=prior.x.greaterThan(0).and(prior.x.lessThan(1))
      .and(prior.y.greaterThan(0)).and(prior.y.lessThan(1))
    // A fine silhouette alternates between two valid depths as the
    // projection jitters. Accept both if this footprint still spans them.
    // Reject it when neighbouring motion differs by a pixel (disocclusion).
    const agrees=smoothstep(.04,1.21,disagreement).oneMinus()
    const together=disagreement.lessThan((1/32)**2)
    const covered=history.w.greaterThanEqual(z0.sub(tolerance)).and(history.w.lessThanEqual(z1.add(tolerance)))
    const partial=covered.toFloat().mul(agrees).mul(edges)
    const coverage=compatible.toFloat().max(partial)
    const keep=retention.mul(inside.toFloat()).mul(coverage)
      .mul(flow.length().mul(8).oneMinus().clamp(.2,1))
    // The background has zero metric depth. Only attenuate the isolated
    // bright part of a sky sample surrounded by foreground geometry.
    // Preserve ordinary sky edges, lit surfaces and additive effects.
    const filtered=center.toVar()
    If(skyCoverage.greaterThan(0).and(packed.z.equal(0)).and(blocked.greaterThan(2)),()=>{
      const occupied=blocked.toVar()
      for(const [x,y] of [[1,1],[-1,1],[1,-1],[-1,-1]]){
        const q=st.add(texel.mul(vec2(x,y)))
        occupied.addAssign(texture(velocityBuffer,q).level(0).z.greaterThan(0).toFloat())
      }
      const strength=smoothstep(4.5,8,occupied).mul(.91)
      const clipped=center.min(lower.mul(2).add(.045))
      // When a moving gap stays over the same sky, the previous
      // picture can confirm part of its light. A single bright
      // observation must not open the full gap on its own.
      const limit=native?mix(clipped,history.rgb.clamp(clipped,center),
        keep.mul(speed).mul(together.toFloat())):clipped
      filtered.assign(mix(center,limit,strength))
      upper.assign(mix(upper,limit.max(lower),strength))
    })
    const observed=reconstruction?texture(old,prior.sub(delta.mul(texel))).rgb.toVar():history.rgb
    const span=native?z1.sub(z0).toVar():null
    let ceiling=upper
    if(native){
      // A narrow highlight can fall between all five taps while panning.
      // Compare the same history at the pixel centre and the jittered ray.
      // Allow only the part of that drop above a quarter of the local peak,
      // at most one more peak. Keep the original bounds for effect masks.
      const surface=compatible.and(span.lessThan(tolerance))
      // A turn can shift the sample from the bright lip to the wall
      // behind it. Only follow a nearer hit if the footprint still
      // contains that layer and the two move together to within a
      // quarter pixel over eight frames. Exclude sky and advancing edges.
      const lip=z0.greaterThan(0).and(span.greaterThanEqual(tolerance))
        .and(packed.z.sub(history.w).greaterThan(span.mul(.5)))
        .and(history.w.greaterThanEqual(z0.mul(1-depthFraction).sub(depthSlack)))
        .and(together)
      const offset=history.rgb.sub(observed).sub(upper.mul(.25)).min(upper).max(0)
      ceiling=upper.add(offset.mul(speed.mul(agrees).mul(edges).mul(surface.or(lip).toFloat()))).toVar()
    }
    const clamped=history.rgb.clamp(lower,ceiling)
    let weight=keep
    if(reactive){
      // Include the previous location of a moving stroke while it is
      // still inside the colour clamp. Keep steady highlights accumulating.
      // Jitter alone changes a high-contrast line. Discount local
      // variation, especially without the subpixel correction above.
      const atSample=native?mix(history.rgb,observed,speed):observed
      const allowance=native?mix(float(.45),float(.32),speed):reconstruction ? .32 : .45
      const change=peak(center.sub(atSample).abs().sub(upper.sub(lower).mul(allowance)))
      const mask=smoothstep(.02,.28,emission.min(change))
      filtered.assign(mix(filtered,center,mask))
      weight=weight.mul(mask.oneMinus())
      // A surface that changes by itself (moving water) writes how much of
      // a pixel is new each frame as a negative share.
      weight=weight.mul(packed.w.min(0).add(1).max(0))
    }
    if(spells){
      // Only an external draw between projections and history can
      // replace the reaction stored in the colour sample's alpha.
      const impulse=game?texture(spells.target.texture,st).a:sample.a
      const mask=impulse.mul(9).clamp().mul(spells.reactive)
      filtered.assign(mix(filtered,center,mask))
      weight=weight.mul(mask.oneMinus())
    }
    if(game){
      // Compare against the untouched HDR source before temporal history.
      // Alpha-only geometry leaves unchanged samples fully accumulated.
      // A world grades the result before resolve. Compare the two
      // ungraded inputs at the same stage in either rendering path.
      // For an isolated layer only the covered fraction was replaced.
      const drawn=game.result.texture===color?sample:texture(game.result.texture,st).toVar()
      const background=texture(game.original,st).rgb
      const diff=drawn.rgb.sub(game.separate?background.mul(drawn.a):background).abs()
      const mask=diff.r.max(diff.g).max(diff.b).mul(10).clamp().mul(game.reactive)
      filtered.assign(mix(filtered,center,mask))
      weight=weight.mul(mask.oneMinus())
    }
    if(reconstruction){
      // Project the previous result to the point actually sampled.
      // Apply only the error to nearby display pixels. A cut or a
      // newly revealed surface starts with ordinary interpolation.
      const confidence=delta.dot(delta).mul(-7).exp2().mul(mix(.15,.3,speed))
      // The correction already includes the drop from the previous
      // observation. Capping bright history before subtracting that
      // drop can turn a missed highlight into the darkest neighbour.
      // Keep the tighter limit where two surfaces move apart.
      const base=native?together.and(edges.greaterThan(0)).select(history.rgb.max(lower),clamped):clamped
      const estimate=base.add(filtered.sub(observed).mul(confidence)).clamp(lower,ceiling)
      const fallback=texture(color,raster).rgb
      // A stationary surface can be uncovered by a moving neighbour.
      // Use the lens offset there too. If depth also changes, let go
      // of the old layer even inside the ordinary depth tolerance.
      // Check both arrivals and departures to avoid favouring a layer.
      let blend=speed
      if(native){
        const valid=inside.and(retention.greaterThan(0)).and(z0.greaterThan(0)).and(history.w.greaterThan(0))
        // Disagreement is squared speed in pixels. Fade from 0.2
        // to 0.8 pixel of relative motion across the footprint.
        const active=valid.toFloat().mul(edges)
        const split=smoothstep(.04,.64,disagreement).mul(active).toVar()
        const crossing=smoothstep(0,tolerance,packed.z.sub(history.w).abs())
        // The last depth can already be background while its colour
        // still includes a moving edge. At a slow point with a nearer
        // neighbour moving differently, shorten that history by up to half.
        const depthStep=packed.z.sub(z0)
        const behind=smoothstep(0,tolerance,depthStep).mul(speed.oneMinus())
        const reduction=split.mul(crossing.max(behind.mul(.5)))
        // A single near hit can keep a departed layer alive right
        // at the limit of the footprint's depth tolerance. Remove
        // that hit from the sum. If the other three agree with the
        // centre, fade the unsupported depth as motion separates.
        const rest=depthVariation.sub(depthStep)
        const isolated=smoothstep(0,tolerance.mul(.25),rest).oneMinus()
        const gap=smoothstep(tolerance.mul(.5),tolerance,z0.sub(history.w))
        const moving=smoothstep((1/32)**2,.04,disagreement)
        const departed=gap.mul(isolated).mul(moving).mul(behind).mul(active).mul(compatible.not().toFloat())
        weight=weight.mul(reduction.max(departed).oneMinus())
        // The jittered ray can just catch a moving foreground edge
        // while the pixel centre points back towards the old layer.
        // Correct that offset only with two supporting neighbours.
        // Leave isolated highlights and stationary silhouettes alone.
        const foreground=history.w.sub(packed.z).greaterThan(tolerance)
          .and(depthStep.lessThan(tolerance.mul(.25))).and(border.y.lessThan(3))
        const edgeBlend=smoothstep(.1,.6,border.x).mul(active).mul(moving).mul(foreground.toFloat())
        // At a depth edge with no history in range, accumulation
        // cannot cancel the lens offset. Interpolate at the display
        // centre. Preserve detail on a newly revealed flat surface.
        const missed=covered.not().and(span.greaterThanEqual(tolerance))
        blend=speed.max(split).max(edgeBlend).max(missed.toFloat().mul(active))
      }
      const current=native?mix(filtered,fallback,blend):fallback
      const previous=native?mix(clamped,estimate,speed):estimate
      return vec4(mix(current,previous,weight),packed.z.max(0))
    }
    return vec4(mix(filtered,clamped,weight),packed.z.max(0))
  })()
}

// A visibility test should include the full half-pixel footprint of every
// jitter sample, even with an off-centre lens. Depth, motion and lighting
// still read the exact projection that rasterizes this frame.
const activeViews=new WeakMap()
export function lensProjection(camera){
  return activeViews.get(camera)?.projection??camera.projectionMatrix
}
// A coverage mask may advance only within the lens that accumulates
// it. Auxiliary cameras and single observations use the fixed mask.
export function coveragePhase(camera){
  return activeViews.get(camera)?.phase??0
}
export function visibilityProjection(camera){
  return activeViews.get(camera)?.envelope??camera.projectionMatrix
}
// Which of the pictures that are averaged this one is. 0 for a camera
// whose pictures stand for themselves.
export function lensTurn(camera){
  return activeViews.get(camera)?.turn??0
}
// Whether it is shifted by a part of a pixel, as for pictures that are
// averaged: by this engine, or by a pass of Three or of a game that shifts
// the view of the camera.
export function lensShifted(camera){
  const {enabled,offsetX,offsetY}=camera.view??{}
  return activeViews.has(camera)||!!enabled&&(offsetX%1!==0||offsetY%1!==0)
}

// Temporal history and a spatial reference both need the same bracket.
// Keep culling stable over all samples, but give depth and lighting the
// true lens. The caller supplies a copy of the unshifted projection.
export function pixelLens(projection=new T.Matrix4()){
  const inverse=new T.Matrix4(),envelope=new T.Matrix4(),view={projection,envelope,turn:0,phase:0}
  let current=null
  function check(camera){
    if(current||activeViews.has(camera))throw Error('Camera projection is already jittered')
  }
  function offset(camera,width,height,x,y,turn=0,phase=0){
    check(camera)
    current=camera
    view.turn=turn
    view.phase=phase
    envelope.makeScale(width/(width+1),height/(height+1),1).multiply(projection)
    activeViews.set(camera,view)
    inverse.copy(camera.projectionMatrixInverse)
    // Perspective division reverses the sign of elements 8 and 9.
    const e=camera.projectionMatrix.elements,ortho=camera.isOrthographicCamera
    e[ortho?12:8]+=(ortho?-2:2)*x/width
    e[ortho?13:9]+=(ortho?-2:2)*y/height
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  }
  function restore(){
    if(!current)return
    activeViews.delete(current)
    current.projectionMatrix.copy(projection)
    current.projectionMatrixInverse.copy(inverse)
    current=null
  }
  return {check,offset,restore,projection}
}

const identitySky=new T.Matrix3()

// Previous clip direction from a current, unjittered NDC ray. For a
// perspective lens the x, y and w rows map an eye direction to a
// homogeneous screen point. The sky is at infinity, so omit translation.
export function skyReprojection(){
  const view=new T.Matrix4(),basis=new T.Matrix3()
  const current=new T.Matrix3(),previous=new T.Matrix3(),map=new T.Matrix3()
  let ready=false
  return (projection,rotation,reset=false)=>{
    if(!projection){
      ready=false
      return map.identity()
    }
    const e=projection.elements
    basis.setFromMatrix4(view.makeRotationFromQuaternion(rotation)).transpose()
    current.set(e[0],e[4],e[8],e[1],e[5],e[9],e[3],e[7],e[11]).multiply(basis)
    if(reset||!ready||current.equals(previous))map.identity()
    else map.copy(current).invert().premultiply(previous)
    previous.copy(current)
    ready=true
    return map
  }
}

// Two HDR targets. Alpha stores metric depth for disocclusion. The
// controller is shared by the map pipeline and the ordinary scene pass.
// begin/restore bracket the scene, never the final overlay.
export function frameHistory({settings,source,motion,projection=new T.Matrix4(),game,spells}){
  const enabled=settings.temporalAA||settings.temporalUpscale
  const texel=uniform(new T.Vector2()),retention=uniform(0)
  const edges=uniform(0),skyCoverage=uniform(0)
  const targets=enabled?[0,1].map(()=>new T.RenderTarget(1,1,{depthBuffer:false,type:T.HalfFloatType})):[]
  const sky=uniform(new T.Matrix3()),direction=skyReprojection()
  const shift=uniform(new T.Vector2()),display=uniform(new T.Vector2())
  const makePasses=options=>targets.map(t=>fullScreen(resolveNode(source,motion,t.texture,texel,retention,
    game,spells,edges,skyCoverage,options,settings.reactive)))
  const plain=makePasses()
  let enlarged,native,passes=plain
  const previousPosition=new T.Vector3(),previousRotation=new T.Quaternion()
  const position=new T.Vector3(),rotation=new T.Quaternion()
  const {check,offset,restore}=pixelLens(projection)
  let next=0,frame=0,valid=false,previousCamera,previousLens
  let width=0,height=0,cuts=0,reason='first frame',pending=reason

  function reset(why='reset'){
    valid=false
    frame=0
    pending=why
  }

  function resize(x,y,outWidth=x,outHeight=y){
    if(x!==width||y!==height||targets.some(t=>t.width!==outWidth||t.height!==outHeight))reset(width?'resize':'first frame')
    width=x;height=y
    texel.value.set(1/x,1/y)
    display.value.set(1/outWidth,1/outHeight)
    const up=settings.temporalUpscale&&settings.motionVectors&&outWidth>x&&outHeight>y
    if(up)enlarged??=makePasses({shift,display})
    // Only the native grid has one input texel per output pixel.
    const aligned=settings.temporalAA&&settings.motionVectors&&x===outWidth&&y===outHeight
    if(aligned)native??=makePasses({shift,display,native:true,sky})
    passes=up?enlarged:aligned?native:plain
    for(const t of targets)t.setSize(outWidth,outHeight)
  }

  function begin(camera,dt=0){
    check(camera)
    projection.copy(camera.projectionMatrix)
    reason=valid?null:pending
    if(!enabled)return !valid
    camera.getWorldPosition(position)
    camera.getWorldQuaternion(rotation)
    const lens=projection.elements[5]
    const distance=previousPosition.distanceTo(position)
    const angle=previousRotation.angleTo(rotation)
    const moved=distance>.00001||angle>.00001||lens!==previousLens
    if(valid){
      if(camera!==previousCamera)reason='camera'
      else if(lensCut(previousLens,lens,settings.motionVectors&&settings.smoothZoom))reason='lens'
      else if(distance>1||angle>.32)reason='jump'
      else if(dt>.2)reason='pause'
    }
    if(reason)cuts++
    skyCoverage.value=+!!settings.skyCoverage
    edges.value=+!!(settings.temporalAA&&settings.edgeResolve)
    // The reconstruction also takes a fresh, distance-weighted
    // correction. Keep more history in its starting estimate.
    const retained=passes===enlarged ? .975 : settings.temporalAA ? .88 : .74
    retention.value=reason||moved&&!settings.motionVectors?0:retained
    const track=passes===native&&camera.isPerspectiveCamera&&settings.motionVectors&&settings.skyCoverage&&settings.edgeResolve
    sky.value.copy(direction(track?projection:null,rotation,!!reason))
    previousCamera=camera
    previousLens=lens
    previousPosition.copy(position)
    previousRotation.copy(rotation)
    shift.value.set(0,0)
    if(camera.isPerspectiveCamera){
      const turn=frame++,index=turn%jitter.length,sample=jitter[index]
      // Seven steps around the 16-sample cycle separate consecutive
      // thresholds and visit every stratum before repeating.
      const phase=retention.value?(7*index%jitter.length)/jitter.length:0
      // Adding to [8,9] subtracts the offset after perspective division.
      // Texture V increases towards the bottom of the canvas.
      shift.value.set(-sample[0]/width,sample[1]/height)
      offset(camera,width,height,sample[0],sample[1],turn,phase)
    }
    return !!reason
  }

  function resolve(renderer){
    const output=next
    if(enabled){
      const previous=renderer.getRenderTarget()
      try{
        if(!valid){
          renderer.setRenderTarget(targets[1-next])
          renderer.clear(true,false,false)
        }
        renderer.setRenderTarget(targets[next])
        passes[1-next].render(renderer)
      }finally{renderer.setRenderTarget(previous)}
      next=1-next
    }
    valid=true
    return output
  }

  return {targets,projection,resize,begin,restore,resolve,reset,
    get frame(){return frame},
    stats:()=>({valid,cuts,reason,retention:retention.value,frame,skyMotion:!sky.value.equals(identitySky),reconstruction:passes===enlarged,nativeMotion:passes===native,reactive:!!settings.reactive,input:[width,height],
      output:targets.length?[targets[0].width,targets[0].height]:[width,height]}),
    dispose(){
      restore()
      for(const t of targets)t.dispose()
      for(const p of plain)p.material.dispose()
      if(native)for(const p of native)p.material.dispose()
      if(enlarged)for(const p of enlarged)p.material.dispose()
    }}
}
