// Uniforms with one value a render, for anything a light, the fog or
// another scene-wide node hands to materials it did not build.
//
// Three r180 keeps uniform() and uniformArray() in the per-object group:
// one buffer an object, written only when NodeMaterialObserver.needsRefresh
// says so. For a material without node properties that is the first object
// of each program a render and, after that, only objects whose own
// material or transform changed. The others keep the value they were
// built with: a volume origin, a slot table or a switch set later never
// reaches them. The per-render group is one buffer a program, written by
// that first object, so it is always current (and one write, not one an object).
//
// Not for compute nodes: a compute that runs before the frame's first
// render sees the last render's id and skips the group.
import {uniform,uniformArray,renderGroup} from "../../three/build/three.tsl.js"
import {previousNodeFrameId} from './three-adapter.js'

export const perRender=(...a)=>uniform(...a).setGroup(renderGroup)
export const perRenderArray=(values,type)=>uniformArray(values,type).setGroup(renderGroup)

// One previous sample per camera, no matter how many render passes or
// materials use it in the frame. Reuse the two vectors after first sight.
// A newly visible view has no earlier sample to reproject.
export function previousFrame(initial,read){
  const views=new WeakMap()
  return perRender(initial.clone()).onRenderUpdate(frame=>{
    let pair=views.get(frame.camera)
    if(!pair){
      pair={before:initial.clone(),current:initial.clone(),id:null}
      views.set(frame.camera,pair)
    }
    if(pair.id!==frame.frameId){
      pair.before.copy(pair.current)
      read(pair.current,frame)
      if(pair.id!==previousNodeFrameId(frame))pair.before.copy(pair.current)
      pair.id=frame.frameId
    }
    return pair.before
  })
}
