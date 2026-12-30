import {Vector4} from "../../three/build/three.webgpu.js"
import {dot,positionWorld,vec3,vec4} from "../../three/build/three.tsl.js"
import {perRender} from '../render/per-render.js'

// The light of the sun before anything stands in its way, for whoever puts a
// shadow on it: multiply sun.colorNode ?? sunLight(sun). By itself it is the
// colour of the light, the same everywhere. A physical sky lets it grow with
// height: there is less air over a peak and its horizon lies lower, so it
// stays in red light for minutes after the sun has set in the valley.
const heights=[0,.5,1.5,3,6]
const lights=new WeakMap()

function lightOf(sun){
  let own=lights.get(sun)
  if(own)return own
  const climb=[0,1,2].map(()=>perRender(new Vector4()))
  let datum=0
  const flat=perRender(new Vector4()).onRenderUpdate(()=>{
    const {r,g,b}=sun.color,k=sun.intensity
    flat.value.set(r*k,g*k,b*k,datum)
  })
  const steps=heights.slice(1).map((h,i)=>h-heights[i])
  const part=positionWorld.y.mul(.001).sub(flat.w).toVec4().sub(vec4(...heights.slice(0,4))).clamp(vec4(0),vec4(...steps))
  own={
    node:flat.xyz.add(vec3(...climb.map(rate=>dot(part,rate)))),
    // "light" gives the three colours at a height in kilometres over the
    // datum, which is in metres. Nothing makes it the same everywhere again.
    rise(light=null,metres=0){
      datum=metres*.001
      if(!light){for(const v of climb)v.value.set(0,0,0,0);return}
      const at=heights.map(h=>[...light(h)])
      climb.forEach((v,c)=>v.value.fromArray(steps.map((d,i)=>(at[i+1][c]-at[i][c])/d)))
    }
  }
  lights.set(sun,own)
  return own
}

export const sunLight=sun=>lightOf(sun).node
export const sunRise=(sun,light,metres)=>lightOf(sun).rise(light,metres)
