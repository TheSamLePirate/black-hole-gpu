const R="/Users/olivierveinand/Documents/black-hole-gpu-carte-zoom/src";const {millerTrains,millerWaves}=await import(`${R}/terrain.ts`);
const mR=8282e3,t=109.6*492.5490947,D=Math.PI/180;
const q=(la:number,lo:number)=>[Math.cos(la*D)*Math.cos(lo*D),Math.cos(la*D)*Math.sin(lo*D),Math.sin(la*D)];
for(const [n,la0,lo0,i,az] of [["contre",-18,124.45,0,68],["cote",32,194.5,2,264],["face",40,156.7,2,246]] as const)for(const want of [3200,4500]){
 let b:any=null;for(let x=-9000;x<9000;x+=20){const la=la0+x*Math.cos(az*D)/(mR*D),lo=lo0+x*Math.sin(az*D)/(mR*D*Math.cos(la0*D));const w=millerTrains(q(la,lo),t,mR)[i];const e=Math.abs(w.s-want);if(!b||e<b.e)b={e,la:+la.toFixed(4),lo:+lo.toFixed(4),amp:Math.round(w.amp),h:+millerWaves(q(la,lo),t,mR).toFixed(1)};}console.log(n,want,JSON.stringify(b));}
