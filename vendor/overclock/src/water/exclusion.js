// Keep the inside of a moving hull dry. Register once, before drawing:
//   const remove = water.exclude(boat,{size:[1,2,4],center:[0,1,0]})
//   remove()   // when the boat leaves
//
// Full dimensions and centre in the Object3D's local x,y,z axes. Fit the
// interior above the keel: an oversized box cuts holes around the hull.
// For curved sides give inside instead of size, a function building a TSL
// boolean from a local vec3 node. Optional materials: extra NodeMaterials
// with maskNode support, e.g. a game's own airborne spray.
//
// Each exclusion adds a shader test. Adding/removing rebuilds shaders,
// moving the boat only updates one shared inverse. Visual only: no change
// to wakes (follow), water levels, buoyancy or underwater camera effects.
import {Matrix4} from "../../three/build/three.webgpu.js"
import {positionWorld,uniform,vec3,vec4} from "../../three/build/three.tsl.js"

function box(size,center=[0,0,0]){
  const xyz=v=>Array.isArray(v)&&v.length===3&&[v[0],v[1],v[2]].every(Number.isFinite)
  if(!xyz(size)||size.some(s=>s<=0)||!xyz(center))throw RangeError('water.exclude: give positive size and optional center as [x,y,z]')
  const mid=vec3(...center),half=vec3(...size.map(s=>s/2))
  return p=>p.sub(mid).abs().lessThan(half).all()
}

export function waterExclusions({surface,wet,clumps,spray,crowns,underside}){
  const active=new Set(),original=new Map()
  // Preserve each material's existing test, even when several hulls share
  // a spray material and disappear in a different order.
  function refresh(material){
    let dry=null
    for(const cut of active){
      const test=cut.get(material)
      if(test)dry=dry?dry.or(test):test
    }
    if(material===wet?.material){wet.setDry(dry);return}
    const surfaceTest=material===surface.material,key=surfaceTest?'dryNode':'maskNode'
    if(!original.has(material))original.set(material,material[key])
    const base=original.get(material)
    if(!dry){material[key]=base;original.delete(material)}
    else if(surfaceTest)material.dryNode=base.or(dry)
    else material.maskNode=base?base.and(dry.not()):dry.not()
    material.needsUpdate=true
  }
  function exclude(object,{size,center,inside,materials=[]}={}){
    if(!object?.isObject3D)throw TypeError('water.exclude: expected an Object3D')
    if(inside===undefined)inside=box(size,center)
    else if(typeof inside!=='function'||size!==undefined||center!==undefined)throw TypeError('water.exclude: give either a box or an inside function')
    if(!Array.isArray(materials)||materials.some(m=>!m?.isNodeMaterial||m.fragmentNode))throw TypeError('water.exclude: extra materials must support maskNode')
    const inverse=uniform(new Matrix4()).onFrameUpdate(()=>{
      object.updateWorldMatrix(true,false)
      inverse.value.copy(object.matrixWorld).invert()
    })
    const test=world=>{
      const p=inverse.mul(vec4(world,1)).toVar(),hit=inside(p.xyz)
      if(!hit?.isNode)throw TypeError('water.exclude: inside must return a TSL boolean node')
      // Three inverts a singular transform (e.g. scale zero) to all zeroes.
      return p.w.greaterThan(0).and(hit)
    }
    // surface.js overrides positionWorld with the displaced water. The
    // film and whitewater overlays reconstruct their own world positions.
    const dry=test(positionWorld),cut=new Map()
    for(const m of [surface.material,crowns.material,underside.material,spray?.material,...materials])if(m)cut.set(m,dry)
    if(wet)cut.set(wet.material,test(wet.at))
    cut.set(clumps.material,test(clumps.at))
    active.add(cut)
    for(const m of cut.keys())refresh(m)
    return ()=>{
      if(!active.delete(cut))return
      for(const m of cut.keys())refresh(m)
      cut.clear()
    }
  }
  function dispose(){
    if(!active.size)return
    for(const cut of active)cut.clear()
    active.clear()
    for(const m of original.keys())refresh(m)
    if(wet)wet.setDry(null)
  }
  return {exclude,dispose}
}
