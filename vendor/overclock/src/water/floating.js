// What water does to a body: it bears it up, holds it back and carries it
// along. Plain numbers and nothing but + - * / and roots, so a server, every
// player's machine and any physics engine get the same from the same water.
//
//   const {force,torque,under}=waterForces(water,body,time)     for your physics
//   floatStep(water,body,time,dt)                               or without any
//
// water: {at(x, z, time): {level, depth, flow} or null, bed(x, z): height or null,
//   breaking(x, z, time): the wave that breaks there, or nothing, lies(x, z, time): as `at`,
//   and as the water lies around such a wave}
//   (a createWater, or what is shared between players: shared.js).
// body: {position: [x, y, z], turn: [x, y, z, w], velocity: [x, y, z],
//   spin: [x, y, z], size: [along, up, across], mass}: a box around it, its
//   middle and its own axes; metres, kilograms, seconds, radians.
//
// The box is filled with balls. Each is under water by its own share, so it
// lies well however it turns and rights itself as a box of that weight would.
// `keel` metres lower the centre of mass, for hulls that must not turn over.
//
// It goes to and fro with the waves as the water does, for `flow` has them in it, and slides
// down where the water is steep. A wave that breaks over it takes it along in its white water,
// turns it over and drives it under where the lip comes down. (What it knows of the water under
// it and of that wave stays in the body, `known`: hand over the same one each time.)
const RHO=1000,G=9.81

const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const turned=([x,y,z,w],v)=>{const t=cross([x,y,z],v).map(c=>2*c),u=cross([x,y,z],t);return [v[0]+w*t[0]+u[0],v[1]+w*t[1]+u[1],v[2]+w*t[2]+u[2]]}
const back=([x,y,z,w],v)=>turned([-x,-y,-z,w],v)

// Where the balls are in the box: as many as its shape needs, 8 to 60.
const lattices=new Map()
export function ballsOf([a,b,c]){
  const key=a+','+b+','+c
  let list=lattices.get(key)
  if(!list){
    const least=Math.min(a,b,c),n=[a,b,c].map(s=>Math.min(s===a&&a>=c?5:4,Math.max(2,Math.round(s/least))))
    list=[]
    for(let i=0;i<n[0];i++)for(let j=0;j<n[1];j++)for(let k=0;k<n[2];k++)list.push([((i+.5)/n[0]-.5)*a,((j+.5)/n[1]-.5)*b,((k+.5)/n[2]-.5)*c])
    list.radius=Math.min(a/n[0],b/n[1],c/n[2])/2
    // Half as thick as the space a ball stands for, up and down.
    list.half=[a/n[0]/2,b/n[1]/2,c/n[2]/2]
    if(lattices.size>200)lattices.clear()
    lattices.set(key,list)
  }
  return list
}

// The water under a body: asked for at a few places over what it covers, half a metre apart if
// it is small, and between them as even as it looks. And not at every tick of the clock but at
// every third, where the body will be by then; in between it goes from the one to the other.
// (Each ball for itself at each tick was ten times the work.) Where there is no water at one
// of the places, or a step, a ball asks for itself. (The front of a wave that breaks is as
// steep as a step, and goes on evenly all the same.)
const ALONG=5,ACROSS=3,STEEP=1.2,HEARS=3
const level_=(water,x,z,time)=>water.lies?water.lies(x,z,time):water.at(x,z,time)
function sampled(water,x0,z0,axes,size,time,g){
  let dx=1,dz=0,most=1e-9,L=0,W=0
  for(let k=0;k<3;k++){const a=axes[k][0],c=axes[k][2],l=Math.sqrt(a*a+c*c);if(l*size[k]>most){most=l*size[k];dx=a/l;dz=c/l}}
  for(let k=0;k<3;k++){const a=axes[k][0],c=axes[k][2];L+=Math.abs(a*dx+c*dz)*size[k]/2;W+=Math.abs(c*dx-a*dz)*size[k]/2}
  L=Math.max(L,.25);W=Math.max(W,.25)
  const n=Math.min(ALONG,Math.ceil(4*L-1e-6)+1),m=Math.min(ACROSS,Math.ceil(4*W-1e-6)+1),du=2*L/(n-1),dw=2*W/(m-1),v=g.v
  for(let i=0,o=0;i<n;i++)for(let j=0;j<m;j++,o+=3){
    const u=i*du-L,w=j*dw-W,q=level_(water,x0+u*dx-w*dz,z0+u*dz+w*dx,time)
    v[o]=q?q.level:NaN;v[o+1]=q?.flow?.[0]??0;v[o+2]=q?.flow?.[1]??0
  }
  g.x0=x0;g.z0=z0;g.dx=dx;g.dz=dz;g.L=L;g.W=W;g.n=n;g.m=m;g.du=du;g.dw=dw
  return g
}
const grid=()=>({x0:0,z0:0,dx:1,dz:0,L:0,W:0,n:2,m:2,du:1,dw:1,v:new Float64Array(3*ALONG*ACROSS)})
// Adds what one of them says of a place, by its share: level, flow and slope. False where it
// has nothing to say. (A little beyond its edge it goes on as it was.)
const said={level:0,fx:0,fz:0,sx:0,sz:0}
function reads({x0,z0,dx,dz,L,W,n,m,du,dw,v},x,z,share,steep){
  const a=((x-x0)*dx+(z-z0)*dz+L)/du,b=((z-z0)*dx-(x-x0)*dz+W)/dw,i=Math.min(n-2,Math.max(0,Math.floor(a))),j=Math.min(m-2,Math.max(0,Math.floor(b)))
  const f=Math.min(1.6,Math.max(-.6,a-i)),g=Math.min(1.6,Math.max(-.6,b-j)),o=3*(i*m+j),p=o+3*m,l0=v[o],l1=v[o+3],l2=v[p],l3=v[p+3]
  const su=((l2-l0)*(1-g)+(l3-l1)*g)/du,sw=((l1-l0)*(1-f)+(l3-l2)*f)/dw
  if(!(Math.abs(su)<steep&&Math.abs(sw)<steep))return false
  const c0=share*(1-f)*(1-g),c1=share*(1-f)*g,c2=share*f*(1-g),c3=share*f*g
  said.level+=c0*l0+c1*l1+c2*l2+c3*l3
  said.fx+=c0*v[o+1]+c1*v[o+4]+c2*v[p+1]+c3*v[p+4]
  said.fz+=c0*v[o+2]+c1*v[o+5]+c2*v[p+2]+c3*v[p+5]
  said.sx+=share*(su*dx-sw*dz);said.sz+=share*(su*dz+sw*dx)
  return true
}
// Level, flow and slope at a place under it, or null where it is dry.
function waterUnder(water,body,axes,time){
  const [x0,,z0]=body.position,[vx,,vz]=body.velocity,tick=time/TICK,size=body.size
  let k=body.known
  if(!k)k=body.known={water:null,from:0,to:0,a:grid(),b:grid(),wave:null}
  const next=()=>{
    k.from=tick;k.to=HEARS*(Math.floor(tick/HEARS+1e-6)+1)
    const d=(k.to-tick)*TICK,x=x0+vx*d,z=z0+vz*d
    sampled(water,x,z,axes,size,time+d,k.b)
    k.wave=breaker(water,x,z,time+d)
  }
  // (Whoever steps through time in his own way, or back, begins anew.)
  if(k.water!==water||tick<k.from-1e-6||tick>k.to+1e-6){k.water=water;sampled(water,x0,z0,axes,size,time,k.a);next()}
  else if(tick>k.to-1e-6){const was=k.a;k.a=k.b;k.b=was;next()}
  const f=(tick-k.from)/(k.to-k.from),steep=k.wave?4*STEEP:STEEP
  return (x,z)=>{
    const r=said
    r.level=r.fx=r.fz=r.sx=r.sz=0
    if(reads(k.a,x,z,1-f,steep)&&(f<1e-6||reads(k.b,x,z,f,steep)))return r
    const q=level_(water,x,z,time)
    if(!q)return null
    r.level=q.level;r.fx=q.flow?.[0]??0;r.fz=q.flow?.[1]??0;r.sx=r.sz=0
    return r
  }
}

// The wave that breaks where a body will be then, or null. Before and after that moment it
// goes on as it was. (All that float ask at the same moments, for which the crests around have
// to be looked up but once.)
const ramp=v=>v<=0?0:v>=1?1:v*v*(3-2*v)
function breaker(water,x,z,time){
  const w=water.breaking?.(x,z,time)
  return w?.height>.05?{time,at:[x,z],height:w.height,strength:w.strength,since:w.since,ahead:w.ahead,speed:w.speed,towards:[...w.towards]}:null
}
// What it does at a place, so many metres under the top of the water: how much of the water
// there is the white that it rolls ahead (share), how fast that runs along with it (run), and
// how fast what the lip throws down goes down (fall), metres a second.
const strikes={share:0,run:0,fall:0}
function strike(b,x,z,deep,time){
  const one=Math.sqrt(b.height/G),since=b.since+time-b.time,t=Math.max(since,0)/one,high=b.height*Math.min(b.strength/.55,1)
  const ahead=(b.ahead+(x-b.at[0])*b.towards[0]+(z-b.at[1])*b.towards[1]-b.speed*(time-b.time))/Math.max(high,.05),toe=1.02+.88*t/(t+1.2),r=strikes
  // (Near enough to `column` in barrel-after.js: over its first pace it is white down to the
  // trough that it runs into, so it takes along what lies there; farther back it is thinner.)
  const thick=high*(.55+.5*ramp((ahead-toe+1.5)/.7))*ramp((since/one+.4)/.5)*ramp((toe+.1-ahead)/.35)*ramp((ahead+2.2)/1.2)
  r.share=thick>.02?1-ramp(deep/thick-.6):0
  r.run=b.speed*(1-.5*Math.min(Math.max(deep/Math.max(thick,.02),0),1))
  r.fall=b.strength>.5&&deep<.7*high?Math.sqrt(1.4*G*high)*ramp((ahead-.7)/.25)*ramp((1.8-ahead)/.25)*ramp((since/one+.3)/.2)*ramp((.5-since/one)/.25):0
  return r
}

// Force and torque (about the middle of the box) from the water alone, in
// newtons and newton metres. drag: how much it is held back along each of its
// own axes; 1 is a box, a hull has less along. (Of the body it changes only `known`.)
export function waterForces(water,body,time,out={}){
  const {position:p,turn,velocity:v,spin,size}=body,balls=ballsOf(size),V=size[0]*size[1]*size[2]/balls.length,drag=body.drag??[1,1,1]
  const F=[0,0,0],M=[0,0,0]
  let under=0,level=null
  // How far a ball's share of the box reaches up and down as it is turned.
  const ax=turned(turn,[1,0,0]),ay=turned(turn,[0,1,0]),az=turned(turn,[0,0,1])
  const half=Math.abs(ax[1])*balls.half[0]+Math.abs(ay[1])*balls.half[1]+Math.abs(az[1])*balls.half[2]
  const waterAt=waterUnder(water,body,[ax,ay,az],time),{wave}=body.known
  for(const q of balls){
    const r=[ax[0]*q[0]+ay[0]*q[1]+az[0]*q[2],ax[1]*q[0]+ay[1]*q[1]+az[1]*q[2],ax[2]*q[0]+ay[2]*q[1]+az[2]*q[2]]
    const x=p[0]+r[0],y=p[1]+r[1],z=p[2]+r[2],w=waterAt(x,z)
    if(!w)continue
    const s=Math.min(Math.max((w.level-y+half)/(2*half),0),1)
    if(s<=0)continue
    level=Math.max(level??-Infinity,w.level);under+=s/balls.length
    let fx=w.fx,fy=0,fz=w.fz,bears=RHO*G*V*s
    if(wave){
      const b=strike(wave,x,z,w.level-y,time),a=b.share
      // (A third of white water is air: it bears less.)
      if(a>0){fx+=a*(b.run*wave.towards[0]-fx);fz+=a*(b.run*wave.towards[1]-fz);bears*=1-.3*a}
      fy=-b.fall
    }
    // Against the water that streams past, in the box's own axes.
    const wv=cross(spin,r),rel=[v[0]+wv[0]-fx,v[1]+wv[1]-fy,v[2]+wv[2]-fz]
    const own=[rel[0]*ax[0]+rel[1]*ax[1]+rel[2]*ax[2],rel[0]*ay[0]+rel[1]*ay[1]+rel[2]*ay[2],rel[0]*az[0]+rel[1]*az[1]+rel[2]*az[2]]
    const pace=Math.sqrt(own[0]*own[0]+own[1]*own[1]+own[2]*own[2])
    // Pressure on its faces, and what small waves carry off when it bobs.
    const hold=own.map((c,k)=>-RHO*V*s*c*drag[k]*(.55*pace+.18*Math.sqrt(G*size[k]))/size[k])
    const f=[0,1,2].map(k=>hold[0]*ax[k]+hold[1]*ay[k]+hold[2]*az[k])
    // (It bears a body up straight away from its surface, not against the weight.)
    f[0]-=bears*w.sx;f[1]+=bears;f[2]-=bears*w.sz
    for(let k=0;k<3;k++)F[k]+=f[k]
    const m=cross(r,f)
    for(let k=0;k<3;k++)M[k]+=m[k]
  }
  out.force=F;out.torque=M;out.under=under;out.level=level
  return out
}

// One step of a body that nothing but the water, its weight and the ground
// act on. Changes the body. dt: a sixtieth of a second or less, always the
// same, or machines will not agree.
export function floatStep(water,body,time,dt){
  const {position:p,velocity:v,spin,size,mass}=body
  const {force:F,torque:M,under}=waterForces(water,body,time,scratch),V=size[0]*size[1]*size[2]
  // Water around it has to move with it, which makes it slower to move.
  const heavy=mass+.4*RHO*V*under
  F[1]-=mass*G
  if(body.keel){
    // The weight hangs below the middle.
    const arm=turned(body.turn,[0,-body.keel,0]),m=cross(arm,[0,-mass*G,0])
    for(let k=0;k<3;k++)M[k]+=m[k]
  }
  for(let k=0;k<3;k++)v[k]+=F[k]/heavy*dt
  const I=[size[1]*size[1]+size[2]*size[2],size[0]*size[0]+size[2]*size[2],size[0]*size[0]+size[1]*size[1]].map(s=>heavy*s/12)
  const own=back(body.turn,M),pace=back(body.turn,spin)
  for(let k=0;k<3;k++)pace[k]+=own[k]/I[k]*dt
  const to=turned(body.turn,pace)
  for(let k=0;k<3;k++)spin[k]=to[k]*(1-.15*dt)
  if(water.bed)standOn(water,body,I,heavy,dt)
  for(let k=0;k<3;k++)p[k]+=v[k]*dt
  const t=body.turn,[x,y,z]=spin,[a,b,c,w]=t,h=.5*dt
  t[0]+=h*(x*w+y*c-z*b);t[1]+=h*(y*w+z*a-x*c);t[2]+=h*(z*w+x*b-y*a);t[3]+=h*(-x*a-y*b-z*c)
  const n=1/Math.sqrt(t[0]*t[0]+t[1]*t[1]+t[2]*t[2]+t[3]*t[3])
  for(let k=0;k<4;k++)t[k]*=n
  body.under=under
  return body
}
const scratch={}
// The clock of things that float, seconds.
export const TICK=1/60

// The ground bears what touches it and holds it by its roughness; its slope
// turns things around stones and off the banks.
function standOn(water,body,I,heavy,dt){
  const {position:p,velocity:v,spin,size,turn}=body,balls=ballsOf(size),r0=balls.radius,step=.15
  const touch=[]
  for(const q of balls){
    const r=turned(turn,q),x=p[0]+r[0],z=p[2]+r[2],bed=water.bed(x,z)
    if(bed===null||bed===undefined)continue
    const deep=bed-(p[1]+r[1]-r0)
    if(deep>0)touch.push([r,x,z,bed,deep])
  }
  for(const [r,x,z,bed,deep] of touch){
    const ex=water.bed(x+step,z)??bed,wx=water.bed(x-step,z)??bed,sz=water.bed(x,z+step)??bed,nz=water.bed(x,z-step)??bed
    const gx=Math.min(Math.max((wx-ex)/(2*step),-4),4),gz=Math.min(Math.max((nz-sz)/(2*step),-4),4),l=1/Math.sqrt(1+gx*gx+gz*gz),n=[gx*l,l,gz*l]
    const at=[r[0]-n[0]*r0,r[1]-n[1]*r0,r[2]-n[2]*r0],turning=cross(spin,at),u=[v[0]+turning[0],v[1]+turning[1],v[2]+turning[2]]
    const into=u[0]*n[0]+u[1]*n[1]+u[2]*n[2],want=Math.min(deep*l*4,.8)
    if(into>=want)continue
    // Shared between all that touch, so that a side that lies flat is not
    // pushed as many times.
    const push=way=>{
      const m=cross(at,way),own=back(turn,m).map((c,k)=>c/I[k]),t=turned(turn,own),s=cross(t,at)
      return {turn:t,mass:1/(1/heavy+s[0]*way[0]+s[1]*way[1]+s[2]*way[2])}
    }
    const share=1/Math.min(touch.length,4),a=push(n),j=(want-into)*a.mass*share
    const slide=[u[0]-into*n[0],u[1]-into*n[1],u[2]-into*n[2]],pace=Math.sqrt(slide[0]*slide[0]+slide[1]*slide[1]+slide[2]*slide[2])
    for(let k=0;k<3;k++){v[k]+=n[k]*j/heavy;spin[k]+=a.turn[k]*j}
    if(pace>1e-4){
      const way=slide.map(c=>-c/pace),b=push(way),f=Math.min(.5*j,pace*b.mass*share)
      for(let k=0;k<3;k++){v[k]+=way[k]*f/heavy;spin[k]+=b.turn[k]*f}
    }
  }
}

// Things without physics of their own that the water carries: a log, a
// barrel, a boat at its mooring. It counts whole ticks of the shared clock,
// so it runs the same at any frame rate.
//   float(object, {density, mass, size, keel, drag})
export function waterFloats({water,box,follow,unfollow}){
  const list=new Map()
  return {
    float(object,{density=.6,mass=null,size=null,keel=0,drag=null,...rest}={}){
      object.updateWorldMatrix(true,false)
      const own=size?{size:[...size],centre:[0,0,0]}:box(object),e=object.matrixWorld.elements
      const scale=[0,4,8].map(k=>Math.sqrt(e[k]*e[k]+e[k+1]*e[k+1]+e[k+2]*e[k+2])),q=object.quaternion
      const real=own.size.map((s,k)=>Math.max(s*scale[k],.02)),centre=own.centre.map((c,k)=>c*scale[k]),turn=[q.x,q.y,q.z,q.w],off=turned(turn,centre)
      const body={position:[e[12]+off[0],e[13]+off[1],e[14]+off[2]],turn,velocity:[0,0,0],spin:[0,0,0],size:real,mass:mass??density*RHO*real[0]*real[1]*real[2],keel,...(drag?{drag}:{})}
      follow?.(object,{...rest,size})
      list.set(object,{object,body,centre,last:null,before:null})
      return body
    },
    // Put down, taken away, or given to something else.
    sink(object){unfollow?.(object);return list.delete(object)},
    update(time){
      const tick=Math.floor(time/TICK+1e-6),part=Math.min(Math.max(time/TICK-tick,0),1)
      for(const f of list.values()){
        const {body,object}=f
        if(f.last===null||tick<f.last)f.last=tick-1
        // After a long pause it goes on from where it was.
        if(tick-f.last>30)f.last=tick-30
        while(f.last<tick){f.last++;f.before={position:[...body.position],turn:[...body.turn]};floatStep(water,body,f.last*TICK,TICK)}
        const a=f.before,p=a.position.map((c,k)=>c+(body.position[k]-c)*part),t=a.turn.map((c,k)=>c+(body.turn[k]-c)*part),n=1/Math.sqrt(t.reduce((s,c)=>s+c*c,0))
        object.quaternion.set(t[0]*n,t[1]*n,t[2]*n,t[3]*n)
        const off=turned(t.map(c=>c*n),f.centre);object.position.set(p[0]-off[0],p[1]-off[1],p[2]-off[2])
        object.updateMatrixWorld()
      }
    },
    bodies:()=>[...list.values()].map(f=>f.body),
    get count(){return list.size}
  }
}
