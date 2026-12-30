// The same directional light can be used by Three, the field, particle
// lighting and smoke. The projection belongs to that light for as long
// as its cloud layer is installed. Keep GPU resources out of userData.
const active=new WeakMap()
export function projectClouds(sun,shadow){
  if(shadow)active.set(sun,shadow)
  else active.delete(sun)
}
export const cloudShadow=sun=>active.get(sun)
// Three's materials have that shade in the colour of the light. A shader that
// takes the sun from the light itself asks here how much of it gets to a
// place: a node, or null without clouds. Ask while the shader is being built.
export const cloudShade=(sun,place)=>active.get(sun)?.at?.(place)??null
