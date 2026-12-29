// Mist over water that comes down hard, and what the air over the live
// window knows besides: where it lies in the shade and how the falling
// water pushes the surface about (mist-wgsl.js). The world draws the mist
// at half resolution with the rest of its air. Falls that are farther away
// hang in clouds of their own (`beyond`):
//
//   const water = await createWater({...})
//   await createWorld({..., air: water.air})
import * as T from "../../three/build/three.webgpu.js"
import {Fn,storage,uniform,texture,texture3D,sampler,screenUV,screenCoordinate,select,vec2,ivec2,vec3,vec4,float,int,wgsl,wgslFn,perspectiveDepthToViewZ,pmremTexture,nodeObject} from "../../three/build/three.tsl.js"
import {FLOW_FIELDS} from './flow-wgsl.js'
import {mistWgsl,mistMarchWgsl,mistFarWgsl,mistOwnWgsl,bowWgsl,mistTall,MIST_FIELDS,PUFFS,PUFF_FIELDS} from './mist-wgsl.js'
import {uniformBlock,blockText,shaderModule,kernel,gpuTexture,sharedTexture,bindings,once} from './gpu-kit.js'
import {mirrorPhase} from './mirror.js'
import {sunMap} from './sun-map.js'
import {cloudShade} from '../lighting/cloud-shadow.js'
import {terrainShade} from '../lighting/horizon.js'
import {seaAirWgsl,sprayInAir,BANKS} from './sea-air.js'

export const mistKernels=device=>once(device,'water mist',async()=>{
  const code=blockText('Flow',FLOW_FIELDS)+blockText('Mist',MIST_FIELDS)+blockText('Puffs',PUFF_FIELDS)+mistWgsl,module=await shaderModule(device,'mist',code)
  const [veil,box,shade,puff]=await Promise.all(Object.entries({veil:'P M S smp raftIn veilIn veilOut found puffs landed flowIn',box:'P found bounds',shade:'P M S shadeOut sunDepth',puff:'M sunDepth F puffsOut'}).map(([entry,names])=>
    kernel(device,{module,code,entry,names:names.split(' '),label:'water '+entry})))
  return {veil,box,shade,puff}
})

// Billows: a tile of soft noise in space, repeating every way.
export function billows(size=32,seed=7){
  const data=new Uint8Array(size**3),hash=(x,y,z,s)=>{
    let h=Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(z,2147483647)+Math.imul(s,1274126177)|0
    h=Math.imul(h^h>>>13,1103515245);h^=h>>>16
    return (h>>>0)/4294967296
  }
  const soft=t=>t*t*t*(t*(t*6-15)+10)
  for(let z=0,c=0;z<size;z++)for(let y=0;y<size;y++)for(let x=0;x<size;x++,c++){
    let sum=0,weight=0
    for(let o=0,n=4,a=1;o<3;o++,n*=2,a*=.55){
      const p=[x,y,z].map(v=>v/size*n),i=p.map(Math.floor),f=p.map((v,k)=>soft(v-i[k]))
      let v=0
      for(let k=0;k<8;k++){
        const d=[k&1,k>>1&1,k>>2]
        v+=hash((i[0]+d[0])%n,(i[1]+d[1])%n,(i[2]+d[2])%n,seed+o)*d.reduce((m,on,q)=>m*(on?f[q]:1-f[q]),1)
      }
      sum+=a*v;weight+=a
    }
    data[c]=Math.max(0,Math.min(255,Math.round(255*((sum/weight-.5)*1.7+.5))))
  }
  const t=new T.Data3DTexture(data,size,size,size)
  t.name='water billows';t.format=T.RedFormat;t.type=T.UnsignedByteType;t.colorSpace=T.NoColorSpace
  t.wrapS=t.wrapT=t.wrapR=T.RepeatWrapping;t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true
  return t
}

const bow=[wgsl(bowWgsl),wgsl(mistOwnWgsl)],march=wgslFn(mistMarchWgsl,bow),marchFar=wgslFn(mistFarWgsl,bow),overSea=wgslFn(seaAirWgsl,bow)

export async function waterMist(renderer,{fields,scene,camera,sun=null,wind=[.5,.25],life=3.2,gain=1}){
  const backend=renderer.backend,device=backend.device,K=await mistKernels(device),blocks=fields.cells/4,groups=bindings()
  const M=uniformBlock(device,'Mist',MIST_FIELDS,'water mist')
  const veil=sharedTexture(renderer,{name:'water veil',width:blocks}),shade=sharedTexture(renderer,{name:'water shade',width:blocks})
  const before=gpuTexture(device,{label:'water veil before',size:blocks,format:'rgba16float'})
  // The falls far away: what `puff` writes, as Three reads it.
  const F=uniformBlock(device,'Puffs',PUFF_FIELDS,'water mist far off'),list=new Float32Array(8*PUFFS),clouds=[],frustum=new T.Frustum(),ball=new T.Sphere()
  const puffs=device.createTexture({label:'water mist far off',size:[4,PUFFS],format:'rgba32float',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.COPY_DST})
  const puffMap=new T.ExternalTexture(puffs)
  puffMap.name='water mist far off';puffMap.type=T.FloatType;puffMap.format=T.RGBAFormat;puffMap.colorSpace=T.NoColorSpace;puffMap.generateMipmaps=false;puffMap.minFilter=puffMap.magFilter=T.NearestFilter
  const puffView=puffs.createView()
  let some=0,since=9
  const found=device.createBuffer({label:'water mist found',size:32,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST})
  device.queue.writeBuffer(found,0,new Int32Array([1e5,1e5,-1e5,-1e5,1e5,-1e5,0,0]))
  const bounds=new T.StorageBufferAttribute(new Float32Array(8),4)
  backend.createStorageAttribute(bounds)
  const box=storage(bounds,'vec4',2).toReadOnly(),boxBuffer=backend.get(bounds).buffer
  const smp=once(device,'water sampler',()=>device.createSampler({label:'water',addressModeU:'repeat',addressModeV:'repeat',magFilter:'linear',minFilter:'linear'}))
  const noise=billows(),noiseNode=texture3D(noise,vec3(0)),shadows=sunMap(renderer,sun)
  let shaded=shadows.now(),late=9

  // ---- the light of the sky, as the scene's materials get it: what comes from all around, what
  // falls on a level face, and what falls on an upright one from the sky alone (that has the other
  // half of its light from what lies before it).
  const glow=new T.RenderTarget(3,1,{type:T.HalfFloatType,depthBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter})
  glow.texture.name='water sky light'
  let quad=null,environment,age=0
  const strength=uniform(1)
  function sky(){
    if(scene.environment!==environment){
      environment=scene.environment
      quad?.material.dispose()
      const m=new T.NodeMaterial()
      m.name='water sky light';m.depthTest=m.depthWrite=false
      const from=(x,y,z)=>pmremTexture(environment,vec3(x,y,z),float(1)).rgb
      if(environment){
        const up=from(0,1,0).toVar(),down=from(0,-1,0).toVar(),round=y=>from(1,y,0).add(from(-1,y,0)).add(from(0,y,1)).add(from(0,y,-1)),n=int(screenCoordinate.x)
        const mean=up.mul(.3).add(round(.2).mul(.14)).add(down.mul(.14)),side=round(0).mul(.25).sub(down.mul(.5)).max(0)
        m.fragmentNode=vec4(select(n.lessThan(1),mean,select(n.lessThan(2),up,side)).mul(strength),1)
      }else m.fragmentNode=vec4(0,0,0,1)
      quad=new T.QuadMesh(m);age=0
    }
    if(age++%40)return
    strength.value=scene.environmentIntensity
    const to=renderer.getRenderTarget()
    renderer.setRenderTarget(glow);quad.render(renderer);renderer.setRenderTarget(to)
  }

  const u={eye:uniform(new T.Vector3()),ahead:uniform(new T.Vector3()),back:uniform(new T.Matrix4()),clip:uniform(new T.Vector2(.1,1e3)),
    span:uniform(1),wind:uniform(new T.Vector2(...wind)),gone:uniform(new T.Vector2()),light:uniform(new T.Vector3()),fill:uniform(new T.Vector3()),sun:uniform(new T.Vector3(0,1,0)),time:uniform(0),
    // What a torrent of mud throws up is not white.
    tint:uniform(new T.Vector3(1,1,1)),
    // The spray that a gale keeps in the air over a sea, and how far its banks have gone
    // (sea-air.js).
    spray:uniform(new T.Vector4(0,.1,0,0)),banks:uniform(new T.Vector2())}
  let hemisphere,datum=0,last=null
  const nodes={veil:texture(veil.map,vec2(0)),shade:texture(shade.map,vec2(0)),glow:texture(glow.texture,vec2(0)),puffs:texture(puffMap,vec2(0))}
  // The sun as it gets to a place through the clouds and over the ridges, which
  // shade only what Three lights itself: mist, spray, wet ground and the water
  // from below had a full sun under a closed sky, and
  // wet shores shone in it at dawn, with a mountain before the sun (25 December).
  // A new node each time: neither has to be there yet when the water is made.
  const sunlit=place=>Fn(()=>{
    const at=vec3(place).toVar()
    return [cloudShade(sun,at),terrainShade(sun,at)].reduce((light,shade)=>shade?light.mul(shade):light,u.light)
  })()
  const [mean,level,side]=[0,1,2].map(n=>texture(glow.texture).load(ivec2(n,0)).rgb)
  // For createWorld({air}): light and cover of the ray at screenUV.
  function air(depth){
    const ndc=vec2(screenUV.x.mul(2).sub(1),float(1).sub(screenUV.y.mul(2)))
    const at=u.back.mul(vec4(ndc,1,1)),ray=at.xyz.div(at.w).sub(u.eye).normalize().toVar()
    const far=perspectiveDepthToViewZ(depth,u.clip.x,u.clip.y).negate().div(ray.dot(u.ahead).max(.05))
    const beyond=marchFar({puffs:nodes.puffs,glow:nodes.glow,noise:noiseNode,round_:sampler(noiseNode),eye:u.eye,ray,far,live:fields.grids.element(int(0)),time:u.time,gone:u.gone,sun:u.sun,light:sunlit(u.eye.add(ray.mul(far.min(4e3)))),fill:u.fill})
    const near=march({veil:nodes.veil,shade:nodes.shade,glow:nodes.glow,noise:noiseNode,smp:sampler(nodes.veil),round_:sampler(noiseNode),
      eye:u.eye,ray,far,lo:box.element(int(0)),hi:box.element(int(1)),span:u.span,datum:fields.datum,time:u.time,gone:u.gone,sun:u.sun,light:sunlit(u.eye.add(ray.mul(far.min(40)))),fill:u.fill,pixel:screenCoordinate.xy,phase:mirrorPhase,live:fields.grids.element(int(0))}).toVar()
    const mist=near.mul(vec4(u.tint,1)).add(beyond.mul(near.a.oneMinus())).toVar()
    return mist.add(overSea({glow:nodes.glow,noise:noiseNode,round_:sampler(noiseNode),eye:u.eye,ray,far,spray:u.spray,gone:u.banks,sun:u.sun,light:sunlit(u.eye.add(ray.mul(far.min(600)))),fill:u.fill}).mul(mist.a.oneMinus()))
  }
  const put=()=>M.set({wind:[u.wind.value.x,u.wind.value.y],shift:last===null?0:shift,life:api.settings.life,gain:api.settings.gain,carry:.55,
    sun:u.sun.value.toArray(),sunny:sun&&sun.visible&&sun.intensity>0&&u.sun.value.y>.01?1:0,
    how:shaded.how,bias:shaded.bias,texels:shaded.texels,map:shaded.matrix}).flush()
  let shift=0
  const api={air,sunlit,clouds,veil,shade,glow,light:{mean,level,side},noise,nodes,uniforms:u,bounds:box,box:boxBuffer,camera,shadeView:shade.view(0),
    bytes:veil.bytes+shade.bytes+before.bytes,
    settings:{life,gain},
    // How far its air has gone, or null for the way of a steady wind.
    gone:null,
    // The falls of a plan whose mist is the largest to look at from here.
    // carries: how much of its usual flow a river has now.
    beyond(falls,[x,z],carries){
      const all=[]
      for(const f of falls)for(const m of f.mists){
        const p=m.power*carries(f.river),r=Math.sqrt(p),tall=mistTall(p,m.fallen),wide=.45*r*(tall/Math.max(.28*r,.3))**.8,mid=[(m.from[0]+m.to[0])/2,(m.from[1]+m.to[1])/2]
        const full=Math.min(1,Math.max(0,(p-1)/7))*Math.max(1,m.fallen/8)**.75,thick=.4/Math.max(wide,.3)*full,size=tall*full/Math.max(Math.hypot(mid[0]-x,mid[1]-z),1)
        // (It drifts from the foot of the fall, down the stream and with the wind.)
        const drift=[0,1].map(k=>.35*wide*f.towards[k]+u.wind.value.getComponent(k))
        if(size>1.2e-3)all.push({size,mid,high:m.level+tall,reach:Math.hypot(m.to[0]-m.from[0],m.to[1]-m.from[1])/2+2.2*wide+2.1*tall,
          row:[m.from[0]+drift[0],m.from[1]+drift[1],m.to[0]+drift[0],m.to[1]+drift[1],m.level,wide,tall,thick*api.settings.gain]})
      }
      all.sort((a,b)=>b.size-a.size)
      clouds.length=0;clouds.push(...all.slice(0,PUFFS))
      list.fill(0);clouds.forEach((c,k)=>list.set(c.row,8*k))
      F.set({list,some:[clouds.length,0,0,0]}).flush();since=9
    },
    // Each frame, before the live window's pass. (Shadows creep.)
    far(encoder){
      if(!clouds.length&&!some||since++<4)return
      since=0;some=clouds.length;shaded=shadows.now();put()
      const pass=encoder.beginComputePass({label:'water mist far off'})
      K.puff.run(pass,groups.get(K.puff,{M:M.buffer,F:F.buffer,sunDepth:shaded.view,puffsOut:puffView}),1);pass.end()
    },
    // Each frame over a sea: the wind at the eye in m/s, how high the waves are there and where
    // the sea stands. Tells whether there is spray enough in the air to be seen.
    whip(wind,height,level,seconds){
      const {thick,high}=sprayInAir(Math.hypot(...wind),height)
      u.spray.value.set(thick,1/high,level+.3*height,0)
      u.banks.value.set(...[0,1].map(k=>(u.banks.value.getComponent(k)+.8*wind[k]*seconds)%BANKS))
      return thick>0
    },
    // Whether the camera sees any of it.
    inView(clip){frustum.setFromProjectionMatrix(clip,camera.coordinateSystem,camera.reversedDepth);return clouds.some(c=>frustum.intersectsSphere(ball.set(ball.center.set(c.mid[0],c.high,c.mid[1]),c.reach)))},
    // Before the live window's pass.
    begin(encoder,{time,datum:level}){
      shaded=shadows.now();shift=datum-level;put()
      datum=level;last=time;u.time.value=time%3600
      if(api.gone)u.gone.value.fromArray(api.gone)
      else u.gone.value.copy(u.wind.value).multiplyScalar(u.time.value)
      encoder.copyTextureToTexture({texture:veil.texture},{texture:before.texture},[blocks,blocks])
    },
    // Inside it, after what fell this frame has been added up. moved: the
    // window has new ground. (Shadows of cliffs and woods creep: they are
    // looked for on every fourth frame.)
    run(pass,{P,S,raftIn,flowIn,landed,moved=true}){
      const x=blocks/8
      K.veil.run(pass,groups.get(K.veil,{P,M:M.buffer,S,smp,raftIn,veilIn:before.texture,veilOut:veil.view(0),found,puffs:puffView,landed,flowIn}),x,x)
      if(moved||late++>2){late=0;K.shade.run(pass,groups.get(K.shade,{P,M:M.buffer,S,shadeOut:shade.view(0),sunDepth:shaded.view}),x,x)}
      K.box.run(pass,groups.get(K.box,{P,found,bounds:boxBuffer}),1)
    },
    // No live water near the eye.
    none(){device.queue.writeBuffer(boxBuffer,0,new Float32Array(8));last=null},
    // (The light of the sky is for all that is white, clumps far out at sea as well: also where
    // no water runs near the eye.)
    update({span}){
      sky()
      u.span.value=span
      u.eye.value.setFromMatrixPosition(camera.matrixWorld);camera.getWorldDirection(u.ahead.value)
      u.back.value.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse);u.clip.value.set(camera.near,camera.far)
      if(sun){u.sun.value.copy(sun.position).sub(sun.target.position).normalize();u.light.value.set(sun.color.r,sun.color.g,sun.color.b).multiplyScalar(sun.visible?sun.intensity:0)}
      if(hemisphere===undefined){hemisphere=null;scene.traverse(o=>{if(o.isHemisphereLight)hemisphere??=o})}
      if(hemisphere){
        const {color:a,groundColor:b,intensity:k}=hemisphere
        u.fill.value.set(a.r+b.r,a.g+b.g,a.b+b.b).multiplyScalar(hemisphere.visible?k/(2*Math.PI):0)
      }
    },
    dispose(){veil.dispose();shade.dispose();before.destroy();found.destroy();puffs.destroy();puffMap.dispose();F.destroy();noise.dispose();glow.dispose();quad?.material.dispose();M.destroy();groups.clear()}}
  return api
}
