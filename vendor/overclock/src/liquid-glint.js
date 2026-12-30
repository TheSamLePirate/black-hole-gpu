import {MeshPhysicalNodeMaterial,PhysicalLightingModel} from "../three/build/three.webgpu.js"
import {Fn,float,mix,normalView,positionViewDirection,roughness,vec3} from "../three/build/three.tsl.js"

// A filtered wave tile supplies the sum of the two slope variances.
// With equal variance along both tangents the slope density is Gaussian,
// exp(-slope^2 / variance) / (pi * variance). In the sun direction only,
// replace Three's GGX distribution by that density. The Jacobian, Fresnel,
// masking, shadow and incident light stay with the physical material.
// See Bruneton et al., https://anato-data.inrialpes.fr/Publications/2010/BNH10/article.pdf
export const glintRatio=Fn(([cosine,width])=>{
  const c2=cosine.clamp().pow2()
  // Same lower limit as Three's BRDF_GGX for a punctual source.
  const variance=width.max(.045).pow(4)
  const u=c2.oneMinus().div(c2.max(1e-8).mul(variance)).min(80).toVar()
  return u.add(1).pow2().mul(u.negate().exp())
})

class WaveLighting extends PhysicalLightingModel{
  direct(input,builder){
    if(!input.lightNode?.light?.isDirectionalLight)return super.direct(input,builder)
    // Redirect only this source's specular contribution. Keep the
    // ordinary response on foam and crust, and at local lights.
    const {reflectedLight,lightDirection}=input
    const specular=vec3(0).toVar()
    super.direct({...input,reflectedLight:{...reflectedLight,directSpecular:specular}},builder)
    const half=lightDirection.add(positionViewDirection).normalize()
    const ratio=glintRatio(normalView.dot(half),roughness)
    reflectedLight.directSpecular.addAssign(specular.mul(mix(float(1),ratio,this.water)))
  }
}

export class WaveMaterial extends MeshPhysicalNodeMaterial{
  static get type(){return 'WaveMaterial'}
  setupLightingModel(){
    const model=new WaveLighting(this.useClearcoat,this.useSheen,this.useIridescence,this.useAnisotropy,
      this.useTransmission,this.useDispersion,this.useRetroreflection,this.useDiffuseRoughness)
    model.water=this.waterNode
    return model
  }
  copy(source){
    super.copy(source)
    this.waterNode=source.waterNode
    return this
  }
}
