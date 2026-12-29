// The noise of the shaders (`gnoise` in flow-wgsl.js) in plain numbers, rounded as
// they round it: for whatever the picture and all players have to agree on.
const f=Math.fround,part=v=>f(v-Math.floor(v)),ROUND=f(6.2831853),mix=(a,b,t)=>a+(b-a)*t

function hash21(x,y){
  let a=part(f(x*f(.1031))),b=part(f(y*f(.1030))),c=part(f(x*f(.0973)))
  const d=f(f(f(a*f(b+f(33.33)))+f(b*f(c+f(33.33))))+f(c*f(a+f(33.33))))
  a=f(a+d);b=f(b+d);c=f(c+d)
  return part(f(f(a+b)*c))
}
export function gnoise(x,y){
  const i=Math.floor(x),j=Math.floor(y),p=x-i,q=y-j,u=p*p*p*(p*(p*6-15)+10),v=q*q*q*(q*(q*6-15)+10)
  const d=(a,b)=>{const t=f(hash21(i+a,j+b)*ROUND);return Math.cos(t)*(p-a)+Math.sin(t)*(q-b)}
  return 1.5*mix(mix(d(0,0),d(1,0),u),mix(d(0,1),d(1,1),u),v)
}

// A wave's number says which one it is: it is counted from the start of the clock on,
// so many of them and then anew. (Not just when it starts, for some of them were on
// their way before.) u: any number of a wave; what `lap` says goes off from it.
export const NUMBERS=4096,EARLY=64
export const lap=u=>NUMBERS*Math.floor((u+EARLY)/NUMBERS)
