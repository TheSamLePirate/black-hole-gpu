// The surface seen from below: straight up a window onto the sky and
// whatever stands around the water, squeezed into a cone of 97 degrees; all
// around it a mirror of the bed. Waves tear its rim apart. The same mesh and
// the same fields as from above; it is drawn only while the eye is in the
// water (below.js), which also puts the water between it and the eye.
import * as T from "../../three/build/three.webgpu.js"
import {vec2,vec3,vec4,float,uniform,texture,sampler,positionWorld,positionView,cameraPosition,cameraViewMatrix,cameraProjectionMatrix,pmremTexture,smoothstep,mix,varying,wgsl,wgslFn,Fn,If} from "../../three/build/three.tsl.js"
import {waterCode,belongs,readWater,readFlow,readState,readDrift,readWaves,readCaps,readRipple,rippleShare,windShare,windRuns,windBlown,waveGain,foamLook} from './foam-look.js'
import {caller} from './caller.js'
import {opticsWgsl,undersideWgsl} from './below-wgsl.js'
import {sceneMirror,SKY_AWAY} from './mirror.js'
import {wetted} from './wet-ground.js'
import {colourCopy,depthCopy} from './scene-copy.js'
import {floatsByHandWgsl} from './whitecaps-wgsl.js'

const code=wgsl(opticsWgsl+undersideWgsl,[waterCode])
const call=caller(code),rays=call('under_rays'),ray=call('under_ray'),glitter=call('under_glitter'),hangs=call('under_hangs')
// What a ray that the surface sent back down sees: the bed, found in the
// picture (seen: rgb as it is lit there, a how surely) or else in the
// fields, and the water before it.
const mirrored=wgslFn(/* wgsl */`
fn below_mirrored(surfaces: texture_2d_array<f32>, light: texture_2d<f32>, glow: texture_2d<f32>, smp: sampler, grids: mat4x4f, datum: f32, ripples: vec4f,
                  p: vec3f, ray: vec3f, seen: vec4f, away: f32, absorb: vec3f, scatter: vec3f, onward: f32, bed: vec3f, sun: vec3f, sunlight: vec3f, fill: vec3f) -> vec3f {
  let m = under_medium(absorb, scatter, onward, bed, sun, sunlight, under_PI * (textureLoad(glow, vec2i(0), 0).rgb + fill));
  let loss = under_loss(m);
  let hit = under_bedHit(surfaces, smp, grids, datum, p, ray, 40.0);
  let h = max(p.y - hit.y, 0.0);
  let b = (hit.xz - ripples.xy) / ripples.z;
  let rim = min(b, 1.0 - b);
  let share = smoothstep(0.0, 0.1, min(rim.x, rim.y));
  let lod = log2(max((0.02 + 0.012 * h + 0.01 * hit.w) * f32(textureDimensions(light).x) / ripples.z, 1.0));
  let net = mix(1.0, textureSampleLevel(light, smp, clamp(b, vec2f(0.002), vec2f(0.998)), lod).x, share);
  var c = m.bed / under_PI * (under_sunAt(m, h) * m.sun.y * net + under_skyAt(m, h));
  var far = hit.w;
  if (seen.a > 0.0) {
    c = mix(c, seen.rgb * exp(-loss * max(-ray.y * away, 0.0)) * mix(1.0, net, 0.6), seen.a);
    far = mix(far, away, seen.a);
  }
  let haze = under_haze(m, ray, 0.0, far, 1.0);
  return c * haze.keep + haze.light;
}`,[code])
// Foam from below lets daylight through and throws the light of the water
// back down: brighter than the mirrored bed, darker than the sky.
const throughFoam=wgslFn(/* wgsl */`
fn below_foam(glow: texture_2d<f32>, thickness: f32, absorb: vec3f, scatter: vec3f, onward: f32, bed: vec3f, sun: vec3f, sunlight: vec3f, fill: vec3f) -> vec3f {
  let m = under_medium(absorb, scatter, onward, bed, sun, sunlight, under_PI * (textureLoad(glow, vec2i(0), 0).rgb + fill));
  // (Of whitecaps: what is fresh throws back half of the light, what is old a fifth.)
  let through = 1.0 / (1.0 + 0.8 * max(thickness, 0.0));
  let above = m.beam * m.sun.y + m.sky;
  let upwelling = above * m.bed * exp(-2.2 * under_fade(m)) + 0.3 * m.scatter * above;
  return (above * through + upwelling * 0.92 * (1.0 - through)) / under_PI * exp(-0.6 * absorb);
}`,[code])

// What floats on the open sea (whitecaps-wgsl.js): how much of a pixel, how thickly. square: the
// finest of its squares; carried: how far the wind has carried it, and whether there is any.
const whitecaps=caller(wgsl(floatsByHandWgsl+/* wgsl */`
fn below_whitecaps(froth: texture_2d_array<f32>, web: texture_2d<f32>, smp: sampler, square: vec4f, carried: vec4f, way: vec2f, belongs: vec4f, dx: vec2f, dy: vec2f) -> vec2f {
  if (carried.z <= 0.0) { return vec2f(0.0); }
  let q = belongs.xy - carried.xy;
  let d = abs(q - square.xy) / square.z;
  let known = smoothstep(0.0, 0.6, belongs.w) * (1.0 - smoothstep(0.85, 1.0, max(d.x, d.y)));
  if (known <= 0.0) { return vec2f(0.0); }
  let v = known * textureSampleGrad(froth, smp, q * square.w, 0, dx * square.w, dy * square.w);
  if (max(max(v.x, v.y), v.w) < 0.002) { return vec2f(0.0); }
  let f = floats_at(web, smp, carried.xy, v, belongs.z, belongs.xy, dx, dy, way);
  return vec2f(f.share, f.thick);
}`,[waterCode]))('below_whitecaps')
// A texture that was made without three.
const outside=(gpu,layered)=>texture(Object.assign(new T.ExternalTexture(gpu),{isArrayTexture:layered,colorSpace:T.NoColorSpace,name:gpu.label}),vec2(0))

class UndersideLighting extends T.LightingModel{
  direct({lightNode,lightColor,reflectedLight}){
    if(lightNode?.light?.isDirectionalLight)reflectedLight.directSpecular.addAssign(lightColor.mul(this.sun))
  }
}
class UndersideMaterial extends T.NodeMaterial{
  static get type(){return 'WaterUndersideMaterial'}
  setupLightingModel(){const m=new UndersideLighting();m.sun=this.sunNode;return m}
}

// medium: uniforms and textures of what the water is and what falls into it (below.js).
export function waterUnderside({fields,tiles,foam,waves,ripples,surface,scene,open=null,medium:M}){
  const u=surface.uniforms,n=fields.nodes,w=waves.uniforms,motion=surface.motion
  const material=new UndersideMaterial()
  Object.assign(material,{name:'water from below',transparent:true,depthWrite:true,blending:T.NoBlending,side:T.BackSide,fog:false,lights:true})
  material.positionNode=surface.position
  const drawn=varying(tiles.depth.greaterThan(0).select(1,0),'waterDrawnBelow')
  const p=positionWorld.xz,dx=p.dFdx(),dy=p.dFdy(),foot=dx.length().mul(dy.length()).sqrt()
  const S=readWater({surfaces:n.surface,states:n.state,smp:fields.smp,p,foot,grids:fields.grids,clock:fields.clock,beyond:fields.beyond}).toVar()
  const depth=S.y.max(0),flow=readFlow({after:S.x}).toVar(),state=readState({after:S.x}).toVar(),drift=readDrift({after:S.x}).toVar(),speed=flow.xy.length()
  material.maskNode=drawn.greaterThan(.001).and(S.y.greaterThan(.0012))
  const near=ripples?readRipple({ripples:ripples.node,smp:fields.smp,p,dx,dy,grid:ripples.grid}).toVar():vec4(0)
  const beyond=ripples?rippleShare({p,grid:ripples.grid}).oneMinus():float(1)
  const gain=waveGain({room:depth,depth,speed:windRuns({speed,depth,level:S.x,tide:fields.tide}),turbulence:state.w,made:vec2(0),wind:u.shelter.mul(windShare({p,gust:w.gust})),rough:w.rough,blur:waves.carried?windBlown({blur:w.blur,level:S.x,tide:fields.tide,inland:w.inland}):w.blur}).mul(vec4(1,beyond,beyond,1)).toVar()
  // (Which water is there now, where the waves of a sea carry it to and fro.)
  const own=(waves.carried?belongs({rides:waves.carried.node,waves:waves.node,smp:fields.smp,p,quad:foot.max(.01),carried:waves.carried.grid}):vec4(p,0,0)).toVar()
  const raised=readWaves({waves:waves.node,smp:fields.smp,p:own.xy,dx,dy,gain,drift,weightB:fields.clock.x,tiles:w.tiles,rough:w.rough,blur:w.blur,fine:w.fine,creep:w.creep,ruffled:float(0),open:w.caps.x.lessThan(4)}).toVar()
  const capped=readCaps({after:raised.x,p:own.xy,dx,dy,caps:w.caps,rows:w.rows,long:vec4(0)}).toVar(),ripple=vec3(raised.xy.div(own.z.clamp(-.6,.6).oneMinus()),raised.z).add(vec3(near.yz,near.w)).toVar()
  const slope=S.zw.add(ripple.xy).toVar()
  // (Each direction has half of the slopes too small to see; and how far the
  // slope turns within a pixel, or the rim of the window would be jagged.)
  const across=slope.dFdx().toVar(),along=slope.dFdy().toVar(),unseen=ripple.z.mul(.5).add(across.dot(across).add(along.dot(along)).mul(.16).min(.04)).add(1e-6)
  const variance=vec3(unseen,unseen,0).toVar()
  const dir=positionWorld.sub(cameraPosition).normalize().toVar()
  const mean=rays({dir,slope,variance,noise:float(.5)}).toVar()
  const [skyA,skyB,bedA,bedB]=[0,1,2,3].map(k=>ray({after:mean.x,k:k}).toVar())
  material.sunNode=glitter({dir,sun:u.sun,slope,variance})

  // Of the two ways the light can come only the stronger is looked for in the
  // picture; at the rim, where both count, the other one is made up.
  const mirror=mean.w,outward=mirror.lessThan(.5)
  const down=bedA.xyz.add(bedB.xyz).normalize().toVar()
  const to=cameraViewMatrix.transformDirection(outward.select(mean.xyz,down))
  const seen=sceneMirror({depth:depthCopy,origin:positionView,ray:to,projection:cameraProjectionMatrix,steps:u.march,reach:outward.select(float(400),float(30)),share:float(1)}).toVar()
  const there=colourCopy.sample(seen.xy).level(unseen.mul(4000).max(1).log2().mul(.5).min(4)).rgb.toVar()
  const sky=uniform(1),light=()=>({glow:M.glow,absorb:M.absorb,scatter:M.scatter,onward:M.onward,bed:M.bed,sun:u.sun,sunlight:M.sunlight,fill:M.fill})
  let environment=null
  const rough=unseen.mul(2).sqrt().mul(.5).min(.4)
  const radiance=way=>environment?pmremOf(way):M.glow.level(0).rgb.add(M.fill)
  let lookups=[]
  const pmremOf=way=>{const t=pmremTexture(environment,way,rough);lookups.push(t);return t.rgb.mul(sky)}
  const f=foamLook(foam,fields.smp,{after:capped.x,p,dx,dy,normal:vec3(slope.x.negate(),1,slope.y.negate()).normalize(),sun:u.sun,view:vec3(0,1,0),clock:fields.clock,gain:u.foamGain,grain:M.grain})
  // (A pixel covers more of the water along the wind where the waves draw it together; not here.)
  const square=uniform(new T.Vector4(0,0,1,0)),carried=uniform(new T.Vector4())
  const white=open?whitecaps({froth:outside(open.floats.texture,true),web:outside(open.web.texture,false),smp:fields.smp,square,carried,way:w.rows.xy,belongs:own,dx,dy}).toVar():vec2(0)
  const laid=f.cover.mul(capped.w).toVar(),covers=laid.oneMinus().mul(white.x.oneMinus()).oneMinus().toVar(),thickness=laid.mul(f.thickness).add(white.x.mul(white.y)).div(laid.add(white.x).max(1e-4)).toVar()
  function compose(){
    lookups=[]
    material.emissiveNode=Fn(()=>{
      const air=radiance(skyA.xyz).mul(skyA.w).add(radiance(skyB.xyz).mul(skyB.w)).toVar()
      // (The scene that was drawn has no clouds in its sky, the light of the
      // sky has them.)
      If(outward.and(seen.z.greaterThan(0)).and(seen.w.lessThan(SKY_AWAY-1)),()=>{air.assign(mix(air,there.mul(skyA.w.add(skyB.w)),seen.z))})
      const back=mirrored({surfaces:n.surface,light:M.light,smp:fields.smp,grids:fields.grids,datum:fields.datum,ripples:M.window,p:positionWorld,ray:down,
        seen:vec4(wetted(there,u.wet),outward.select(float(0),seen.z.mul(seen.w.lessThan(1e4).select(1,0)))),away:seen.w,...light()})
      const total=air.add(back.mul(bedA.w.add(bedB.w)))
      const heaped=hangs({heaps:M.heaps,round_:sampler(M.heaps),p:positionWorld,slope:S.zw,drift,clock:fields.clock,sun:u.sun,thickness,absorb:M.absorb})
      return mix(total,throughFoam({thickness,...light()}).mul(heaped),covers)
    })()
    material.colorNode=vec4(0,0,0,1)
    material.needsUpdate=true
  }
  // The sky comes later than this, and another one with the hour.
  function follow(){
    sky.value=scene.environmentIntensity
    if(scene.environment===environment)return
    const first=!environment||!scene.environment
    environment=scene.environment
    if(first)compose();else for(const t of lookups)t.value=environment
  }
  compose()
  const place=vec4(positionWorld,1),now=motion.now.mul(place),then=motion.before.mul(place)
  const restless=smoothstep(.0002,.012,unseen.add(ripple.xy.dot(ripple.xy)))
  const moves=surface.moves({velocity:vec4(now.xy.div(now.w).sub(then.xy.div(then.w)),positionView.z.negate(),restless.mul(.55).add(.05).negate())})
  const mesh=new T.Mesh(tiles.geometry,material)
  mesh.name='water from below';mesh.frustumCulled=false;mesh.renderOrder=-100;mesh.castShadow=false;mesh.receiveShadow=true
  mesh.userData={compileFirst:true,noBounds:true,noDag:true,noField:true,noMerge:true}
  mesh.raycast=()=>{}
  mesh.onBeforeRender=(renderer,s,camera)=>{
    material.mrtNode=renderer.getMRT()?moves:null
    // (Also when it is only compiled: with another sky it is another shader.)
    follow()
    surface.copyScene(renderer,camera)
  }
  // Where that lies now.
  function floats(){if(open){square.value.fromArray(open.floats.squares);carried.value.fromArray(open.floats.foam)}}
  return {mesh,material,follow,floats,dispose(){material.dispose()}}
}
