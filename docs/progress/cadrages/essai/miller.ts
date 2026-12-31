const R="/Users/olivierveinand/Documents/black-hole-gpu-carte-zoom/src";
const { millerTrains, millerWaves } = await import(`${R}/terrain.ts`);
const { planetFrame } = await import(process.argv[2]!);
const F=planetFrame("miller",109.6,0.998,1e8), mR=F.R*F.mPerM, t=109.6*492.5490947, D=Math.PI/180;
console.log("rayon",(mR/1e3).toFixed(0),"km; tSec",t.toFixed(0));
const dot=(a:number[],b:number[])=>a[0]!*b[0]!+a[1]!*b[1]!+a[2]!*b[2]!;
const out:any[]=[];
for(let la=-60;la<=60;la+=1)for(let lo=100;lo<=260;lo+=0.05){
  const q=[Math.cos(la*D)*Math.cos(lo*D),Math.cos(la*D)*Math.sin(lo*D),Math.sin(la*D)];
  const el=Math.asin(-q[0]!)/D; if(el<8||el>70)continue;                 // Gargantua's height (towards −x)
  const T=millerTrains(q,t,mR); 
  for(let i=0;i<3;i++){const w=T[i]!; const c=Math.hypot(...[0,1,2].map(k=>w.way[k]!-dot(w.way,q)*q[k]!)); const ds=w.s/1; if(!(w.s>5500&&w.s<8500)||w.amp<820)continue;
    if(millerWaves(q,t,mR)>2)continue;
    const east=[-Math.sin(lo*D),Math.cos(lo*D),0],north=[-Math.sin(la*D)*Math.cos(lo*D),-Math.sin(la*D)*Math.sin(lo*D),Math.cos(la*D)];
    const az=(v:number[])=>(Math.atan2(dot(v,east),dot(v,north))/D+360)%360;
    const wall=az(w.way.map((x:number)=>-x)), hole=az([-1,0,0]); let dA=((hole-wall+540)%360)-180;
    out.push({la,lo:+lo.toFixed(2),i,dist:Math.round(ds/c),amp:Math.round(w.amp),c:+c.toFixed(2),wall:Math.round(wall),hole:Math.round(hole),dA:Math.round(dA),el:Math.round(el)});}
}
console.log(out.length);
for(const [a,b] of [[0,12],[20,35],[45,70],[100,140]] as const){console.log(`écart mur–Gargantua ${a}–${b}°`);out.filter(o=>Math.abs(o.dA)>=a&&Math.abs(o.dA)<=b&&o.c>.8).sort((x,y)=>y.amp-x.amp).slice(0,5).forEach(o=>console.log("  ",JSON.stringify(o)));}
