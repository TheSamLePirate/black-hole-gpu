// The middling waves of the open sea, from a dozen metres long to some fifty.
//
// Near a beach a few dozen waves are enough (sea.js): one counts the crests as they come in.
// Out where it is deep one sees miles of them, and so few weave long even folds, like cloth.
// So there only the longest of them stay, and the others give way to hundreds of waves on a
// tile, summed by the same Fourier transform that makes the short ones (wind-waves.js): hills
// and hollows of every size, no two alike. Together they are as high as before.
//
// The short waves are for looks only. These are not: a boat rides on them, and all players
// have to see it ride alike. So each of them follows from the seed of the sea and from its
// wind, and this file says how they stand at a place and a time, wave by wave, without any
// graphics card: on a server, in a test, for whatever floats.
//
//   const tile = seaTile(state)          state: sea.js `seaState`; null where there are none
//   tile.gains(wind, out)                how high the waves of each band go in such a wind
//   tile.at(x, z, time, gains)           metres above the level at rest
//   tile.at(x, z, time, gains, more)     and in `more`: slope [x, z], velocity [x, z]
//   tile.start()                         what the card begins with, four numbers a wave
//
// A tile laid down again and again would show. So the sea is cut into patches about as wide
// as it is, and each takes its waves from another place of it (`ww_patches` in
// wind-waves-wgsl.js; the same here, number for number).
import {BLOWS} from './sea-winds.js'

const G=9.81,TURN=2*Math.PI

// The spectrum of waves that a wind raises over `fetch` metres of water
// (JONSWAP, Hasselmann et al. 1973): variance per rad/s.
export function windSpectrum(speed,fetch){
  if(!(speed>.1))return {peak:Infinity,density:()=>0,spread:()=>1}
  // (A sea does not grow without end: the fully grown one of that wind.)
  const f=Math.min(fetch,1.9e4*speed*speed/G),peak=22*Math.cbrt(G*G/(speed*f)),alpha=.076*(speed*speed/(f*G))**.22
  return {peak,
    density(w){
      if(w<=0)return 0
      const s=w<=peak?.07:.09,r=Math.exp(-((w-peak)**2)/(2*s*s*peak*peak))
      return alpha*G*G/w**5*Math.exp(-1.25*(peak/w)**4)*3.3**r
    },
    // Sharpness of the directions, for cos(angle/2)^(2 spread).
    spread:w=>Math.max(1.2,w<peak?11*(w/peak)**5:11*(w/peak)**-2.5)}
}

// Its width in metres and its cells; the lengths of its waves, metres: from the first on
// they are few and few more, from the second on they are all here; and the shortest.
// bands: that many, each with a height of its own for every wind.
export const TILE=Object.freeze({size:241.3,cells:256,longest:60,whole:40,shortest:12,bands:8})
// Metres of water at rest over which the sea is deep enough for them: from here on they
// come, and from there on they are all there.
export const DEEP=Object.freeze([12,24])
const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t)
// How much of them there is over so much water: what they are high for against the open sea.
export const deepShare=h=>ease((h-DEEP[0])/(DEEP[1]-DEEP[0]))
// How much of the energy of waves of that length is theirs there.
export const deepPart=length=>length<TILE.shortest?0:1-ease((length-TILE.whole)/(TILE.longest-TILE.whole))
// The band of a wave by how often it fits into the tile.
const FIRST=TILE.size/TILE.longest,STEP=Math.log(TILE.longest/TILE.shortest)/TILE.bands
export const bandOf=n=>Math.min(TILE.bands-1,Math.max(0,Math.floor(Math.log(n/FIRST)/STEP)))
// For the card: ln(n) of the first one, and one over the step.
export const BANDS=Object.freeze([Math.log(FIRST),1/STEP])

function random(seed){
  let s=(seed>>>0)||1
  return()=>{s=s+0x6d2b79f5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/2**32}
}

// How much of what a wind raises is in each band: variance, metres squared.
function energies(spectrum,out=new Float64Array(TILE.bands)){
  const steps=64
  for(let b=0;b<TILE.bands;b++){
    const from=Math.sqrt(TURN*G/(TILE.longest*Math.exp(-b*STEP))),to=Math.sqrt(TURN*G/(TILE.longest*Math.exp(-(b+1)*STEP)))
    let sum=0
    for(let i=0;i<steps;i++){const w=from+(i+.5)/steps*(to-from);sum+=spectrum.density(w)*deepPart(TURN*G/(w*w))}
    out[b]=sum*(to-from)/steps
  }
  return out
}
// Whether a sea of such winds has any of them worth the name: from a hand's breadth on.
export const raisesTile=(most,fetch)=>4*Math.sqrt(energies(windSpectrum(most,fetch)).reduce((a,e)=>a+e,0))>.08

// All that never changes about the tile of a sea, once for each.
const made=new WeakMap()
export function seaTile(state){
  if(!state.tile)return null
  let t=made.get(state)
  if(!t)made.set(state,t=make(state))
  return t
}
function make(state){
  const {size,cells:N,bands}=TILE,step=TURN/size,R=Math.floor(size/TILE.shortest),{usual,most}=state.winds,fetch=state.fetch
  const strongest=windSpectrum(most,fetch),speed=Math.hypot(...state.wind)||1,dir=state.wind.map(v=>v/speed)
  // They run as far to the sides as in all the winds that raise them.
  const winds=[most,.75*most,Math.max(usual,.4*most)].map(u=>windSpectrum(u,fetch))
  const spread=w=>{let a=0,b=1e-30;for(const s of winds){const e=s.density(w);a+=e*s.spread(w);b+=e}return a/b}
  // Every wave of the lattice: how high it is, as a complex number, its turn by chance.
  const side=2*R+1,re=new Float64Array(side*side),im=new Float64Array(side*side),dice=random(state.seed*6007+29),found=new Float64Array(bands)
  const cell=(i,j)=>(j+R)*side+i+R,known=new Map()
  for(let j=-R;j<=R;j++)for(let i=-R;i<=R;i++){
    const turn=TURN*dice(),n2=i*i+j*j,n=Math.sqrt(n2),length=size/n,part=n2?deepPart(length):0
    if(!(part>0))continue
    let o=known.get(n2)
    if(!o){
      const w=Math.sqrt(G*step*n),s=spread(w);let all=0
      for(let a=0;a<64;a++)all+=Math.abs(Math.cos(a/64*Math.PI))**(2*s)*TURN/64
      known.set(n2,o={s,much:strongest.density(w)*part*w/(2*n*n*all)})
    }
    // (cos of half the angle between it and the wind.)
    const along=(i*dir[0]+j*dir[1])/n,much=o.much*Math.max(0,.5*(1+along))**o.s,c=cell(i,j)
    found[bandOf(n)]+=much;re[c]=Math.sqrt(much)*Math.cos(turn);im[c]=Math.sqrt(much)*Math.sin(turn)
  }
  const energy=energies(strongest)
  for(let j=-R;j<=R;j++)for(let i=-R;i<=R;i++){
    const c=cell(i,j);if(!re[c]&&!im[c])continue
    const b=bandOf(Math.sqrt(i*i+j*j)),f=Math.sqrt(.5*energy[b]/found[b]);re[c]*=f;im[c]*=f
  }
  // What each wind makes of the bands, against the strongest, and of all of them together.
  const table=new Float32Array((BLOWS+1)*bands).fill(1),rises=new Float32Array(BLOWS+1).fill(1),whole=energy.reduce((a,e)=>a+e,0)
  for(let i=0;i<BLOWS;i++){
    const e=energies(windSpectrum(most*i/BLOWS,fetch))
    for(let b=0;b<bands;b++)table[i*bands+b]=Math.sqrt(e[b]/Math.max(energy[b],1e-30))
    rises[i]=Math.sqrt(e.reduce((a,v)=>a+v,0)/whole)
  }
  // One half of the lattice is enough, for the other one runs against it: [i, j] and [-i, -j]
  // are one wave each way. And [i, j] and [-i, j] are worked out together: row by row of j,
  // two waves at a time, for they share what costs most.
  const rows=new Int32Array(R+2),list=[],beat=TURN/600
  const wave=(i,j)=>{const c=cell(i,j),d=cell(-i,-j);return {i,j,a:[re[c],im[c]],b:[re[d],im[d]],any:!!(re[c]||im[c]||re[d]||im[d])}},nobody={a:[0,0],b:[0,0]}
  for(let j=0;j<=R;j++){
    rows[j]=list.length
    for(let i=j?0:1;i<=R;i++){
      const one=wave(i,j),two=i&&j?wave(-i,j):nobody;if(!one.any&&!two.any)continue
      const n=Math.sqrt(i*i+j*j),k=step*n
      // (All frequencies are whole turns in ten minutes, as on the card.)
      list.push({i,j,n,k,omega:Math.round(Math.sqrt(G*k*(1+(k/370)**2))/beat)*beat,band:bandOf(n),one,two})
    }
  }
  rows[R+1]=list.length
  const M=list.length,I=Int32Array.from(list,m=>m.i),B=Uint8Array.from(list,m=>m.band),of=f=>Float64Array.from(list,f)
  const over=of(m=>1/m.n),side_=of(m=>m.i/m.n),omega=of(m=>m.omega),amps=['one','two'].flatMap(w=>['a','b'].flatMap(h=>[0,1].map(c=>of(m=>2*m[w][h][c]))))
  // How they stand at the last few times that somebody asked for, turned that far, and how
  // high they go there. h: their height, v: how fast the water runs in them, along each:
  // both as [real, imaginary] of the one and of the other.
  const four=()=>Array.from({length:4},()=>new Float64Array(M))
  const times=Array.from({length:4},()=>({time:NaN,h:four(),v:four()})),blown={at:null,time:NaN,gains:new Float64Array(bands).fill(NaN),h:four()}
  let next=0
  function turned(time){
    for(const o of times)if(o.time===time)return o
    const o=times[next=(next+1)%times.length],t=((time%600)+600)%600
    o.time=time
    for(let m=0;m<M;m++){
      const p=omega[m]*t,c=Math.cos(p),s=Math.sin(p),w=omega[m]
      for(let q=0;q<2;q++){
        const ar=amps[4*q][m],ai=amps[4*q+1][m],br=amps[4*q+2][m],bi=amps[4*q+3][m]
        const xr=ar*c+ai*s,xi=ai*c-ar*s,yr=br*c+bi*s,yi=br*s-bi*c
        o.h[2*q][m]=xr+yr;o.h[2*q+1][m]=xi+yi;o.v[2*q][m]=w*(xr-yr);o.v[2*q+1][m]=w*(xi-yi)
      }
    }
    return o
  }
  // (Where it blows alike all who ask at a time ask for the same.)
  function stand(time,gains){
    let same=blown.time===time
    for(let b=0;same&&b<bands;b++)same=blown.gains[b]===gains[b]
    if(same)return
    const {h}=turned(time)
    for(let q=0;q<4;q++){const from=h[q],to=blown.h[q];for(let m=0;m<M;m++)to[m]=from[m]*gains[B[m]]}
    blown.time=time;for(let b=0;b<bands;b++)blown.gains[b]=gains[b]
  }
  const CX=new Float64Array(R+1),SX=new Float64Array(R+1),CZ=new Float64Array(R+1),SZ=new Float64Array(R+1)
  // How often each turned to a place of the tile (in turns).
  function powers(u,v){
    const cx=Math.cos(TURN*u),sx=Math.sin(TURN*u),cz=Math.cos(TURN*v),sz=Math.sin(TURN*v)
    CX[0]=1;SX[0]=0;CZ[0]=1;SZ[0]=0
    for(let i=1;i<=R;i++){
      CX[i]=CX[i-1]*cx-SX[i-1]*sx;SX[i]=CX[i-1]*sx+SX[i-1]*cx
      CZ[i]=CZ[i-1]*cz-SZ[i-1]*sz;SZ[i]=CZ[i-1]*sz+SZ[i-1]*cz
    }
  }
  // What they add up to there: how high, how far the water that is here now has moved from
  // where it belongs, against that, and how steep.
  let y=0,lx=0,lz=0,gx=0,gz=0
  function sum(u,v){
    powers(u,v)
    const hr=blown.h[0],hi=blown.h[1],qr=blown.h[2],qi=blown.h[3]
    // (In numbers of its own: what more than one function sees costs four times as much.)
    let high=0,ax=0,az=0,bx=0,bz=0
    for(let j=0,m=0;j<=R;j++){
      const cz=CZ[j],sz=SZ[j]
      let all=0,plain=0
      for(const end=rows[j+1];m<end;m++){
        const i=I[m],cx=CX[i],sx=SX[i],A=cx*cz,D=sx*sz,C=cx*sz,E=sx*cz,er=A-D,ei=C+E,fr=A+D,fi=C-E,r=hr[m],s=hi[m],p=qr[m],q=qi[m]
        const one=r*ei+s*er,two=p*fi+q*fr,apart=one-two,both=one+two
        high+=r*er-s*ei+p*fr-q*fi
        ax-=apart*side_[m];all+=both*over[m];bx-=apart*i;plain+=both
      }
      az-=j*all;bz-=j*plain
    }
    y=high;lx=ax;lz=az;gx=step*bx;gz=step*bz
  }
  const rest=new Float64Array(5)     // how the leaning changes: xx, xz, zz; velocity
  function details(time,u,v,gains){
    powers(u,v)
    const [hr,hi,qr,qi]=blown.h,[vr,vi,wr,wi]=turned(time).v;rest.fill(0)
    for(let j=0,m=0;j<=R;j++)for(const end=rows[j+1];m<end;m++){
      const i=I[m],A=CX[i]*CZ[j],D=SX[i]*SZ[j],C=CX[i]*SZ[j],E=SX[i]*CZ[j],er=A-D,ei=C+E,fr=A+D,fi=C-E,o=over[m],g=gains[B[m]]*o
      const p=(hr[m]*er-hi[m]*ei)*step*o,q=(qr[m]*fr-qi[m]*fi)*step*o,a=(vr[m]*er-vi[m]*ei)*g,b=(wr[m]*fr-wi[m]*fi)*g
      rest[0]-=i*i*(p+q);rest[1]-=i*j*(p-q);rest[2]-=j*j*(p+q);rest[3]+=i*(a-b);rest[4]+=j*(a+b)
    }
  }
  const ones=new Float32Array(bands).fill(1)
  return {
    size,bands,most,energy,table,rises,count:M,height:4*Math.sqrt(whole),
    gains(u,out=new Float32Array(bands)){
      if(!(u<most)){out.fill(1);return out}
      const c=Math.max(0,u/most*BLOWS),i=Math.min(BLOWS-1,Math.floor(c)),p=c-i,a=i*bands
      for(let b=0;b<bands;b++)out[b]=table[a+b]+(table[a+b+bands]-table[a+b])*p
      return out
    },
    // How high all of them together are for such gains, against the strongest wind; and how
    // fast water runs in them, [x, z] metres a second for each metre that they lift it.
    rise(gains=ones){let e=0;for(let b=0;b<bands;b++)e+=gains[b]**2*energy[b];return Math.sqrt(e/whole)},
    runs(gains=ones){
      let e=1e-30,x=0,z=0
      for(const m of list){
        const g=gains[m.band]**2,f=(h,i,j)=>{const a=g*(h[0]**2+h[1]**2);e+=a;x+=a*m.omega*i/m.n;z+=a*m.omega*j/m.n}
        for(const {i,j,a,b,any} of [m.one,m.two])if(any){f(a,i,j);f(b,-i,-j)}
      }
      return [x/e,z/e]
    },
    // How steep they are, mean square, and how tightly the crests of those that run with the
    // others pack the surface (sea.js `packs`), for such gains.
    steep(gains=ones,pushes=()=>1){
      let s=0
      for(const m of list){
        const g=(m.k*gains[m.band])**2,f=(h,x,z)=>s+=2*g*(h[0]**2+h[1]**2)*pushes({x:x/m.n,z:z/m.n},dir)**2
        for(const {i,j,a,b,any} of [m.one,m.two])if(any){f(a,i,j);f(b,-i,-j)}
      }
      return s
    },
    at(x,z,time,gains=ones,more=null){
      stand(time,gains)
      const u=x/size,v=z/size,a=u-.57735027*v,b=1.1547005*v,i=Math.floor(a),j=Math.floor(b),f=a-i,g=b-j,far=f+g>1?1:0
      const w0=far?f+g-1:1-f-g,w1=far?1-g:f,w2=far?1-f:g,top=Math.max(w0,w1,w2)-.17
      const s0=Math.max(w0-top,0),s1=Math.max(w1-top,0),s2=Math.max(w2-top,0),l=Math.sqrt(s0*s0+s1*s1+s2*s2)
      let all=0
      if(more)more.fill(0)
      for(let k=0;k<3;k++){
        const s=(k===0?s0:k===1?s1:s2)/l
        if(!(s>0))continue
        // (Where this patch begins on the tile.)
        const p=(i+(k===0?far:2-k))&1023,q=(j+(k===0?far:k-1))&1023
        let h=Math.imul(p,374761393)+Math.imul(q,668265263)|0
        h=Math.imul(h^h>>>13,1274126177);h^=h>>>16
        const U=u+(h&0xffff)/65536,V=v+(h>>>16)/65536
        // Crests lean together: what stands over this place now?
        let cu=U,cv=V
        for(let n=0;n<2;n++){sum(cu,cv);cu=U-lx/size;cv=V-lz/size}
        sum(cu,cv)
        // (The last little step by how steep it is there.)
        const du=U-lx/size-cu,dv=V-lz/size-cv
        all+=s*(y+(gx*du+gz*dv)*size)
        if(!more)continue
        details(time,cu+du,cv+dv,gains)
        const X=1+rest[0],Z=1+rest[2],XZ=rest[1],fold=Math.max(X*Z-XZ*XZ,.3)
        more[0]+=s*(gx*Z-gz*XZ)/fold;more[1]+=s*(gz*X-gx*XZ)/fold;more[2]+=s*rest[3];more[3]+=s*rest[4]
      }
      return all
    },
    // Four numbers for each cell of the lattice, as `grow` in wind-waves-wgsl.js leaves them:
    // the wave that runs this way, and the one that runs against it.
    start(){
      const out=new Float32Array(4*N*N)
      for(let j=-R;j<=R;j++)for(let i=-R;i<=R;i++){
        const c=cell(i,j),d=cell(-i,-j);if(!re[c]&&!im[c]&&!re[d]&&!im[d])continue
        out.set([re[c],im[c],re[d],-im[d]],4*(((j+N)%N)*N+(i+N)%N))
      }
      return out
    }
  }
}
