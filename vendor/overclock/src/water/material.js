// The lighting of water: Three's physical material with two additions for
// the sun. On open water its highlight follows the measured slopes of the
// small waves (liquid-glint.js explains the density); on foam it adds the
// mirror images of the sun in the films of the bubbles, which the foam
// function already worked out as radiance over irradiance. The sky it
// mirrors is looked up where the water says (`skyRay`), and only as far as
// nothing else is mirrored there (`skyShare`); its own depths and the foam
// keep the sky's light either way.
import {MeshPhysicalNodeMaterial,PhysicalLightingModel} from "../../three/build/three.webgpu.js"
import {If,cameraViewMatrix,expression,float,isolate,materialEnvIntensity,mix,normalView,pmremTexture,positionViewDirection,roughness,toneMappingExposure,vec3} from "../../three/build/three.tsl.js"
import {glintRatio} from '../liquid-glint.js'
import {sunless} from './mirror.js'

// What is as bright as FULL is white, whatever colour the sun has: each colour of the eye, or of a
// film, is full at some brightness. (Where the picture is exposed for longer than LONG, less light
// does it: or of ten thousand glints of the moon a few would be bright enough to glow in the lens,
// and flare up for a frame, each with a halo of its own.)
export const FULL=3,LONG=1.5
export const dazzling=(bright,exposure=toneMappingExposure)=>bright.div(bright.pow2().mul(exposure.max(LONG)).mul(1/(FULL*FULL*LONG)).add(1).sqrt())

// White water that is full of mud is cream where its bubbles lie on top, and
// brown in its hollows (`deep`, 0 to 1), where the light has gone through more
// of the water before it comes out again.
export const muddied=(white,mud,deep=float(0))=>vec3(.88,.81,.67).pow(mud.min(1).add(mud.sub(1).clamp(0,4).mul(.14)).mul(deep.mul(2.4).add(1))).mul(white)
// What one sees of the mud itself in a sheet of water in the air, and how
// much of what is behind the sheet: {colour, clear}. The colour is what the
// river it falls from has where it is deep (surface.js, whose uniforms these are).
export const muddySheet=u=>{
  const clear=u.muddy.mul(-3).exp()
  const lost=u.mudAbsorption.mul(1.9).div(u.mudScattering),back=lost.add(1).add(lost.mul(lost.add(2)).sqrt()).reciprocal()
  return {clear,colour:back.mul(.5).div(back.mul(-.48).add(1)).mul(clear.oneMinus())}
}

// The sky that water mirrors, from what Three hands to materials for it
// (`given`). Clouds in space put a node of theirs in the place of the scene's
// picture, with the mean light of the country for all that is far away. That
// is right for land and for the light that goes into the water, but a mirror
// shows the sky itself.
export const mirroredSky=(given,material)=>given?.isTextureNode?material.skyOf(given.value):given?.picture??given

class WaterLighting extends PhysicalLightingModel{
  // (Three adds up all light within this: what the lights need comes first.)
  start(builder){
    // Radiance for irradiance; what the eye does not see mirrored it sees through.
    if(this.body)this.out=(this.mirror?.oneMinus()??float(1)).mul(1/Math.PI).toVar()
    // The light from around it comes from a picture of the water's own (light-map.js).
    const lights=builder.lightsNode,boxes=this.nearby&&lights.getLightNodes(builder).find(l=>l.light?.isVolumeLight)
    if(boxes){
      const {irradiance,ambientOcclusion}=builder.context,near=this.nearby(boxes.light.volume).toVar()
      ambientOcclusion.mulAssign(near.a);irradiance.addAssign(near.rgb)
      builder.lightsNode=Object.assign(Object.create(lights),{getLightNodes:b=>lights.getLightNodes(b).filter(l=>l!==boxes)})
    }
    super.start(builder)
    builder.lightsNode=lights
  }
  // How much of the light open water mirrors (`mirror`) is worked out from the
  // slopes the eye sees of it, small ones included. Three's table for rough
  // surfaces takes them into account once more: the sky would come back two or
  // three times weaker than the wood beside it.
  computeMultiscattering(single,multi,...rest){
    super.computeMultiscattering(single,multi,...rest)
    if(!this.mirror||single!==this.singleScatteringDielectric)return
    single.assign(mix(single,vec3(this.mirror),this.water))
    multi.mulAssign(this.water.oneMinus())
  }
  direct(input,builder){
    const {reflectedLight,lightDirection,lightColor}=input,sun=input.lightNode?.light?.isDirectionalLight
    const specular=vec3(0).toVar(),diffuse=vec3(0).toVar()
    // (The lumps of foam shade one another from the sun; `glow` is what
    // comes to them all the same.)
    super.direct({...input,lightColor:sun&&this.shade?lightColor.mul(this.shade):lightColor,reflectedLight:{...reflectedLight,directSpecular:specular,directDiffuse:diffuse}},builder)
    // What comes out of the water comes through its surface: where that
    // mirrors most of the light, little gets out.
    reflectedLight.directDiffuse.addAssign(this.mirror?diffuse.mul(this.mirror.mul(this.water).oneMinus()):diffuse)
    // Of the light that falls on the water what is not mirrored goes in, over
    // the level surface, and `body` says how much of it comes back.
    if(this.body){
      const high=lightDirection.dot(this.level).max(0)
      reflectedLight.directDiffuse.addAssign(lightColor.mul(this.body).mul(high.mul(high.oneMinus().pow(5).mul(-.98).add(.98))).mul(this.out))
    }
    // Into a wall of water it comes from above, through its top and its back.
    if(this.within){
      const high=lightDirection.dot(this.upward).max(0),lit=lightColor.mul(this.within).mul(high.mul(high.oneMinus().pow(5).mul(-.98).add(.98))).mul(this.out)
      reflectedLight.directDiffuse.addAssign(sun?lit.mul(this.ahead):lit)
    }
    if(!sun){reflectedLight.directSpecular.addAssign(specular);return}
    const half=lightDirection.add(positionViewDirection).normalize()
    let ratio=glintRatio(normalView.dot(half),roughness)
    if(this.sparkle)ratio=ratio.mul(this.sparkle(normalView.dot(half),roughness))
    reflectedLight.directSpecular.addAssign(dazzling(specular.mul(mix(float(1),ratio,this.water)).toVar()))
    if(this.glint)reflectedLight.directSpecular.addAssign(lightColor.mul(this.glint))
    if(this.glow)reflectedLight.directDiffuse.addAssign(lightColor.mul(this.glow))
    // (As much as an even bed in this light is brighter than what is there.)
    if(this.fill)reflectedLight.directDiffuse.addAssign(lightColor.mul(lightDirection.dot(this.level).max(0).mul(.16/Math.PI)).sub(this.fill.there).max(0).mul(this.fill.share))
    if(this.bed){
      // The bed as the eye sees it is lit already, by an even sun. Of that
      // light the sun's share, as far as this place is not in shadow, is
      // gathered into the net of bright lines. (bed.a: how much, 1 = even. Four fifths of
      // it on a clear day, next to nothing under grey cloud: `beside` is the light of the sky.)
      const bright=vec3(.2126,.7152,.0722),full=input.lightNode.baseColorNode??input.lightNode.colorNode
      const open=full?lightColor.dot(bright).div(full.dot(bright).max(1e-6)).clamp():float(1)
      const falls=full&&this.beside?full.dot(bright).mul(this.beside.high).div(Math.PI):null,share=falls?falls.div(falls.add(this.beside.light.dot(bright).mul(.29)).max(1e-5)):float(.82)
      reflectedLight.directDiffuse.addAssign(this.bed.rgb.mul(this.bed.a.sub(1)).mul(open.mul(share)))
    }
  }
  indirectDiffuse(builder){
    super.indirectDiffuse(builder)
    if(this.body)builder.context.reflectedLight.indirectDiffuse.addAssign(builder.context.irradiance.mul(this.body).mul(this.out))
  }
  indirectSpecular(builder){
    if(this.body)builder.context.reflectedLight.indirectDiffuse.addAssign(builder.context.iblIrradiance.mul(this.body).mul(this.out))
    const sky=mirroredSky(builder.environmentNode,builder.material)
    if(sky&&this.skyRay)builder.context.radiance.assign(isolate(sky.context({getUV:()=>this.skyRay,getTextureLevel:()=>roughness})).mul(materialEnvIntensity))
    if(sky&&this.skyRay&&this.skySun)builder.context.radiance.assign(sunless(builder.context.radiance,this.skyRay,this.skySun.way,this.skySun.around))
    super.indirectSpecular(builder)
  }
  ambientOcclusion(builder){
    const {ambientOcclusion,reflectedLight}=builder.context
    reflectedLight.indirectDiffuse.mulAssign(this.roof?this.roof.mul(ambientOcclusion):ambientOcclusion)
    // (What lights a wall from within, and its lip from behind, came from the
    // whole sky over it, not from the part that its front sees.)
    if(this.within)reflectedLight.indirectDiffuse.addAssign(builder.context.irradiance.add(builder.context.iblIrradiance).mul(this.within.add(this.lip)).mul(float(2).div(this.upright.add(1).max(1))).mul(this.out))
    if(this.crowd)reflectedLight.indirectDiffuse.assign(mix(reflectedLight.indirectDiffuse,this.crowd.light,this.crowd.share))
    reflectedLight.indirectSpecular.mulAssign(this.skyShare??ambientOcclusion)
  }
}

export class WaterMaterial extends MeshPhysicalNodeMaterial{
  static get type(){return 'WaterMaterial'}
  // A pixel without water is done before it has begun. (Three's own mask only
  // throws the result away; the card may work it out all the same.)
  setupDiffuseColor(builder){
    if(this.dryNode)If(this.dryNode,()=>{expression('discard; return output').toStack()})
    super.setupDiffuseColor(builder)
  }
  setupLightingModel(){
    const model=new WaterLighting(this.useClearcoat,this.useSheen,this.useIridescence,this.useAnisotropy,
      this.useTransmission,this.useDispersion,this.useRetroreflection,this.useDiffuseRoughness)
    model.water=this.waterNode??float(1);model.glint=this.glintNode;model.glow=this.glowNode;model.bed=this.bedNode;model.beside=this.beside
    model.skyRay=this.skyRayNode;model.skySun=this.skySun;model.skyShare=this.skyShareNode;model.mirror=this.mirrorNode;model.sparkle=this.sparkle;model.shade=this.shadeNode;model.fill=this.fill;model.crowd=this.crowd;model.nearby=this.nearby
    model.body=this.bodyNode;model.level=this.levelNode;model.within=this.withinNode;model.ahead=this.aheadNode;model.lip=this.lipNode;model.roof=this.roofNode;model.upward=cameraViewMatrix.transformDirection(vec3(0,1,0));model.upright=model.upward.dot(normalView)
    return model
  }
  // The scene's sky as Three blurs it for rough surfaces, for this material.
  skyOf(texture){
    if(!this.sky)this.sky=pmremTexture(texture)
    else if(this.sky.value!==texture)this.sky.value=texture
    return this.sky
  }
  // The sky may change without the shader changing: call before it is drawn.
  follow(scene){if(this.sky&&scene.environment)this.skyOf(scene.environment)}
  copy(source){
    super.copy(source)
    this.dryNode=source.dryNode;this.waterNode=source.waterNode;this.glintNode=source.glintNode;this.glowNode=source.glowNode;this.bedNode=source.bedNode
    this.skyRayNode=source.skyRayNode;this.skySun=source.skySun;this.skyShareNode=source.skyShareNode;this.mirrorNode=source.mirrorNode;this.sparkle=source.sparkle;this.shadeNode=source.shadeNode;this.fill=source.fill;this.crowd=source.crowd;this.nearby=source.nearby
    this.bodyNode=source.bodyNode;this.levelNode=source.levelNode;this.withinNode=source.withinNode;this.aheadNode=source.aheadNode;this.lipNode=source.lipNode;this.roofNode=source.roofNode
    return this
  }
}
