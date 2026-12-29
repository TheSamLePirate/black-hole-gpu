// How far the wind has blown over the water that one stands by, metres. The same wind raises
// ripples on a pond, waves of a hand's height on a small lake and such of half a metre on one of
// some kilometres; windSea (wind-waves.js) says which. Of a lake it is two thirds of the mean way
// across it along the wind: so a long narrow lake is rough when it blows along it and calm when it
// blows across. A river has SHORT.
//
//   const stretch = openWater(plan.bodies)
//   stretch(x, z, [wx, wz])      of what is near x z: the nearest counts most, and the larger one of
//                                two; it goes over from the one to the other as one walks
//
// For looks only: what a game agrees on is a level lake (shared.js).
export const SHORT=60
const MANY=48,WAYS=16,APART=8
const nearest=(list,x,z)=>{let least=Infinity;for(const p of list){const d=(p[0]-x)**2+(p[1]-z)**2;if(d<least)least=d};return Math.sqrt(least)}
function lake({box:[x0,z0,x1,z1],holds}){
  const step=Math.max(x1-x0,z1-z0)/MANY,wet=[]
  for(let z=z0+step/2;z<z1;z+=step)for(let x=x0+step/2;x<x1;x+=step)if(holds(x,z,x,z))wet.push([x,z])
  // (So narrow that none of these places lies in it: half of what is around it.)
  const area=wet.length?wet.length*step*step:.5*(x1-x0)*(z1-z0)
  if(!wet.length)wet.push([(x0+x1)/2,(z0+z1)/2])
  // How wide it is as the wind sees it that blows each of these ways.
  const widths=Array.from({length:WAYS},(_,k)=>{
    const a=k*Math.PI/WAYS,c=Math.cos(a),s=Math.sin(a);let least=Infinity,most=-Infinity
    for(const [x,z] of wet){const d=z*c-x*s;if(d<least)least=d;if(d>most)most=d}
    return most-least+step
  })
  return {area,
    away:(x,z)=>holds(x,z,x,z)?0:Math.max(0,nearest(wet,x,z)-.6*step),
    over([x,z]){
      const at=((Math.atan2(z,x)/Math.PI*WAYS)%WAYS+WAYS)%WAYS,k=Math.floor(at),part=at-k
      return Math.max(1,2/3*area/(widths[k%WAYS]*(1-part)+widths[(k+1)%WAYS]*part))
    }}
}
function river({course:c,width}){
  const way=[];let last=null
  for(let k=0;k<c.n;k++)if(!last||k===c.n-1||Math.hypot(c.x[k]-last[0],c.z[k]-last[1])>=APART)way.push(last=[c.x[k],c.z[k]])
  // (What one sees of it is a good way up and down.)
  return {area:(8*width)**2,away:(x,z)=>Math.max(0,nearest(way,x,z)-width/2),over:()=>SHORT}
}
export function openWater(bodies){
  const all=bodies.flatMap(b=>b.type==='lake'?[lake(b)]:b.type==='river'&&b.course?[river(b)]:[])
  let was=null
  return (x,z,wind)=>{
    if(!all.length)return SHORT
    const way=Math.atan2(wind[1],wind[0])
    if(was&&(x-was.x)**2+(z-was.z)**2<1&&Math.abs(way-was.way)<.02)return was.far
    let sum=0,whole=0
    for(const b of all){const w=b.area/(b.away(x,z)+3)**4;sum+=w*Math.log(b.over(wind));whole+=w}
    was={x,z,way,far:Math.exp(sum/whole)}
    return was.far
  }
}
