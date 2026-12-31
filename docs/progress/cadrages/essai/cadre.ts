import { H, sky, skyline } from "./alps.ts";
const D=Math.PI/180,T0=109.6,DAY=86400/492.5490947,z=12,n=2**z;
const xy=(la:number,lo:number)=>[(lo+180)/360*n,(1-Math.asinh(Math.tan(la*D))/Math.PI)/2*n];
{const [x0,y0]=xy(46.09,7.55) as number[],[x1,y1]=xy(45.90,7.86) as number[];const u:number[][]=[];for(let x=Math.floor(x0!);x<=x1!;x++)for(let y=Math.floor(y0!);y<=y1!;y++)u.push([x,y]);
await Promise.all(u.map(async([x,y])=>{const f=`${import.meta.dir}/dem/${z}-${x}-${y}.png`;if(await Bun.file(f).exists())return;const r=await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`);if(!r.ok)throw r.status;await Bun.write(f,r);}));}
const top=(la:number,lo:number)=>{let b=[-1,la,lo];for(let i=-24;i<=24;i++)for(let j=-24;j<=24;j++){const a=la+i*.00025,o=lo+j*.00035,h=H(a,o);if(h>b[0]!)b=[h,a,o];}return b;};
for(const [nom,la,lo] of [["Cervin",45.9766,7.6585],["Grandes Jorasses",45.869,6.988],["Mont Blanc",45.8326,6.8652]] as const){
  const [h,a,o]=top(la,lo) as [number,number,number];console.log(`\n${nom}: ${h.toFixed(0)} m, ${a.toFixed(4)}, ${o.toFixed(4)}`);
  for(const day of [15,16])for(let k=day+.055;k<day+.1;k+=.0025){const t=T0+k*DAY;const m0=sky("moon",a,o,h,t),s=sky("sun",a,o,h,t);if(s.el>-3.5||s.el<-9)continue;
    // (the eye on the line summit → away from the Moon, where the summit stands 1.2° under the Moon)
    let best:any=null;for(let d=1500;d<14000;d+=50){const la2=a-d*Math.cos(m0.az*D)/111200,lo2=o-d*Math.sin(m0.az*D)/(111320*Math.cos(a*D));const g=H(la2,lo2);if(!Number.isFinite(g))break;for(const st of [2,60,200,500]){const eye=g+st;const m=sky("moon",la2,lo2,eye,t);const sk=skyline(la2,lo2,eye,m.az);const gap=m.el-sk[0]!;const own=Math.abs(sk[1]!-d)<250;const w=Math.abs(gap-1.3)+(own?0:9)+st/900;if(own&&(!best||w<best.w))best={w,la2,lo2,g,st,d,gap,el:m.el,az:m.az};}}
    if(best&&best.w<1.5)console.log(`  j${k.toFixed(4)} Soleil ${s.el.toFixed(1)}° | œil ${best.la2.toFixed(4)}, ${best.lo2.toFixed(4)} sol ${best.g.toFixed(0)} +${best.st} m, à ${best.d} m | Lune ${best.el.toFixed(1)}° az ${best.az.toFixed(1)}, ${best.gap.toFixed(2)}° au-dessus de la crête`);}
}
