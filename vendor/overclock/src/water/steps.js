// The bed of a steep river. One that drops more than some three metres in a
// hundred does not slide down a slope: its stones pile up into steps, and the
// water plunges from one to the next, the closer together the steeper it is
// (Montgomery and Buffington 1997, Chin 1999). The ground of a game is mostly
// a smooth slope there, and smooth water down a slope looks wrong at once.
// So the water runs over steps that nobody sees: low enough to stay under it
// everywhere, high enough that it breaks over them.
//
//   const steps = riverSteps(course)       null for a river that is not steep
//   steps(s, off, deep)                    metres its bed is raised there
//
// Whole numbers decide where they are, so every machine has the same.
import {courseAt} from './course.js'

const smooth=(a,b,v)=>{const t=Math.min(1,Math.max(0,(v-a)/(b-a)));return t*t*(3-2*t)}
const hash=(a,b,c)=>{
  let h=Math.imul(a,0x27d4eb2d)^Math.imul(b,0x165667b1)^Math.imul(c+7,0x9e3779b1)
  h=Math.imul(h^h>>>15,0x85ebca6b);h=Math.imul(h^h>>>13,0xc2b2ae35)
  return ((h^h>>>16)>>>0)/4294967296
}
// How much of its depth a step may take, and the least and most metres
// between two of them.
const HIGH=.6,NEAREST=2.6,FARTHEST=14,GENTLE=.022,STEEP=.065
export function riverSteps(c,{seed=1}={}){
  const lips=[],total=c.s[c.n-1]
  for(let s=0;s<total;){
    const fall=courseAt(c,c.fall,s),deep=1.5*courseAt(c,c.depth,s),high=smooth(GENTLE,STEEP,fall)
    if(!(high>0)){s+=c.step;continue}
    // (As far apart as it takes to lose the height of one.)
    const long=Math.min(FARTHEST,Math.max(NEAREST,1.15*HIGH*deep/fall))
    lips.push({s,long,high});s+=long*(.7+.6*hash(lips.length,seed,3))
  }
  if(!lips.length)return null
  return (s,off,deep)=>{
    let lo=0,hi=lips.length
    while(lo<hi){const m=lo+hi>>1;if(lips[m].s<=s)lo=m+1;else hi=m}
    let top=0
    for(let k=Math.max(0,lo-2);k<Math.min(lips.length,lo+2);k++){
      const p=lips[k]
      if(s<p.s-1.2*p.long||s>p.s+.7*p.long)continue
      // Not straight across: each a few boulders wide, a little up or down
      // the river from the next, with gaps through which it runs in tongues.
      const band=off/Math.max(1.3*p.long,2.5),i=Math.floor(band),f=band-i,u=f*f*(3-2*f)
      const of=n=>hash(k,i,n+seed)*(1-u)+hash(k,i+1,n+seed)*u
      const t=(s-p.s)/p.long-.9*(of(11)-.5)
      if(t<=-.72||t>=.17)continue
      top=Math.max(top,(t<-.05?smooth(-.72,-.05,t):1-smooth(.01,.17,t))*p.high*(.2+.8*smooth(.22,.6,of(12))))
    }
    return HIGH*deep*top
  }
}
