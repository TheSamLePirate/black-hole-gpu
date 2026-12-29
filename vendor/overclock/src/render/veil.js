import {DataTexture,HalfFloatType,LinearFilter,RGBAFormat} from "../../three/build/three.webgpu.js"
import {Fn,If,texture,textureSize,vec2} from "../../three/build/three.tsl.js"

// What hangs in the air before the scene, as the last picture saw it:
// clouds, fog and rain. It is laid over the finished scene. A water that
// mirrors the scene takes it from a copy without all that, and a peak in the
// clouds would still shine in the lake below. Far away the mirrored way to a
// place runs beside the direct one, so what stands before the one stands
// before the other too.
//
// Any picture of the size of a screen can be put here, with the light to add
// in rgb and the share of the scene that stays in alpha.
const nothing=new DataTexture(Uint16Array.of(0,0,0,0x3c00),1,1,RGBAFormat,HalfFloatType)
nothing.minFilter=nothing.magFilter=LinearFilter
nothing.needsUpdate=true
const veil=texture(nothing)
export function setVeil(picture=null){veil.value=picture??nothing}
export const veiled=(rgb,uv)=>{
  const before=veil.sample(uv).level(0)
  return rgb.mul(before.a).add(before.rgb)
}
// The same for a place in the open sky. The picture may be smaller than the
// screen, and it ends at whatever stands before the sky. So beside a twig the
// mean of the cells around would let half of the bare sky through: the one of
// them that hides the most tells it.
export const veiledSky=(rgb,uv)=>Fn(()=>{
  const size=vec2(textureSize(veil,0)).toVar(),corner=uv.mul(size).sub(.5).floor().toVar(),before=veil.sample(corner.add(.5).div(size)).level(0).toVar()
  for(const [x,y] of [[1,0],[0,1],[1,1]]){
    const next=veil.sample(corner.add(vec2(x+.5,y+.5)).div(size)).level(0).toVar()
    If(next.a.lessThan(before.a),()=>{before.assign(next)})
  }
  return rgb.mul(before.a).add(before.rgb)
})()
