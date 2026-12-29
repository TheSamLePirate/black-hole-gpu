const ease=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)},lerp=(a,b,t)=>a+(b-a)*t
// How high the white water stands in front, and how high film had it when.
const SEEN=[[0,.1],[.54,.35],[1.04,.46],[1.54,.6],[2.1,.82],[2.6,.93],[3.1,1.07],[3.6,1.17],[4.2,1.22],[4.7,1.2],[6,1.08],[7.5,.98]]
export function whiteTop(t){
  let i=1;while(i<SEEN.length-1&&SEEN[i][0]<t)i++
  const at=k=>SEEN[Math.min(SEEN.length-1,Math.max(0,k))],lean=k=>(at(k+1)[1]-at(k-1)[1])/(at(k+1)[0]-at(k-1)[0])
  const [a,b]=[at(i-1),at(i)],w=b[0]-a[0],s=Math.min(1,Math.max(0,(t-a[0])/w))
  return a[1]*(1+2*s)*(1-s)**2+b[1]*s*s*(3-2*s)+w*(lean(i-1)*s*(1-s)**2-lean(i)*s*s*(1-s))
}
// Where the foot of its front is: it leaps ahead, then runs with the wave.
export const whiteToe=t=>1.02+.88*(1-Math.exp(-t/1.7))
// How long its front is from the foot to the top, how long the top, and how
// long the slope behind that.
export const whiteFront=t=>.2+.38*whiteTop(t),whiteBack=t=>[lerp(.1,.4,ease(0,4,t)),lerp(.35,1.9,ease(0,4,t))]
// What is left of the wave that threw it, behind.
export function behind(x,t){
  const rest=lerp(.8,.6,ease(0,2.4,t)),crest=lerp(.97,.6,ease(0,2.8,t))
  return lerp(rest-.05*ease(-1.5,-3,x),crest,Math.exp(-(((x-.05*t)/.7)**2)))
}
// The skin of it all, from `reach` behind to `reach` ahead, as points close
// together: [x, y]; and which of them is the foot, and where the lobes begin.
export function whiteSkin(t,reach=3,steps=400){
  const top=whiteTop(t),toe=whiteToe(t),front=whiteFront(t),[long,slope]=whiteBack(t),brow=toe-front,out=[]
  // (Over the hollow between what it threw and itself the wave still stands.)
  const level=x=>{
    const old=behind(Math.min(x,brow),t)*(1-ease(.35,brow+.02,x)*(1-Math.min(1,top/Math.max(behind(brow,t),1e-6)))),new_=top*ease(brow-long-slope,brow-long,x)
    const d=old-new_,soft=.06
    return .5*(old+new_+Math.sqrt(d*d+soft*soft))
  }
  const begin=brow-long-slope,high=level(brow),n1=Math.round(steps*.55),n2=Math.round(steps*.25),n3=steps-n1-n2
  for(let i=0;i<n1;i++){const x=lerp(-reach,brow,i/n1);out.push([x,level(x)])}
  // The front: round at its brow, upright at its foot.
  for(let i=0;i<=n2;i++){const w=Math.PI/2*i/n2;out.push([brow+front*Math.sin(w)**.8,high*Math.cos(w)**.8+.02*(1-Math.cos(w))])}
  const foot=out.length-1
  for(let i=1;i<=n3;i++)out.push([lerp(toe,reach,i/n3),lerp(.02,.05,i/n3)])
  return {points:out,foot,begin}
}
// How high the water would stand without the air in it, x heights ahead. (It is
// less wide than what one sees, or it would look out from under it.)
export function column(x,t){
  const toe=whiteToe(t)-.3,top=Math.min(whiteTop(t),.64),wall=.55
  const u=Math.min(1,Math.max(0,(toe-x)/wall)),old=behind(x,t)-.04
  return Math.max(0,Math.min(Math.max(old*(1-ease(.2,toe-.1,x)),top*ease(-1.6,toe-wall,x)),old*(x<.2?1:0)+(x<.2?0:2))*(1-(1-u)**2.4)*(x<toe?1:0))
}
