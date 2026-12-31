import { H, sky, skyline } from "./alps.ts";
const D=Math.PI/180,T0=109.6,DAY=86400/492.5490947;
for(const [nom,a,o] of [["Cervin",45.9766,7.6571],["Mont Blanc",45.8329,6.8641],["Grandes Jorasses",45.8683,6.9873]] as const){const h=H(a,o);console.log(nom);
 for(let k=16.085;k<16.106;k+=.0035){const t=T0+k*DAY,m0=sky("moon",a,o,h,t),s=sky("sun",a,o,h,t);const L:any[]=[];
  // (the summit up to 2.5° left of the Moon: the crescent beside it, clear of the ridge)
  for(const side of [0,1.5,3])for(let d=3500;d<10000;d+=100){const A=m0.az-side;const la=a-d*Math.cos(A*D)/111200,lo=o-d*Math.sin(A*D)/(111320*Math.cos(a*D));const g=H(la,lo);if(!Number.isFinite(g))break;const eye=g+10,m=sky("moon",la,lo,eye,t);const top=Math.atan2(h-eye-d*d/2/6371000*.87,d)/D;const sk=skyline(la,lo,eye,A);if(Math.abs(sk[1]!-d)>300)continue;const cr=skyline(la,lo,eye,m.az);L.push({side,d,la:+la.toFixed(4),lo:+lo.toFixed(4),g:Math.round(g),lune:+m.el.toFixed(1),az:+m.az.toFixed(1),dessusCrete:+(m.el-cr[0]!).toFixed(2),dessusSommet:+(m.el-top).toFixed(2),w:Math.abs(m.el-top-1.6)+Math.max(0,1.2-(m.el-cr[0]!))*3});}
  L.sort((x,y)=>x.w-y.w);const b=L[0];if(b&&b.w<1)console.log(` j${k.toFixed(4)} Soleil ${s.el.toFixed(1)}`,JSON.stringify(b));}}
