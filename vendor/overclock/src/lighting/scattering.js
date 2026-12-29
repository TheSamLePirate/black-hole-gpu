// Distances in km, RGB light per unit irradiance above the atmosphere.
// Earth profiles and optical coefficients after Bruneton (2017).
// https://ebruneton.github.io/precomputed_atmospheric_scattering/
// The isotropic return below follows Hillaire (2020).
// https://doi.org/10.1111/cgf.14050
export const earth=Object.freeze({
  radius:6360,top:60,gasHeight:8,dustHeight:1.2,
  gas:Object.freeze([.005802,.013558,.0331]),
  ozone:Object.freeze([.00065,.001881,.000085]),
  dust:.00444,albedo:.9,g:.8,forward:.978,sunRadius:.004675
})
const {radius:R,top:H,gas,ozone,gasHeight,dustHeight,albedo}=earth
const clamp=x=>Math.max(0,Math.min(1,x))
const rim=h=>-Math.sqrt(h*(2*R+h))/(R+h)
const column=(h,mu)=>{
  const a=(R+h)*mu,b=(H-h)*(2*R+H+h)
  return Math.sqrt(a*a+b)-a
}
const layer=h=>Math.max(0,1-Math.abs(h-25)/15)
const altitude=(h,mu,d)=>Math.max(0,Math.sqrt((R+h)**2+d*(d+2*(R+h)*mu))-R)

// Midpoints on each side of the tangent. Shorter steps where the air
// is dense keep a vertical path from stepping over the aerosol layer.
function transmission(h,mu,dust,n=48){
  if(mu<rim(h))return [0,0,0]
  let ray=0,mie=0,absorption=0
  const closest=Math.max(0,-(R+h)*mu)
  function segment(length){
    let begin=0
    for(let i=1;i<=n;i++){
      const end=length*(i/n)**2,ds=Math.abs(end-begin)
      const z=altitude(h,mu,closest+(begin+end)*.5)
      ray+=Math.exp(-z/gasHeight)*ds
      mie+=Math.exp(-z/dustHeight)*ds
      absorption+=layer(z)*ds
      begin=end
    }
  }
  if(closest>0)segment(-closest)
  segment(column(h,mu)-closest)
  return gas.map((k,c)=>Math.exp(-k*ray-dust*mie-ozone[c]*absorption))
}

// Tables sample both endpoints, concentrating directions around the
// horizon and altitudes close to the ground. Keep the GPU mapping paired.
function table(w,h,at){
  const data=new Float32Array(4*w*h)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const value=at(x/(w-1),H*(y/(h-1))**2)
    const offset=4*(x+y*w)
    data.set(value,offset)
    data[offset+3]=1
  }
  function read(u,v,out){
    const x=clamp(u)*(w-1),y=clamp(v)*(h-1)
    const i=Math.min(w-2,Math.floor(x)),j=Math.min(h-2,Math.floor(y))
    const a=x-i,b=y-j,s=(i+j*w)*4
    for(let c=0;c<3;c++){
      const p=s+c,q=p+4*w
      out[c]=(data[p]*(1-a)+data[p+4]*a)*(1-b)+(data[q]*(1-a)+data[q+4]*a)*b
    }
    return out
  }
  return {width:w,height:h,data,read}
}

function lightTable(dust){
  const t=table(192,64,(u,h)=>transmission(h,rim(h)+(1-rim(h))*u*u,dust))
  function sample(h,mu,out=[0,0,0]){
    const horizon=rim(h)
    const r=earth.sunRadius
    if(mu<horizon-r)return out.fill(0)
    t.read(Math.sqrt(Math.max(0,(mu-horizon)/(1-horizon))),Math.sqrt(h/H),out)
    if(mu<horizon+r){
      const q=clamp(.5+.5*(mu-horizon)/r)
      const visible=q*q*(3-2*q)
      for(let c=0;c<3;c++)out[c]*=visible
    }
    return out
  }
  return {...t,sample}
}

// Integrate constant source over one cell exactly. Columns at a given
// height depend on the air alone, so reuse them for every solar angle.
function path(h,mu,dust,n,ground){
  const hit=mu<rim(h),a=(R+h)*mu
  const length=hit?-a-Math.sqrt(Math.max(0,a*a-h*(2*R+h))):column(h,mu)
  const through=[1,1,1],points=[]
  let begin=0
  for(let i=1;i<=n;i++){
    const end=length*(hit?1-(1-i/n)**2:(i/n)**2)
    const d=(begin+end)*.5,z=altitude(h,mu,d)
    const ray=Math.exp(-z/gasHeight),mist=dust*Math.exp(-z/dustHeight)
    const weight=gas.map((k,c)=>{
      const kExt=k*ray+mist+ozone[c]*layer(z)
      const loss=-Math.expm1(-kExt*(end-begin))
      const w=through[c]*loss/kExt
      through[c]*=1-loss
      return w
    })
    points.push({z,d,weight,ray,mist:mist*albedo})
    begin=end
  }
  if(hit)points.push({z:0,d:length,weight:through.map((v,c)=>v*ground[c]),surface:true})
  return points
}

function returnTable(sun,dust,ground){
  const n=40,points=[],gain=[0,0,0]
  const column=[0,0,0]
  const t=table(48,32,(u,h)=>{
    if(u===0){
      points.length=0
      gain.fill(0)
      for(let j=0;j<n;j++){
        const y=(2*j+1)/n-1,x=Math.cos(2.399963229728653*j)*Math.sqrt(1-y*y)
        for(const p of path(h,y,dust,24,ground)){
          const b=(R+h+y*p.d)/(R+p.z),a=x*p.d/(R+p.z)
          for(let c=0;c<3;c++){
            if(!p.surface)p.weight[c]*=gas[c]*p.ray+p.mist
            gain[c]+=p.weight[c]/n
          }
          points.push({a,b,z:p.z,w:p.weight,surface:p.surface})
        }
      }
    }
    const y=1.2*u*u-.2,x=Math.sqrt(Math.max(0,1-y*y)),sum=[0,0,0]
    for(const p of points){
      const mu=x*p.a+y*p.b
      const phase=p.surface?Math.max(0,mu)/Math.PI:1/(4*Math.PI)
      sun.sample(p.z,mu,column)
      for(let c=0;c<3;c++)sum[c]+=p.w[c]*phase*column[c]
    }
    return sum.map((v,c)=>v/(n*(1-gain[c])))
  })
  function sample(h,mu,out=[0,0,0]){
    return t.read(Math.sqrt(clamp((mu+.2)/1.2)),Math.sqrt(h/H),out)
  }
  return {...t,sample}
}

// Relative aerosol density changes extinction and scattering together.
// Ground is linear diffuse reflectance. No exposure or artistic fill here.
export function atmosphereTables({aerosol=1,aureole=0,ground=[.12,.12,.12]}={}){
  if(!Number.isFinite(aureole)||aureole<0||aureole>1)throw RangeError('Invalid aureole fraction')
  if(!Number.isFinite(aerosol)||aerosol<0||aerosol>10||
    !Array.isArray(ground)||ground.length!==3||![...ground].every(v=>Number.isFinite(v)&&v>=0&&v<=1))
    throw RangeError('Invalid atmospheric aerosol or ground reflectance')
  const dust=earth.dust*aerosol,sun=lightTable(dust)
  const indirect=returnTable(sun,dust,ground)
  return {sun,indirect,dust,aureole,ground:[...ground]}
}

// Fixed columns of air are reusable at every solar angle. For a
// moving observer pack slices at quadratic heights, using signed
// distances from each slice's own tangent. Interpolating at fixed
// elevation would mix a ground hit and clear sky as the horizon dips.
export const skyCeiling=12
export function viewColumns({dust},elevated=false){
  const steps=24,above=128,below=elevated?96:0,rows=above+below
  const width=steps+Number(elevated),height=2*rows,depth=elevated?17:1
  const data=new Float32Array(4*width*height*depth)
  for(let layer=0;layer<depth;layer++){
    const h=elevated?skyCeiling*(layer/(depth-1))**2:0
    const horizon=rim(h)
    for(let y=0;y<rows;y++){
      const mu=y<below?horizon-(1+horizon)*((below-y)/below)**2
        :horizon+(1-horizon)*((y-below)/(above-1))**2
      // At the datum the downward path has no length. Keep the
      // existing four-degree horizon blend for the first slice.
      const level=h===0&&mu<0
      const f=level?clamp(1+mu/.08):1,gain=f*f*(3-2*f)
      const points=path(h,level?0:mu,dust,steps,[1,1,1])
      let i=(layer*height+y)*width*4
      for(let k=0;k<steps;k++,i+=4){
        const {ray,mist,z,d,weight}=points[k]
        for(let c=0;c<3;c++)data[i+c]=weight[c]*ray*gain
        data[i+3]=mist/ray
        const j=i+4*width*rows
        data[j]=(R+h)/(R+z)
        data[j+1]=d/(R+z)
        data[j+2]=Math.sqrt(z/H)
        data[j+3]=rim(z)
      }
      // Last texel of the top half holds transmission to the surface
      // and distance in Earth radii. A miss contributes zero.
      if(level)data.fill(1-gain,i,i+3)
      else if(points[steps]){
        data.set(points[steps].weight,i)
        data[i+3]=points[steps].d/R
      }
    }
  }
  return {width,height,depth,steps,above,below,data}
}

// Two normalized Cornette-Shanks lobes. A small share of the aerosol
// scattering can go into the narrow peak near a bright source. This
// changes neither the extinction nor the energy integral over the sphere.
export function aerosolPhase(cosine,aureole=0){
  const phase=3/(16*Math.PI)*(1+cosine*cosine)
  const lobe=g=>phase*2*(1-g*g)/(2+g*g)/(1+g*g-2*g*cosine)**1.5
  return (1-aureole)*lobe(earth.g)+aureole*lobe(earth.forward)
}

// CPU radiance excluding the direct disc. Pass an altitude in km
// for a view towards either the sky or the planet.
// Inputs are the view's and sun's vertical components and their dot product.
// This also provides samples for distance haze without a GPU readback.
// Who asks about one view under many suns can keep its way through the air
// (skyRay) and pass it.
export const skyRay=(air,up,altitude=0,steps=64)=>path(altitude,up,air.dust,steps,air.ground)
export function skyRadiance(air,up,sunY,cosine,altitude=null,way=null){
  const h=altitude??0
  if(![up,sunY,cosine].every(v=>Number.isFinite(v)&&Math.abs(v)<=1)||(altitude==null&&up<0)||
    !Number.isFinite(h)||h<0||h>skyCeiling)
    throw RangeError('Invalid sky direction or observer altitude')
  const phase=3/(16*Math.PI)*(1+cosine*cosine)
  const mie=aerosolPhase(cosine,air.aureole)
  const sum=[0,0,0],sun=[0,0,0],indirect=[0,0,0]
  for(const {z,d,weight,ray,mist,surface} of way??skyRay(air,up,h)){
    const mu=((R+h)*sunY+d*cosine)/(R+z)
    air.sun.sample(z,mu,sun)
    air.indirect.sample(z,mu,indirect)
    for(let c=0;c<3;c++){
      if(surface){
        sum[c]+=weight[c]*(Math.max(0,mu)/Math.PI*sun[c]+indirect[c])
        continue
      }
      const k=ray*gas[c]
      sum[c]+=weight[c]*((phase*k+mie*mist)*sun[c]+(k+mist)*indirect[c])
    }
  }
  return sum
}
