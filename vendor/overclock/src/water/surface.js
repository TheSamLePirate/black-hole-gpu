// The one surface all water is drawn with. What it looks like comes from
// what the water is (its absorption and scattering), from how much of it
// the eye looks through, and from what it is doing at that place (the
// fields of fields.js); there is no river shader and no sea shader.
//
// Where it sits in the frame: after everything opaque, before everything
// else that is see-through. There the frame stops for a moment: the scene
// drawn so far is copied (scene-copy.js), and passes of the water's own work
// out where in the picture there is water, how it lies there, what foam is on
// it and what it mirrors (picture.js). They draw its depth too, so fog,
// occlusion and reflections that work from the finished frame treat it as a
// surface. What is left for this material is light and colour, once for each
// pixel: a triangle over the whole picture that leaves out what is dry.
import * as T from "../../three/build/three.webgpu.js"
import {wgslFn,vec2,vec3,vec4,float,ivec2,uniform,texture,mix,smoothstep,screenUV,screenSize,screenCoordinate,positionGeometry,positionView,positionWorld,positionViewDirection,cameraViewMatrix,cameraProjectionMatrix,
  cameraProjectionMatrixInverse,cameraWorldMatrix,getViewPosition,cameraPosition,refract,mrt,overrideNodes,wgsl,Fn,If} from "../../three/build/three.tsl.js"
import {compiling} from '../render/three-adapter.js'
import {mirrorRay,mirrorGrain,skyward} from './mirror.js'
import {WaterMaterial,muddied} from './material.js'
import {sceneSoFar,colourCopy,depthCopy} from './scene-copy.js'
import {openWgsl,overWgsl,leftWgsl} from './picture-wgsl.js'
import {wetted} from './wet-ground.js'
import {glitter} from './glitter.js'
import {readCode,belongs,waveLift,waveGain,windBlown,windShare,rippleHeight,readCaustic,readCurrent} from './foam-look.js'
import {caller} from './caller.js'

const open=caller(wgsl(openWgsl,[readCode]))
const found=open('picture_open'),shapeOf=open('picture_shape'),upOf=open('picture_up'),bubblesOf=open('picture_bubbles'),levelOf=open('picture_level'),wallOf=open('picture_wall'),beforeOf=open('picture_before'),waterOf=open('picture_water'),stateOf=open('picture_state'),foamOf=open('picture_foam'),foamLightOf=open('picture_foam_light')
const sunInBulk=open('bulk_sun'),skyInBulk=open('bulk_sky')
// (Its mesh reaches farther than the water does: what is dry there says so in its looks.)
// How much is kept of the way by which level water bends the view (eye: towards the eye, down: on into the water).
// Seen flat, light comes from much nearer than where one would look without water. But all that is shown of the bed is
// taken from the picture without water, and that sees a bank that falls away from the eye flatter still: brought to their right
// place its rows were drawn out, up to twice, and stones that stand in it at their full height became pale pillars (until 28
// December). Nobody can tell that a bed looks a little deeper than it should. So it comes no nearer than by one
// depth of the water: a tenth of the way is kept five degrees above the water, a fifth at ten, half at eighteen, all from 28 on.
export const bentWgsl=`fn water_bent(eye: vec3f, down: vec3f) -> f32 {
  let nearer = length(eye.xz) / max(abs(eye.y), 0.02) - length(down.xz) / max(-down.y, 0.05);
  return min(1.0, 1.0 / max(nearer, 0.001));
}`
const bentOf=wgslFn(bentWgsl)
const coverOf=wgslFn(overWgsl,[wgsl(leftWgsl)])
const footOf=open('picture_foot'),turnOf=open('picture_turn'),mirrorOf=open('picture_seen')

// look: what is in the water, in numbers (looks.js `waterLook`).
// picture: what the water's own passes found out (picture.js).
// memory: the finished picture of the frame before (mirror-memory.js).
// caustics: the net of light under the ripples (caustics.js).
// looks: what it is made of place by place (look-maps.js), if not all alike.
// nearby: the light from around it (light-map.js).
export function waterSurface({fields,tiles,waves,picture,ripples=null,caustics=null,memory=null,nearby=null,look,looks=null,shelter=1,mirror=24,reach=4000,wet=.6,heaps=1}){
  const u={
    absorption:uniform(new T.Vector3()),scattering:uniform(new T.Vector3()),onward:uniform(10),silt:uniform(new T.Vector3()),siltAbsorption:uniform(new T.Vector3()),mudAbsorption:uniform(new T.Vector3()),mudScattering:uniform(new T.Vector3()),
    ior:uniform(1.333),shelter:uniform(shelter),rain:uniform(0),foamGain:uniform(1),wet:uniform(wet),stir:uniform(.8),grain:uniform(1),milk:uniform(12),sun:uniform(new T.Vector3(0,1,0)),
    // Steps of the march for what the water mirrors, how far it goes, and share of it; share of the small waves; share of the net of light.
    march:uniform(mirror,'int'),reach:uniform(reach),images:uniform(1),dry:uniform(1),streaks:uniform(16),vague:uniform(.5),small:uniform(1),net:uniform(1),
    // How soft the outlines are of what it mirrors: 1 as a pixel is wide, 0 each pixel by itself.
    soft:uniform(1),
    // How high the lumps of whipped water stand; 0: it is as flat as its mesh.
    heaps:uniform(heaps),
    // 0: the scene drawn so far was not copied, as nobody seems to see this
    // water (sight.js). Until the next frames know better it shows its own
    // colour and the sky.
    copied:uniform(1),
    // How muddy the river near the eye is, for what flies through the air (falls.js, spray.js).
    muddy:uniform(0),
    // How white a surf is all over: 0 as everyday, 1 in a gale.
    surf:uniform(0)
  }
  const motion={now:uniform(new T.Matrix4()),before:uniform(new T.Matrix4()),seconds:uniform(0)}
  const material=new WaterMaterial({transparent:true,depthTest:false,depthWrite:false,blending:T.NoBlending,metalness:0})
  material.name='water'
  // Light from around it, for what is in the water and the foam on it: from
  // the volume alone, blended by the hardware (scene/three-light.js). Three
  // reads; the screen's own gather, sixteen and more, is for solid things.
  material.userData={irradianceFilter:'linear',irradianceScreenWeight:0}
  material.irradianceSamplerNode=fields.smp
  if(nearby)material.nearby=volume=>nearby.read(volume,place.xz)
  function set(values){
    for(const [k,v] of Object.entries(values)){
      if(!u[k])throw RangeError('Water has no '+k)
      if(v===undefined)continue
      if(Array.isArray(v))u[k].value.fromArray(v);else u[k].value=v
    }
    material.ior=u.ior.value
  }
  set(look)

  // ------------------------------------------------------------- geometry
  // The level of the fields, and on it the height of the wind's waves and of
  // the ripples as far as the corners of the mesh can follow them: for the
  // view from below (underside.js) and for the waterline (below.js). What is
  // seen from above draws the same mesh with the same functions (picture.js).
  const n=fields.nodes,w=waves.uniforms
  function lift(p,quad,level,depth,layer){
    const own=waves.carried?belongs({rides:waves.carried.node,waves:waves.node,smp:fields.smp,p,quad,carried:waves.carried.grid}):vec4(p,0,0)
    const wind=waveLift({waves:waves.node,states:n.state,smp:fields.smp,p,belongs:own,quad,level,depth,layer,grids:fields.grids,clock:fields.clock,tide:fields.tide,
      wind:u.shelter,gust:w.gust,tiles:w.tiles,rough:w.rough,blur:waves.carried?windBlown({blur:w.blur,level,tide:fields.tide,inland:w.inland}):w.blur,near:ripples?ripples.grid:vec4(0)})
    return ripples?wind.add(rippleHeight({ripples:ripples.node,smp:fields.smp,p,quad,grid:ripples.grid}).mul(depth.greaterThan(0).select(1,0))):wind
  }

  // ------------------------------------------------- what is in this pixel
  const seen=picture.nodes,at=ivec2(screenCoordinate.xy).toVar()
  const here=found({aways:seen.aways,looks:seen.looks,whites:seen.whites,at}).toVar(),away=here.x
  // Where it is: on the way through the pixel, as far as the water is there.
  const P=cameraProjectionMatrix,lens=vec2(P.element(0).x,P.element(1).y)
  const inView=vec3(screenUV.mul(vec2(2,-2)).add(vec2(-1,1)).add(P.element(2).xy).div(lens),-1).mul(away).toVar()
  const place=cameraWorldMatrix.mul(vec4(inView,1)).xyz.toVar(),p=place.xz
  // (Whatever else asks where it is, light and shadow, fog and air, asks for
  // the water, not for the triangle.)
  material.vertexNode=vec4(positionGeometry.xy,0,1)
  material.contextNode=overrideNodes([[positionView,inView],[positionWorld,place],[positionViewDirection,inView.normalize().negate().toVar()]],null,'fragment')
  material.dryNode=here.y.lessThan(.5)
  const shape=shapeOf({after:away}).toVar(),faces=upOf({after:away}).toVar(),up=faces.xyz
  // A wall of water, how far under its top this is, and of a wave that turns
  // over (barrels.js: `rolled`) its lip and how much of the sky is seen there.
  const rolled=faces.w,wall=wallOf({after:away}).toVar(),lip=wall.z,sky=wall.w,before=beforeOf({after:away}).toVar()
  const water=waterOf({after:away}).toVar(),unseen=water.x,depth=water.y
  const state=stateOf({after:away}).toVar(),cling=state.z
  const f=foamOf({after:away}).toVar(),white=f.z,lit=foamLightOf({after:away}).toVar(),albedo=lit.x,occlusion=lit.y
  // Such a wave leaves its foam to the sea around it: how much of what is white there
  // stands up in a mass of its own.
  const mass=rolled.mul(lit.w.oneMinus()).toVar()
  const own=looks?looks.nodes(p):u
  const toEye=cameraPosition.sub(place).normalize().toVar(),focal=lens.y.abs().mul(screenSize.y).mul(.5).toVar()
  const wide=float(2).div(screenSize.mul(lens)).toVar()
  const foot=footOf({dir:place.sub(cameraPosition).div(away),right:cameraWorldMatrix.element(0).xyz.mul(wide.x),down:cameraWorldMatrix.element(1).xyz.mul(wide.y.negate()),away}).toVar(),dx=foot.xy,dy=foot.zw
  // How far the slope turns from this pixel to the next.
  const turned=turnOf({aways:seen.aways,looks:seen.looks,at,away,foot}).toVar(),spread=turned.xy.length().max(turned.zw.length()).toVar()

  // -------------------------------------------------------- what lies under it
  // What the water is made of sends light back or swallows it (Kubelka and
  // Munk: a layer that does both, over the bed). Bubbles take nothing away,
  // they only turn it round: a tenth of air sends most of it back within a
  // hand's breadth, coloured by the way it made between them. Grains from
  // the bed take what the bed takes: full of them the water looks like the
  // bed without its detail. Of what comes up half is mirrored back down by
  // the surface and tries again.
  // Silt, or below nothing the mud of a flood (flow-wgsl.js `stirred_in`).
  const air=water.z,mud=water.w.negate().max(0).toVar(),milk=air.mul(air).mul(u.milk).toVar()
  const stirred=water.w.max(0).mul(u.stir).toVar()
  const scatter=own.scattering.add(own.silt.mul(stirred)).add(u.mudScattering.mul(mud)).add(milk).toVar()
  // What a pixel and two of its neighbours lean together. Ripples may be hardly wider than a pixel. Then
  // the picture of the bed would be broken into grains by each for itself, and where one turns away
  // from the eye, along a line much thinner than a pixel, a whole pixel would mirror everything. So the light
  // is bent by all three together, and how much they mirror goes by that as well: rest is how
  // much they differ, and counts with the ripples that are too small to see.
  const bend=turned.xy.add(turned.zw).div(3).toVar(),rest=turned.dot(turned).div(3).sub(bend.dot(bend)).max(0).mul(rolled.oneMinus())
  const leans=up.xz.div(up.y.max(.05)).sub(bend),lies=mix(vec3(leans.x,1,leans.y).normalize(),up,rolled).toVar()
  const down=refract(toEye.negate(),lies,float(1).div(u.ior)).toVar()
  // The ground a pixel at a time decides where the water ends. What it holds
  // and what floats on it fades out there. Its skin does not: a sheet as thin
  // as a coin mirrors as much as a lake, and so does the film that it leaves
  // on the ground beside it (wet-ground.js).
  const cover=smoothstep(.0012,.012,depth).toVar()
  const under=Fn(()=>{
    const path=depth.div(down.y.negate().max(.25)).toVar()
    const bed=place.add(down.mul(path))
    const clip=P.mul(cameraViewMatrix.mul(vec4(bed,1)))
    const aside=clip=>clip.xy.div(clip.w.max(.05)).mul(vec2(.5,-.5)).add(.5).sub(screenUV).mul(smoothstep(0,.03,depth))
    const off=aside(clip).toVar()
    // (Only of what level water does: ripples and the fronts of waves bend the view as they should.)
    const calm=refract(toEye.negate(),levelOf({after:away}).xyz,float(1).div(u.ior)).toVar()
    const seat=P.mul(cameraViewMatrix.mul(vec4(place.add(calm.mul(depth.div(calm.y.negate().max(.25)))),1))).toVar()
    off.subAssign(aside(seat).mul(bentOf({eye:toEye,down:calm}).oneMinus()).mul(rolled.oneMinus()))
    const room=screenUV.min(screenUV.oneMinus()),limit=room.x.min(room.y).mul(.5).min(.1)
    // A sample in front of the water or above it is not under it. Blend the
    // colours, not the coordinates: nothing sweeps over a dry stone.
    const passes=to=>{
      const hit=getViewPosition(to,depthCopy.sample(to).level(0).r,cameraProjectionMatrixInverse)
      return smoothstep(0,.04,place.y.sub(cameraWorldMatrix.mul(vec4(hit,1)).y)).mul(smoothstep(0,.035,inView.z.sub(hit.z)))
    }
    const bend=off.mul(limit.div(off.length().max(1e-5)).min(1)).toVar()
    const to=screenUV.add(bend).toVar(),valid=passes(to).toVar()
    // (Where the bent view would meet a stone or a leaf that stands before the water it is bent less:
    // it turns back at that thing's outline, and halfway to it is not bent any more. Not bent at all
    // there the bed was torn along every outline; held at the outline, drawn out into streaks.)
    If(valid.lessThan(.9),()=>{
      const least=float(0).toVar(),most=float(1).toVar()
      for(let i=0;i<4;i++){
        const half=least.add(most).mul(.5).toVar(),fits=passes(screenUV.add(bend.mul(half))).toVar()
        If(fits.greaterThan(.5),()=>{least.assign(half);valid.assign(fits)}).Else(()=>{most.assign(half)})
      }
      to.assign(screenUV.add(bend.mul(least.mul(2).sub(1).max(0))))
    })
    // A piece of the bed wider than a pixel comes through one pixel of a ripple.
    // And water that is full of grains turns the light a little at each of
    // them: what lies in it has no sharp outline.
    const cloudy=scatter.y.mul(path),blurred=cloudy.sqrt().mul(.4).mul(cloudy.mul(-12).exp().oneMinus().smoothstep(.6,.97))
    const broad=spread.mul(.25).max(blurred).mul(path).div(away.max(.2)).mul(focal).max(1).log2().min(4)
    // (Where nothing but open sky is behind it the water shows none of that, `bare` below: so nobody
    // asks for the clouds in it here, as falling water does with `seenThrough`.)
    const behind=(uv,level)=>colourCopy.sample(uv).level(level).rgb
    return vec4(mix(behind(screenUV,broad.min(2)),behind(to,broad),valid),path)
  })().toVar()
  const path=under.a
  const thick=path.add(depth).mul(.5).mul(scatter).mul(cling).toVar()
  // (Light that is thrown about goes a longer way than one that goes straight.)
  const longer=thick.div(thick.add(1)).mul(milk.div(scatter).mul(.8).add(.9)).add(1)
  const absorbed=own.absorption.add(own.siltAbsorption.mul(stirred)).add(u.mudAbsorption.mul(mud)).toVar()
  const lost=absorbed.mul(longer).div(scatter).max(.001).toVar()
  const root=lost.mul(lost.add(2)).sqrt().toVar(),gone=root.mul(thick).mul(-2).exp().toVar()
  const whole=lost.add(1).mul(gone.oneMinus()).add(root.mul(gone.add(1))).reciprocal().toVar()
  const back=gone.oneMinus().mul(whole).toVar(),through=root.mul(whole).mul(2).pow2().mul(gone).div(back.mul(-.6).add(1))
  // (Where a scene has drawn no ground under the water, or ends it somewhere,
  // the water looks as it does over sand.)
  const bare=here.z
  const body=back.mul(.5).div(back.mul(-.48).add(1)).add(through.mul(vec3(.19,.155,.095).mul(bare))).toVar()
  // Into a wall of water one looks from the side. What lights it comes in from
  // above, through its top and its back, and fades on the way down to where one
  // looks: so the front of a wave is bright green under its crest and dark at
  // its foot, whichever way it faces. And what is thrown on in the water goes
  // mostly on ahead: with the sun behind it the wave glows.
  const into=lost.add(1).mul(scatter).mul(path).negate().exp().oneMinus().div(lost.add(1)).mul(root.mul(scatter).mul(wall.y).negate().exp()).toVar()
  const within=into.mul(.5).div(into.mul(-.48).add(1)).mul(wall.x)

  // ------------------------------------------------------------- surface
  const normal=cameraViewMatrix.transformDirection(up).normalize().toVar()
  const bubbly=bubblesOf({after:away}).xyz.toVar()
  material.normalNode=mix(normal,cameraViewMatrix.transformDirection(bubbly),white).normalize()
  const cosine=normal.dot(inView.normalize().negate()).clamp()
  const f0=u.ior.sub(1).div(u.ior.add(1)).pow2()
  // (Of the ripples too small to see one by one each mirrors as it leans itself, and those that
  // face away from the eye gain more by that than the others lose. All together they mirror up to
  // half as much again as one that leans as they do in the mean: within .04 of the sum over all.)
  const flat=lies.dot(toEye).clamp().oneMinus().toVar()
  const fresnel=mix(f0,float(1),flat.pow(3).mul(flat.mul(flat).add(unseen.add(rest).mul(3))).min(1)).mul(cling)
  material.specularIntensityNode=mix(cling,float(1),white)
  const ray=mirrorRay(inView,normal).toVar()
  const clear=white.oneMinus()
  // How wide a cone of the scene one pixel mirrors: across a bent surface, and
  // in the ripples too small to see one by one.
  const turn=spread.mul(spread).add(unseen.mul(1.5)).sqrt().mul(2).toVar()
  // (Where that reaches above the picture the sky comes from the environment.)
  const met=mirrorOf({seens:seen.seens,aways:seen.aways,at,away,foot,soft:u.soft}).toVar(),far=met.y
  // A facet that leans towards the eye or away from it moves the image up and
  // down, one that leans to the side hardly moves it where the eye looks flat
  // over the water. So what far water mirrors is drawn out into columns.
  const upward=cameraViewMatrix.transformDirection(vec3(0,1,0))
  // (No part of it below the horizon.)
  const end=inView.add(ray.add(upward.mul(turn.mul(.5).sub(ray.dot(upward)).max(0))).mul(far)).toVar()
  // Where that is in the picture, the way up from there, and how far up and
  // down the water gathers.
  const onto=q=>{const c=P.mul(vec4(q,1)).toVar();return c.xy.div(c.w.max(1e-4)).mul(vec2(.5,-.5)).add(.5)}
  const shows=()=>{
    const uv=onto(end).toVar(),axis=onto(end.add(upward.mul(end.z.mul(.02)))).sub(uv).mul(screenSize).add(vec2(0,1e-5)).normalize().toVar()
    return {uv,axis,tall:turn.mul(far.div(far.add(away).max(.1))).mul(focal).clamp(1,420)}
  }
  // Where the last finished picture showed that place, and whether it did: a
  // fast turn brings in places at the side that it never had.
  const was=motion.before.mul(cameraWorldMatrix.mul(vec4(end,1))).toVar()
  const to=was.xy.div(was.w.max(1e-4)).mul(vec2(.5,-.5)).add(.5).toVar()
  const there=memory?memory.on.mul(was.w.greaterThan(.05).select(1,0)).toVar():null
  // (What lies beside this picture lay beside the last one too, and both go on
  // there as their rims were, see `mirrored`. So the last one is only missing
  // where the place was farther out than it is now. And along the upper edge
  // the depths tell how much of a far ridge stands before the sky, see `skyIn`.)
  const out=q=>q.negate().max(q.sub(1)).max(0),aim=onto(end).toVar(),missed=out(to).sub(out(aim)).toVar()
  const top=smoothstep(0,.02,to.y).max(smoothstep(0,4,aim.y.negate().mul(screenSize.y))).max(smoothstep(400,60,far))
  const shown=memory?smoothstep(.02,0,missed.x.max(missed.y)).mul(top).mul(there).toVar():float(1)
  // Clouds in space are laid over a picture at its end. So the sky beside the
  // last one is taken from the environment, which has them; the scene drawn
  // so far has only blue there. Where some of the
  // rays end on land and some in the sky, the mean of their ways tells how many.
  // (Along the outline of a mountain that mean is too near. So the copy is
  // asked at eight places of what the water gathers from it: in the first
  // picture after a cut a lake at dusk had a blue glow around the clouds.)
  const beside=memory?shown.oneMinus().mul(memory.clouded).toVar():null
  // How much of each quarter is open sky, from below upwards.
  const skyIn=memory?Fn(()=>{
    // (Land that damp air hides counts as sky: the copy has it without.)
    const four=vec4(smoothstep(4e3,1.9e4,far).max(far.mul(memory.dull).negate().exp().oneMinus())).toVar(),{uv,axis,tall}=shows(),high=axis.mul(tall).div(screenSize).toVar()
    If(beside.greaterThan(.001),()=>{
      const sky=t=>{const z=depthCopy.sample(uv.add(high.mul(t))).level(0).r;return z.equal(1).or(z.equal(0)).select(.5,0)}
      four.assign(four.max(vec4(sky(-.4375).add(sky(-.3125)),sky(-.1875).add(sky(-.0625)),sky(.0625).add(sky(.1875)),sky(.3125).add(sky(.4375)))))
    })
    return four
  })().toVar():null
  const image=met.x.mul(u.dry).mul(memory?skyIn.dot(vec4(.25)).mul(beside).oneMinus():1).toVar()
  // How the slope varies within a pixel: what is too small to see, and how
  // far it turns from one side of the pixel to the other, or a thin bright
  // line would break up into dots. (And the sun has a size: a disc a quarter
  // of a degree in radius, in slopes of the mirror half of that.)
  const facets=float(.000003).add(unseen).add(turned.dot(turned).mul(.16).min(.04)).pow(.25)
  // Light that comes out of foam has gone a hand's breadth through the water
  // between its bubbles, and further where it comes out of a hollow or of a
  // thin veil: that is why white water has green and blue shadows.
  const veil=smoothstep(mix(.36,.42,mass),mix(.68,.8,mass),albedo).oneMinus().toVar(),hollow=veil.max(occlusion.oneMinus().mul(1.6).mul(mass.oneMinus())).min(1)
  // (White water that stands up sends it back from deeper in. How much that tints it
  // goes with the root of what the water swallows on a metre: much in the hollows, next to nothing
  // on top, which is the whitest of all when one looks down on a surf. Full of the foam of others
  // it is so thick that light does not get far.)
  // (Sand that is stirred up sinks out of foam: that stays white on brown water.)
  const between=own.absorption.add(own.siltAbsorption.mul(stirred).mul(.3)).mul(hollow.mul(.4).add(.12).add(occlusion.oneMinus().mul(mass))).add(own.absorption.sqrt().mul(mass.mul(occlusion.mul(-.17).add(.2)))).mul(before.mul(mass).mul(-.7).add(1)).mul(mass.mul(-.75).add(1)).negate().exp()
  const foamed=muddied(albedo,mud,hollow).toVar(),froth=foamed.mul(between).toVar()
  material.colorNode=vec4(froth.mul(white),1)
  // What comes out of the depth was thrown about there, over some metres: it
  // does not know which way the ripple leans that it comes out through. But what is full of
  // bubbles or of mud throws the light back within a hand's breadth, and so it has the light and
  // the dark sides of its lumps and ripples as anything solid. (And
  // the front of a wave with the sun behind it is lit from within.)
  material.bodyNode=body.mul(wall.x.oneMinus()).mul(cover).mul(clear)
  material.levelNode=cameraViewMatrix.transformDirection(mix(levelOf({after:away}).xyz,up,scatter.y.div(scatter.y.add(4)))).normalize()
  const sunward=refract(u.sun.negate(),vec3(0,1,0),float(1).div(u.ior)).dot(down.negate()).max(0)
  // (Most of it comes through the foam on it as well.)
  // (Not where it is full of bubbles: those send it back where it came in.)
  material.withinNode=within.mul(cover).mul(white.mul(-.45).add(1)).mul(smoothstep(.15,.75,air).mul(-.8).add(1))
  // And what stands inside of one that turns over is lit through its roof.
  material.roofNode=mix(absorbed.add(scatter.mul(.5)).mul(-.5).exp().mul(.45).add(.05),vec3(1),sky)
  // (A front of white water sends out what came into it from all the sky over it, as the
  // clumps on it do, and from the foam before it: `around`. Where its drops are few one sees the
  // water between them, and that is full of bubbles and no hole. And into its hollows comes what
  // stands around them sends out, that is whiter than they are. A bore that runs up a beach is
  // lit the same way, by wet sand before it and by the foam of the waves before.)
  const behind=body.mul(between).mul(mass.mul(-.8).add(1)),sent=froth.add(froth.oneMinus().pow2().mul(behind).div(froth.mul(behind).oneMinus())).toVar()
  const steep=rolled.oneMinus().mul(own.grain.clamp().oneMinus()).toVar(),piled=steep.mul(smoothstep(.02,.25,bubbly.y.oneMinus()))
  const stands={share:white.mul(mass.add(piled)),sends:sent.mul(skyInBulk({open:occlusion,white:sent.max(between.mul(.7))})),sees:bubbly.y.mul(.5).add(.5).mul(sky),below:bubbly.y.oneMinus().mul(.5).mul(before.mul(.75).add(steep.mul(u.surf.mul(.3).add(.3))))}
  // (What drifts in it throws that about on its way: a brown wave does not glow.)
  const straight_=scatter.y.mul(wall.y.add(path.min(1).mul(.5))).mul(-4).exp()
  material.aheadNode=sunward.pow(3).mul(9).add(sunward.mul(1.5)).mul(straight_).add(1)
  // Through the lip of a wave that turns over comes the sky behind it.
  material.lipNode=absorbed.add(scatter.mul(.5)).mul(path.add(.03)).negate().exp().mul(lip).mul(.45).mul(clear)
  material.roughnessNode=mix(facets,float(.72),white)
  material.waterNode=clear
  material.mirrorNode=fresnel
  material.glintNode=f.w
  // White water is no wall: on the side away from the sun some of the light
  // comes through that went in on the other, green from the way it made. And
  // a side that looks at the sunlit water in front of it has light from there,
  // more of it than the blue sky gives. (A wave that turns over has it from what the breakers
  // ahead of it left: the foam that is read there is that of the place its water came from.)
  // What went in is what fell on the level and on the back of the wave: little
  // from a sun that stands low, and next to none where the foam lies flat.
  const fell=u.sun.y.max(0).add(u.sun.y.pow2().oneMinus().max(0).sqrt().mul(.25)).mul(1.15).min(1)
  const upright=mix(u.sun.y.mul(2).clamp(),float(1),smoothstep(.15,-.25,up.dot(u.sun)))
  // (And through the lip of a wave, that has the sun right behind it, more.)
  const thrown=smoothstep(.35,-.35,bubbly.dot(u.sun)).mul(.17).mul(fell).mul(upright),facing=bubbly.y.oneMinus().mul(.5).mul(u.sun.y.max(0)).mul(body.add(mix(state.x.min(1).mul(.3),before.mul(.75),rolled)))
  // (A wave that has turned white as a whole: all of the sun in it is here.)
  const seen_=smoothstep(0,.3,sky).mul(.62).add(.38)
  // (The sand that it stirs up stays low: most of what is up here is water and air.)
  const bulk=sunInBulk({sees:lit.z.mul(2).sub(1),fades:own.absorption.add(own.siltAbsorption.mul(stirred).mul(.35)).add(u.mudAbsorption.mul(mud)).mul(120).sqrt(),deep:wall.y,thin:lip,among:white}).mul(seen_).mul(between)
  material.glowNode=mix(own.absorption.mul(-.4).exp().mul(thrown),bulk,mass).add(facing).mul(foamed).mul(white).div(Math.PI)
  material.sparkle=(cosine,width)=>glitter({p:p.add(up.xz.mul(place.y).mul(rolled)),dx,dy,cosine,width,time:fields.clock.w})
  // Where the march met something the sky is not what is mirrored. (And what
  // a wall of water mirrors of the water before it is darker than the sky, if that is not white.)
  const looksDown=smoothstep(.1,-.25,place.sub(cameraPosition).normalize().reflect(up).y).mul(rolled)
  material.skyShareNode=mix(image.oneMinus().mul(looksDown.mul(before.oneMinus()).mul(-.65).add(1)),occlusion,white).mul(sky)
  material.skyRayNode=skyward(ray,facets)
  material.aoNode=mix(float(1),occlusion,white.mul(mass.oneMinus()))
  material.shadeNode=mix(float(1),mix(lit.z,1,rolled).mul(mass.oneMinus()),white).mul(seen_)
  const bed=wetted(under.rgb,u.wet).mul(u.copied.sub(bare)).mul(through).mul(fresnel.oneMinus()).mul(clear).mul(lip.oneMinus()).toVar()
  // What stands in the water has no black side as it would in the air: light
  // comes to it from the bed beside it and from all that drifts in the water.
  const around=scatter.y.mul(path).mul(-1.2).exp().oneMinus().mul(.5).add(.16)
  material.fill={there:under.rgb,share:own.absorption.mul(-.6).exp().mul(through).mul(around).mul(fresnel.oneMinus()).mul(clear).mul(u.copied.sub(bare)).toVar()}
  const current=readCurrent({states:n.state,smp:fields.smp,p,grids:fields.grids}).toVar()
  if(caustics){
    const lies=p.add(down.xz.div(down.y.negate().max(.25)).mul(depth))
    const gainOf=speed=>waveGain({room:depth,depth,speed,turbulence:0,made:vec2(0),wind:u.shelter.mul(windShare({p,gust:w.gust})),rough:w.rough,blur:w.blur}).mul(u.small)
    // (What is stirred up in it throws the sun's light about before it gets down: no net
    // of light under the brown water of a beach.)
    // (Six times what it sends back: grains throw most of the light on ahead, only a
    // little aside, and that is enough to blur a net.)
    const straight=scatter.y.mul(depth).mul(-6).exp()
    const netOf=(speed,foot)=>readCaustic({net:caustics.node,waves:waves.node,tiles:w.tiles,rough:w.rough,gain:gainOf(speed),away_:cameraPosition.sub(place).length(),smp:fields.smp,bed:lies,h:depth,sun:u.sun.mul(u.net),foot,grid:ripples.grid,corner:ripples.corner})
    // (Only where the bed shows: under foam, out at sea and where the surface mirrors nearly all
    // there is nothing that a net could lie on. What others ask for as well comes before the question.)
    const net=Fn(()=>{
      const speed=current.length().toVar(),foot=dx.length().mul(dy.length()).sqrt().max(spread.mul(spread).add(unseen).sqrt().mul(depth).mul(.25)).toVar(),light=float(1).toVar()
      If(bed.r.max(bed.g).max(bed.b).greaterThan(.0025),()=>{light.assign(netOf(speed,foot).sub(1).mul(straight).add(1))})
      return light
    })()
    material.bedNode=vec4(bed,net)
  }
  const mirrored=Fn(()=>{
    const colour=vec3(0).toVar()
    If(image.mul(fresnel).mul(clear).mul(u.images).greaterThan(.002),()=>{
      const {uv,axis,tall}=shows(),broad=tall.mul(cosine.max(u.streaks.reciprocal())).clamp(1,128)
      // What lies outside the picture nobody has seen. Its rim goes on there,
      // and the farther outside the less sharp it is: drawn on as it is, a wood
      // that the upper edge cuts off would stand in a calm lake like a pane of
      // glass, with every branch at the edge as a straight line.
      const out=uv.sub(uv.clamp()).abs().mul(screenSize).mul(u.vague).toVar()
      const gx=vec2(axis.y,axis.x.negate()).mul(broad.max(out.y)).div(screenSize).toVar(),gy=axis.mul(tall.max(out.x)).div(screenSize).toVar()
      if(!memory){colour.assign(colourCopy.sample(uv).grad(gx,gy).rgb);return}
      // Where the ray ended, as the last finished picture showed it: with the
      // falling water and the spray in front of the rock. Beside it the scene
      // drawn so far stands in for it. That has no mist yet, so land that lies
      // in it or behind clouds goes on as the last picture had it at its rim.
      const last=memory.node.sample(to).grad(gx,gy).toVar(),over=to.y.negate().max(0).mul(screenSize.y).toVar()
      // (Where clouds hide the land at the upper edge they hide more of it
      // higher up: their border leans over it there, as the outline of a hill
      // leans towards the sky, see water_mirror_above. So the place asks how
      // much cloud there is at the edge as far to both sides as it is above.)
      If(over.greaterThan(1).and(memory.clouded.greaterThan(.5)),()=>{
        const step=over.mul(.5).div(screenSize.x).toVar(),light=last.mul(1e-3).toVar(),all=float(1e-3).toVar()
        for(const k of [-2,-1,0,1,2]){
          const c=memory.node.sample(vec2(to.x.add(step.mul(k)),0)).grad(gx,gy).toVar(),w=c.a.oneMinus().pow2().mul(k*k>1?.5:1).toVar()
          light.addAssign(c.mul(w));all.addAssign(w)
        }
        last.assign(mix(last,light.div(all),memory.node.sample(vec2(to.x,0)).grad(vec2(step.mul(4),0),gy).a.pow4().oneMinus()))
      })
      const known=shown.max(smoothstep(.1,.4,last.a.oneMinus()).mul(smoothstep(60,400,far)).mul(there)).toVar()
      colour.assign(last.rgb)
      If(known.lessThan(.999),()=>{
        const drawn=colourCopy.sample(uv).grad(gx,gy).rgb.toVar()
        // (Of a gap between mountains only the mountains, see `image`.)
        If(beside.mul(skyIn.dot(vec4(1))).greaterThan(.01),()=>{
          const land=vec4(0).toVar()
          ;[skyIn.x,skyIn.y,skyIn.z,skyIn.w].forEach((sky,k)=>land.addAssign(vec4(colourCopy.sample(uv.add(gy.mul(k*.25-.375))).grad(gx,gy.mul(.25)).rgb,1).mul(sky.oneMinus())))
          drawn.assign(land.rgb.div(land.a.max(.01)))
        })
        colour.assign(mix(drawn,last.rgb,known))
      })
    })
    return colour
  })()
  material.emissiveNode=bed.add(mirrored.mul(image).mul(fresnel).mul(clear))
  material.reflectorNode=vec4(material.normalNode,material.roughnessNode.max(.02))

  // Where this pixel was a frame ago, for the temporal filter: foam goes
  // with the water, the rest keeps to its place. And how much of it is new
  // by itself (a negative fourth number, see history.js): on moving water
  // the same place never looks the same twice.
  const went=vec4(place.sub(vec3(current.x,0,current.y).mul(motion.seconds).mul(smoothstep(.15,.6,white))),1)
  const now=motion.now.mul(vec4(place,1)),then=motion.before.mul(went)
  const moves=mrt({velocity:vec4(now.xy.div(now.w).sub(then.xy.div(then.w)),away,state.w.mul(.55).add(.05).negate())})
  material.mrtNode=moves

  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
  const mesh=new T.Mesh(geometry,material)
  mesh.name='water'
  mesh.frustumCulled=false
  mesh.renderOrder=-100
  mesh.castShadow=false;mesh.receiveShadow=true
  mesh.userData={compileFirst:true,noBounds:true,noDag:true,noField:true,noMerge:true}
  mesh.raycast=()=>{}
  let main=null,done=-1
  mesh.onBeforeRender=(renderer,scene,camera)=>{
    // Only the main view asks for motion; a mirror or a probe has one target.
    material.mrtNode=renderer.getMRT()?moves:null
    material.follow(scene)
    prepare(renderer,camera)
  }
  // What comes before the first of the water in a picture, once for each: the scene drawn so far is
  // copied and the water's own passes run (picture.js). The wet ground comes after the
  // surface, and asks what that covers.
  function prepare(renderer,camera){
    if(compiling(renderer)||done===renderer.info.render.calls)return
    done=renderer.info.render.calls
    mirrorGrain.value=renderer.getMRT()?.3:0
    copyScene(renderer,camera,(encoder,half,context,copy)=>picture.run({encoder,half,context,copy,camera,uniforms:u}))
  }
  // more: what else to do while the frame stands still (scene-copy.js).
  function copyScene(renderer,camera,more=null){
    if(compiling(renderer))return
    sceneSoFar(renderer,{more,wanted:u.copied.value>0})
    if(camera===main&&u.copied.value)memory?.watch(renderer.getRenderTarget())
  }
  return {mesh,material,uniforms:u,
    // The light of the sky (mist.js), before the material is
    // built: next to the sun the sky it mirrors is held to that (mirror.js).
    // And what stands up white is lit by it: a level place by all of it, an upright one by the
    // half that it sees, and by the white water before it. fill: what other light comes from above.
    around({mean,level,side},fill){
      const s=stands.sees.mul(2).toVar(),falls=side.mul(s.min(1)).add(level.sub(side).mul(s.sub(1).max(0))).add(level.mul(stands.below))
      material.skySun={way:u.sun,around:mean};material.beside={high:u.sun.y.max(0),light:level.add(fill)};material.crowd={share:stands.share,light:falls.add(fill).mul(stands.sends)}
    },
   set,motion,picture,copyScene,prepare,moves:mrt,view(camera){main=camera},
    // How much of a pixel the water covers: 0 where it shows none, less than 1 only at its edge.
    covers:()=>coverOf({aways:picture.nodes.aways,looks:picture.nodes.looks,at:ivec2(screenCoordinate.xy)}),
    // The mesh of tiles.js as it stands in the world, for what draws it itself.
    position:tiles.position.add(vec3(0,lift(tiles.place,tiles.quad,tiles.position.y.sub(fields.datum),tiles.depth,tiles.layer),0)),
    // Where a corner of the mesh near the eye stands: {level, depth}, metres.
    corner(p){
      const quad=float(tiles.finest),found=tiles.at(p,quad).toVar()
      return {level:found.x.add(fields.datum).add(lift(p,quad,found.x,found.y,found.z)),depth:found.y}
    },
    // What it is made of, for tools that time or show one part.
    nodes:{here,shape,water,state,foam:f,under,mirror:met,mirrored},
    dispose(){geometry.dispose();material.dispose();picture.dispose()}}
}
