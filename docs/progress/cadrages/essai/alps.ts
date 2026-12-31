const R="/Users/olivierveinand/Documents/black-hole-gpu-carte-zoom/src";
const { ourState } = await import(`${R}/system/our-side.ts`);
const { fromBodyFixed, bodyFixedOf, figureUp } = await import(`${R}/system/our-surface.ts`);
const T0=109.6, DAY=86400/492.5490947, D=Math.PI/180;
const Z=12,N=2**Z, tiles=new Map<string,Buffer>();
const raw=(x:number,y:number)=>{const k=`${x}-${y}`; if(!tiles.has(k)){const p=Bun.spawnSync(["ffmpeg","-v","error","-i",`${import.meta.dir}/dem/${Z}-${x}-${y}.png`,"-f","rawvideo","-pix_fmt","rgb24","-"]); tiles.set(k,p.stdout as Buffer);} return tiles.get(k)!;};
export const H=(la:number,lo:number)=>{const X=(lo+180)/360*N,Y=(1-Math.asinh(Math.tan(la*D))/Math.PI)/2*N; const b=raw(Math.floor(X),Math.floor(Y)); const i=(Math.floor((Y%1)*256)*256+Math.floor((X%1)*256))*3; return b.length>i+2? b[i]!*256+b[i+1]!+b[i+2]!/256-32768 : NaN;};
export const sky=(body:string,la:number,lo:number,h:number,t:number)=>{const X=fromBodyFixed("earth",bodyFixedOf("earth",la,lo,h),t),up=figureUp("earth",X,t); const X2=fromBodyFixed("earth",bodyFixedOf("earth",la+0.01,lo,h),t); const P=ourState(body,t).pos; const u=(a:number[])=>{const l=Math.hypot(...a);return a.map(v=>v/l)}; const d=u([0,1,2].map(i=>P[i]-X[i])); const dot=(a:number[],b:number[])=>a[0]!*b[0]!+a[1]!*b[1]!+a[2]!*b[2]!; let n=[0,1,2].map(i=>X2[i]-X[i]); const k=dot(n,up); n=u(n.map((v,i)=>v-k*up[i])); const e=[n[1]!*up[2]-n[2]!*up[1],n[2]!*up[0]-n[0]!*up[2],n[0]!*up[1]-n[1]!*up[0]]; return {el:Math.asin(dot(d,up))/D, az:(Math.atan2(dot(d,e),dot(d,n))/D+360)%360, d};};
// the skyline's height [°] from (la, lo, eye m) towards az, and how far
export const skyline=(la:number,lo:number,eye:number,az:number)=>{let best=-9,at=0;for(let s=150;s<34000;s+=25){const a=la+s*Math.cos(az*D)/111200,o=lo+s*Math.sin(az*D)/(111320*Math.cos(la*D));const h=H(a,o);if(!Number.isFinite(h))break;const e=Math.atan2(h-eye-s*s/2/6371000*0.87,s)/D;if(e>best){best=e;at=s;}}return[best,at];};
if(import.meta.main){
  const la=45.89,lo=7.078; console.log("sol",H(la,lo));
  for(let k=16.04;k<16.16;k+=0.005){const t=T0+k*DAY;const m=sky("moon",la,lo,2500,t),s=sky("sun",la,lo,2500,t);const pe=Math.acos(m.d[0]!*s.d[0]!+m.d[1]!*s.d[1]!+m.d[2]!*s.d[2]!)/D;const sk=skyline(la,lo,H(la,lo)+500,m.az);console.log(k.toFixed(3),"lune",m.el.toFixed(2),m.az.toFixed(1),"soleil",s.el.toFixed(1),s.az.toFixed(1),"élongation",pe.toFixed(1),"crête",sk.map(v=>v!.toFixed(1)).join(" à "));}
}
