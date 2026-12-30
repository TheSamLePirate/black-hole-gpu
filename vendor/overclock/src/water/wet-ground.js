// What water leaves on the ground and on stones: a dark band as far as it
// reached, for a few seconds a film that mirrors the sky, on level ground
// the foam that was on it, and around the foot of a fall everything that
// stands in its spray. The live
// window keeps the record (`damp` in surf-wgsl.js); this draws it over
// whatever is there, right after the water, from the depth of the scene drawn
// before that. No ground or stone material has to know about water.
import * as T from "../../three/build/three.webgpu.js"
import {vec2,vec3,vec4,float,uniform,screenUV,screenSize,positionGeometry,texture,cameraPosition,cameraProjectionMatrix,cameraProjectionMatrixInverse,cameraWorldMatrix,
  cameraViewMatrix,getViewPosition,wgsl,wgslFn,Fn,Discard,If,Loop,pmremTexture,mix,smoothstep,uniformArray} from "../../three/build/three.tsl.js"
import {compiling} from '../render/three-adapter.js'
import {sceneSoFar,colourCopy,depthCopy,TOPS} from './scene-copy.js'
import {sceneMirror,mirrorRay,skyward,sunless,SKY_AWAY,waveAhead} from './mirror.js'
import {foamLeft,readCode} from './foam-look.js'
import {puffWgsl} from './mist-wgsl.js'
import {muddied} from './material.js'
import {RUN_DRY} from './flow-wgsl.js'

// Wet ground is darker because light is caught under the water's skin and
// meets the ground again and again: what the ground swallows more of it
// loses more of, so sand turns brown and not grey (a little: .8 green to 1
// red becomes .75).
export const wetted=(lit,share)=>{
  const rest=lit.div(lit.r.max(1e-5)).min(1)
  return lit.mul(share).mul(vec3(1,rest.g.pow(.3),rest.b.pow(.3)))
}

// Thinner than that no water is drawn (`SEEN` in surf-wgsl.js), metres.
const DRAWN='0.0012'

// x how wet, y how much film, z how near the ground is to where the water was
// that left foam on it.
export const dampWgsl=/* wgsl */`
fn water_damp(damps: texture_2d_array<f32>, surfaces: texture_2d_array<f32>, states: texture_2d_array<f32>, smp: sampler, at: vec3f, grids: mat4x4f, datum: f32, tide: vec2f, laps: f32) -> vec4f {
  // From the near square into the wider one, if that is live too.
  let fine = water_damp_in(damps, surfaces, at, grids[0], 0, datum, tide, laps);
  if (fine.w >= 1.0) { return fine; }
  if (grids[1].w > 1.5) {
    let wide = water_damp_in(damps, surfaces, at, grids[1], 1, datum, tide, laps);
    return mix(wide * wide.w, fine, fine.w);
  }
  return mix(vec4f(water_run_dry(states, smp, at.xz, grids), 0.0, 0.0, 0.0), fine, fine.w);
}
// Where a lake has run out its bottom is wet, as far as one sees.
fn water_run_dry(states: texture_2d_array<f32>, smp: sampler, p: vec2f, grids: mat4x4f) -> f32 {
  for (var k = 1; k < 3; k++) {
    let g = pick_column(grids, k);
    let c = (p - g.xy) / g.z;
    if (g.w <= 0.0 || min(min(c.x, c.y), min(1.0 - c.x, 1.0 - c.y)) < 0.01) { continue; }
    return ${RUN_DRY} * clamp(-textureSampleLevel(states, smp, fract(p / g.z), k + water_FOAM, 0.0).w, 0.0, 1.0);
  }
  return 0.0;
}
// The last number: how much this square has to say here. laps: how high the waves of a lake
// get up its shore: as far as that it is wet.
fn water_damp_in(damps: texture_2d_array<f32>, surfaces: texture_2d_array<f32>, at: vec3f, g: vec4f, layer: i32, datum: f32, tide: vec2f, laps: f32) -> vec4f {
  if (g.w <= 0.0) { return vec4f(0.0); }
  let c = (at.xz - g.xy) / g.z;
  let rim = min(min(c.x, c.y), min(1.0 - c.x, 1.0 - c.y)) - 0.02;
  if (rim <= 0.0) { return vec4f(0.0); }
  let n = i32(textureDimensions(surfaces).x);
  let q = at.xz * f32(n) / g.z - 0.5;
  let i = vec2i(floor(q));
  let f = q - floor(q);
  // A line that is level over a rough thing is ragged on it.
  let along = at.xz + vec2f(0.8, -0.6) * at.y;
  let ragged = 0.012 * ww_patch(along / 0.55) + 0.008 * ww_patch(along / 0.17 + 9.3) + 0.005 * ww_patch(along / 0.05 + 21.7);
  // Of the cells that the water reached, and of those that it did not: how wet, how much film.
  // Between them lies the line, and it alone says where the one ends. (As a mixture of both the
  // edge of what is wet had the corners of the cells.)
  var got = vec3f(0.0);
  var dry = vec3f(0.0);
  var line = vec2f(0.0);
  // (How far it stands over the ground of each, and what lies below one that no water came near.)
  var most = -1e9;
  var least = 1e9;
  var bottom = 1e9;
  var lately = 0.0;
  var beside = 0.0;
  var free = 0.0;
  var lace = 0.0;
  var low = 1e9;
  var top = -1e9;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1);
    let t = (((i + o) % n) + n) % n;
    let w = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1) + 0.00001;
    let d = textureLoad(damps, t, layer, 0);
    let s = textureLoad(surfaces, t, layer, 0);
    // (Where the water has gone from long ago its line has no film any more.)
    lately = max(lately, d.y);
    beside = max(beside, select(0.0, 1.0, s.y > 0.0));
    // The height of what is drawn here: of the water, or of the ground. And the ground's.
    let level = s.x + datum;
    let known = d.z > -50.0;
    let bed = level + select(0.0, d.z - d.w, known);
    let none = -0.25 * g.z / f32(n);
    if (known) { line += w * vec2f(level + d.z, 1.0); } else { bottom = min(bottom, level + none); }
    let stood = select(none, level + d.z - bed, known);
    most = max(most, stood);
    least = min(least, stood);
    low = min(low, bed);
    top = max(top, bed);
    let above = at.y - level;
    // What lies in the water is wet, but it has no film that mirrors.
    let air = select(1.0, 0.0, s.y > 0.0 && above < -0.012);
    // (What stands out of water that is deep around it is a stone, and has
    // none of that water's foam on it.)
    let here = w * vec3f(d.x * smoothstep(0.30, 0.10, above), air * d.y * smoothstep(0.12, 0.02, abs(above)), 1.0);
    if (d.w >= 0.0) { got += here; } else { dry += here; }
    free += w * air;
    lace += w * smoothstep(0.09, 0.04, abs(above)) * smoothstep(0.10, 0.04, s.y);
  }
  // The line lies level across the ground: it is mixed as a height, and not
  // as a yes or no of each cell, which would show the cells as steps.
  var high = line.x / max(line.y, 1e-4);
  // (Where ground falls away from the last cell that knows of water the line does not go on level:
  // it would lie over that ground, and there were wet spots before the front.)
  high = mix(min(high, bottom), high, min(line.y, 1.0));
  let lapped = 0.8 * laps * select(1.0, smoothstep(1.0, 1.5, abs(high - datum - tide.x) / (0.3 + tide.y)), tide.y > 0.0);
  high += lapped;
  // (On sand it is sharp. Up a stone it is ragged and soft, all below it is wet, and what
  // stands close above the water is damp. So is a shore that small waves lap at. As sharp is it
  // as it crosses the ground, a finger's breadth, and it lies where the water was drawn and not
  // where it was nothing yet: or a front had a dark rim before it, with a tooth for every cell.)
  let steep = smoothstep(0.12, 0.35, (top - low) * f32(n) / g.z);
  let sharp = clamp(0.04 * (most - least), 0.0002, 0.002);
  let reached = smoothstep(high + mix(sharp - ${DRAWN}, 0.035, steep), high - mix(sharp + ${DRAWN}, 0.01, steep), at.y + ragged * mix(20.0 * sharp, 1.0, steep)) * smoothstep(0.0, 0.35, line.y);
  let laps_at = max(steep, smoothstep(0.0, 0.01, lapped));
  let inside = got.xy / max(got.z, 0.00001);
  let wet = mix(mix(dry.x / max(dry.z, 0.00001), got.x + dry.x, steep), max(inside.x, max(laps_at, select(1.0, 0.0, got.z > 0.0001))), reached);
  let clings = 0.7 * laps_at * max(lately, laps_at * beside) * free * reached * smoothstep(0.09, 0.0, at.y - high + 0.06);
  return vec4f(wet, max(mix(inside.y * reached, got.y + dry.y, steep), clings), lace, smoothstep(0.0, 0.05, rim));
}`
const read=wgslFn(dampWgsl,[readCode])

// A film on stone follows the stone's grain: how its slope differs from the
// face it lies on, in the three directions, and (last) how much of that is
// too fine to be seen from here. foot: metres that a pixel covers.
const grain=wgslFn(/* wgsl */`
fn water_film_grain(at: vec3f, foot: f32) -> vec4f {
  var out = vec4f(0.0);
  var size = 0.055;
  var strength = 0.30;
  for (var k = 0; k < 2; k++) {
    let p = at / size;
    let i = floor(p);
    let f = p - i;
    let w = f * f * (3.0 - 2.0 * f);
    let d = 6.0 * f * (1.0 - f);
    // (At the eight corners of a cell, the four on either side at once.)
    let y = fract((i.y + vec4f(0.0, 1.0, 0.0, 1.0)) * 0.1030);
    let z = fract((i.z + vec4f(0.0, 0.0, 1.0, 1.0)) * 0.0973);
    let low = water_film_dice(fract(i.x * 0.1031), y, z);
    let high = water_film_dice(fract((i.x + 1.0) * 0.1031), y, z);
    let a = mix(low, high, w.x);
    let b = mix(a.xz, a.yw, w.y);
    let e = high - low;
    let ex = mix(e.xz, e.yw, w.y);
    let ey = a.yw - a.xz;
    let slope = vec3f(mix(ex.x, ex.y, w.z) * d.x, mix(ey.x, ey.y, w.z) * d.y, (b.y - b.x) * d.z);
    let seen = smoothstep(0.7, 0.2, foot / size);
    out += vec4f(slope * strength * seen, strength * (1.0 - seen));
    size *= 0.37;
    strength *= 0.8;
  }
  return out;
}
fn water_film_dice(x: f32, y: vec4f, z: vec4f) -> vec4f {
  let d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
  return fract((x + y + 2.0 * d) * (z + d));
}`)

// The face a point lies on, from what is drawn beside it: from the side that
// belongs to it, or every edge would be a mirror held flat against the sky.
// A surface goes on evenly (in 1/z), at least to one side, across and up or
// down. In a tuft each blade lies somewhere else and that slope says nothing:
// there it counts as facing the eye, for what is seen at all mostly does.
// (It is as much longer than 1 as it lies in a tuft, up to 2.)
// Last, how free it stands in the air: a blade of grass, a leaf or a twig has
// what lies farther back on both sides. wide: pixels that 12 mm cover.
const faceOf=wgslFn(/* wgsl */`
fn water_film_face(depths: texture_depth_2d, uv: vec2f, back: mat4x4f, wide: f32) -> vec4f {
  let at = vec2i(uv * vec2f(textureDimensions(depths)));
  let c = water_film_seen(depths, at, back);
  let l = water_film_seen(depths, at - vec2i(1, 0), back);
  let r = water_film_seen(depths, at + vec2i(1, 0), back);
  let u = water_film_seen(depths, at - vec2i(0, 1), back);
  let d = water_film_seen(depths, at + vec2i(0, 1), back);
  // (At the rim of the picture there is only one side.)
  let last = vec2i(textureDimensions(depths)) - 1;
  let x = select(r - c, c - l, at.x > 0 && (at.x >= last.x || abs(c.z - l.z) < abs(r.z - c.z)));
  let y = select(u - c, c - d, at.y < last.y && (at.y <= 0 || abs(c.z - d.z) < abs(u.z - c.z)));
  var gap = max(c.z - max(l.z, r.z), c.z - max(u.z, d.z));
  let w = i32(clamp(wide, 1.0, 16.0));
  if (w > 1) {
    let side = max(water_film_seen(depths, at - vec2i(w, 0), back).z, water_film_seen(depths, at + vec2i(w, 0), back).z);
    let over = max(water_film_seen(depths, at - vec2i(0, w), back).z, water_film_seen(depths, at + vec2i(0, w), back).z);
    gap = max(gap, c.z - min(side, over));
  }
  let near = vec4f(l.z, r.z, u.z, d.z);
  let next = vec4f(water_film_seen(depths, at - vec2i(2, 0), back).z, water_film_seen(depths, at + vec2i(2, 0), back).z,
    water_film_seen(depths, at - vec2i(0, 2), back).z, water_film_seen(depths, at + vec2i(0, 2), back).z);
  let bend = c.z * c.z * abs(1.0 / c.z - 2.0 / near + 1.0 / next);
  let torn = smoothstep(0.02, 0.05, max(min(bend.x, bend.y), min(bend.z, bend.w)));
  let n = normalize(cross(x, y) + vec3f(0.0, 0.0, 1e-12));
  return vec4f(normalize(mix(n * select(-1.0, 1.0, n.z >= 0.0), vec3f(0.0, 0.0, 1.0), torn)) * (1.0 + torn), smoothstep(0.02, 0.05, gap));
}
fn water_film_seen(depths: texture_depth_2d, at: vec2i, back: mat4x4f) -> vec3f {
  let size = vec2i(textureDimensions(depths));
  let t = clamp(at, vec2i(0), size - 1);
  let uv = (vec2f(t) + 0.5) / vec2f(size);
  let p = back * vec4f(vec2f(uv.x, 1.0 - uv.y) * 2.0 - 1.0, textureLoad(depths, t, 0), 1.0);
  return p.xyz / p.w;
}`)

// How wet the spray of the falls keeps what stands in it: that of their mist
// as it is in the mean (mist-wgsl.js), or it would come and go with the gusts.
const sprayed=wgslFn(/* wgsl */`
fn water_sprayed(puffs: texture_2d<f32>, at: vec3f) -> f32 {
  var sum = 0.0;
  for (var k = 0; k < i32(textureLoad(puffs, vec2i(3, 0), 0).x); k++) {
    let what = textureLoad(puffs, vec2i(1, k), 0);
    let h = at.y - what.x;
    if (h < -1.0 || h > 4.0 * what.z) { continue; }
    sum += puff_thick(textureLoad(puffs, vec2i(0, k), 0), what, at.xz) * exp(-max(h, 0.0) / what.z);
  }
  if (sum < 0.004) { return 0.0; }
  let along = at.xz + vec2f(0.8, -0.6) * at.y;
  return smoothstep(0.012, 0.06, sum * (1.0 + 0.55 * ww_patch(along / 2.3) + 0.35 * ww_patch(along / 0.6 + 3.1)));
}`,[readCode,wgsl(puffWgsl)])

const MOVERS=8
// foam: its pictures (foam-look.js), gain: how much of it there is; mist: whose
// light and shadow of cliffs what lies on the ground shares (mist.js); grain:
// how fine it is at a place (looks.js).
// drained: how much brighter ground is once the film on it has run off (sand is: what
// stood between its grains is gone. A stone stays as dark).
// covers: how much of a pixel the water covers (picture-wgsl.js: `water_over`). This is drawn after the water, over
// what that leaves of the pixels at its edge;
// laps: how high the waves of a lake get up its shore (wind-waves.js).
// waves: what it takes to mirror those that stand before it: {aways, tall} (mirror.js: `wave_ahead`), and
// for their colour the last finished picture: {memory, before};
// before(renderer, camera): what has to be done before that is known (surface.js: `prepare`).
export function wetGround({fields,scene,foam=null,gain=float(1),grain:fineness=()=>float(1),mist=null,mirror=12,far=140,drained=1,covers=null,waves=null,laps=float(0),before=renderer=>sceneSoFar(renderer)}){
  const u={far:uniform(far),wet:uniform(.6),drained:uniform(drained),shine:uniform(1),sky:uniform(1),movers:uniform(0),always:uniform(0)}
  // What moves in the water: x, z, half its length and width; the way it
  // points, bottom and top.
  const boxes=Array.from({length:2*MOVERS},()=>new T.Vector4()),movers=uniformArray(boxes,'vec4')
  const material=new T.NodeMaterial()
  material.name='wet ground'
  material.transparent=true;material.premultipliedAlpha=true;material.depthTest=false;material.depthWrite=false;material.fog=false;material.lights=false
  material.vertexNode=vec4(positionGeometry.xy,0,1)
  // The sky's light may come after this, or change with the hour.
  let environment,dry=null
  const raw=depthCopy.sample(screenUV).level(0).r
  const view=getViewPosition(screenUV,raw,cameraProjectionMatrixInverse).toVar()
  const at=cameraWorldMatrix.mul(vec4(view,1)).xyz.toVar()
  const look=()=>Fn(()=>{
    // (Under water it is not seen: what shows through that is the scene as it was.)
    const covered=covers?covers().toVar():float(0)
    If(covered.greaterThanEqual(1),()=>{Discard()})
    If(view.z.lessThan(u.far.negate()),()=>{Discard()})
    if(dry)If(dry,()=>{Discard()})
    const d=read({damps:texture(fields.nodes.damp.value,vec2(0)),surfaces:fields.nodes.surface,states:fields.nodes.state,smp:fields.smp,at,grids:fields.grids,datum:fields.datum,tide:fields.tide,laps}).toVar()
    if(mist){
      // (Water runs down over steep rock there: from near one sees it shine.)
      const spray=sprayed({puffs:mist.nodes.puffs,at}).toVar()
      d.x.assign(d.x.max(spray));d.y.assign(d.y.max(spray.mul(.4).mul(smoothstep(-80,-40,view.z))))
    }
    If(d.x.add(d.y).lessThan(.004).and(covered.lessThanEqual(0)),()=>{Discard()})
    const foot=view.z.negate().mul(cameraProjectionMatrixInverse.element(1).element(1)).mul(2).div(screenSize.y).toVar()
    // (Blades and stalks that stand there carry drops and no skin: with one
    // each of them would throw a speck of sky at the eye. What is thin has
    // something farther off on both its sides.)
    const aside=vec2(float(.045).div(foot).clamp(2,24).div(screenSize.x),0).toVar()
    const behind=to=>view.z.sub(getViewPosition(to,depthCopy.sample(to).level(0).r,cameraProjectionMatrixInverse).z)
    const broad=behind(screenUV.add(aside)).min(behind(screenUV.sub(aside))).smoothstep(.05,.16).oneMinus().toVar()
    d.y.mulAssign(broad)
    // Skin and paint are not stone: they hardly darken when they are wet.
    const bare=float(1).toVar()
    Loop({start:0,end:u.movers.toInt(),type:'int',condition:'<'},({i})=>{
      const a=movers.element(i.mul(2)),b=movers.element(i.mul(2).add(1)),q=at.xz.sub(a.xy)
      const e=vec2(q.dot(b.xy).abs().sub(a.z),q.dot(vec2(b.y.negate(),b.x)).abs().sub(a.w))
      If(e.x.max(e.y).lessThan(0).and(at.y.greaterThan(b.z)).and(at.y.lessThan(b.w)),()=>{bare.assign(.2)})
    })
    // Nor does a film hold on what stands free in the air, and grass is no
    // darker where it was in the water.
    const lies=faceOf({depths:depthCopy,uv:screenUV,back:cameraProjectionMatrixInverse,wide:float(.012).div(foot)}).toVar()
    d.y.mulAssign(lies.w.oneMinus());bare.mulAssign(lies.w.mul(.8).oneMinus())
    d.x.mulAssign(bare)
    const eye=cameraPosition.sub(at).normalize().toVar(),across=at.xz.dFdx().toVar(),along=at.xz.dFdy().toVar()
    // The film is level where the ground is and hangs on what is steep; what
    // is damp shines as it lies.
    // (Towards the eye: that goes by the way to this place, not by the way the
    // camera looks. Ground low in the picture that leans away shows its top,
    // though its normal points away from the picture.)
    const facing=n=>cameraWorldMatrix.mul(vec4(n.mul(n.dot(view).greaterThan(0).select(-1,1)),0)).xyz
    // (In a tuft the places beside say nothing about how a blade lies.)
    const even=lies.xyz.length().sub(1).clamp().oneMinus().toVar(),lie=facing(lies.xyz.normalize()).toVar()
    // From near one would see the flat pieces a stone is made of shine one by
    // one, like broken glass. So its shape is taken over a hand's breadth, and
    // where that is uneven (`rugged`: stone, not sand) the film has its grain.
    // What lies on it, pebbles or the pits of a rock, no depth tells: that is
    // seen in the picture, where gaps are dark and tops are light. Far off one
    // still sees that it is there (sand is all alike), and the film is as
    // much the rougher.
    const broadly=lie.y.abs().toVar(),rugged=float(0).toVar(),pebbles=vec3(0).toVar(),close=foot.smoothstep(.02,.011).toVar()
    const off=float(.009).div(foot).clamp(1,20).toVar(),sharp=off.log2()
    // (By how bright it is around here: by day and at dusk alike.)
    const bright=vec3(.3,.6,.1),around=colourCopy.sample(screenUV).level(5).rgb.dot(bright).mul(.05).add(1e-6).toVar()
    const light=way=>colourCopy.sample(screenUV.add(way.mul(off).div(screenSize))).level(sharp).rgb.dot(bright).add(around).log()
    const rise=vec2(light(vec2(1,0)).sub(light(vec2(-1,0))),light(vec2(0,1)).sub(light(vec2(0,-1)))).toVar()
    If(foot.lessThan(.03),()=>{
      const step=vec2(float(.045).div(foot).clamp(1.5,24)).div(screenSize).toVar()
      const there=way=>{const to=screenUV.add(step.mul(way));return getViewPosition(to,depthCopy.sample(to).level(0).r,cameraProjectionMatrixInverse)}
      // (Beside the picture nothing is known: the ground goes on there as it does
      // on the other side. Else it would lean towards the eye all along the
      // picture's lower edge and throw the sun back in a white line.)
      const known=way=>{const to=screenUV.add(step.mul(way));return to.x.min(to.y).greaterThan(0).and(to.x.max(to.y).lessThan(1))}
      const between=way=>{
        const next=there(way).sub(view).toVar(),last=view.sub(there(way.negate())).toVar()
        const on=known(way).select(next,last).toVar(),off=known(way.negate()).select(last,next).toVar(),bent=on.sub(off).length().div(on.add(off).length().max(1e-5)).toVar()
        return {to:mix(on.add(off).mul(.5),on.z.abs().lessThan(off.z.abs()).select(on,off),bent.smoothstep(.5,.9)).toVar(),bent}
      }
      const x=between(vec2(1,0)),y=between(vec2(0,1)),wide=x.to.cross(y.to).normalize().toVar()
      const over=facing(wide).toVar(),near=foot.smoothstep(.03,.015)
      broadly.assign(mix(broadly,over.y.abs(),near))
      // (More than the edge between two pieces of a bank.)
      rugged.assign(x.bent.add(y.bent).smoothstep(.26,.6).mul(near).mul(even))
      lie.assign(mix(lie,over,near.mul(even).mul(.8)).normalize())
      If(close.greaterThan(0),()=>{
        const share=off.mul(2).div(step.x.mul(screenSize.x)),a=x.to.mul(share).toVar(),b=y.to.mul(share).toVar(),p=b.cross(wide).toVar(),q=wide.cross(a),whole=a.dot(p).toVar()
        const slope=p.mul(rise.x).add(q.mul(rise.y)).mul(TOPS).div(whole.abs().max(1e-9).mul(whole.lessThan(0).select(-1,1))).toVar()
        pebbles.assign(cameraWorldMatrix.mul(vec4(slope.div(slope.length().mul(.7).add(1)),0)).xyz.negate().mul(close).mul(x.bent.max(y.bent).smoothstep(1.4,.9)))
      })
    })
    const steep=lie.y.abs().oneMinus().smoothstep(.05,.5).toVar()
    const relief=grain({at,foot}).mul(steep.mul(.8).add(.2).max(rugged)).mul(close.mul(-.6).add(1)).add(vec4(pebbles,0)).toVar()
    // (What many of them make together in one pixel is as much the more alike.)
    const hidden=rise.length().mul(across.length().mul(along.length()).sqrt().div(.05).max(1)).min(1).mul(TOPS/.018).mul(close.oneMinus()).toVar()
    relief.w.addAssign(hidden)

    // What is full of water, with no film left on it, shines between its
    // grains: softly, and much less where one looks flat over it, for the
    // grains stand in front of one another.
    const film=d.y.clamp().toVar(),damp=film.oneMinus().mul(d.x).mul(broad).mul(.42).toVar()
    const pooled=film.div(film.add(damp).max(1e-3)).toVar()
    const up=mix(lie.mul(pooled.mul(-.65).add(1)).add(vec3(0,pooled,0)),lie,steep.mul(.8).max(rugged)).normalize().add(relief.xyz).normalize().toVar()
    const rough=mix(float(.42),float(.12).add(relief.w.mul(.7)).add(steep.mul(.08)),pooled).toVar()
    // (Of what is rough one sees the facets that lean towards the eye.)
    const grazing=up.dot(eye).clamp().pow2().add(rough.pow2().mul(.5)).sqrt().min(1).oneMinus()
    const fresnel=grazing.pow(5).mul(.98).add(.02).mul(film.add(damp).mul(u.shine)).toVar()
    const ray=mirrorRay(view,cameraViewMatrix.transformDirection(up)).toVar()
    // (The way back up is for water. What a steep wet side looks down on is the
    // ground before it, and that is as bright as the picture is around here: a
    // log on the shore had a side as white as the sky.)
    const down=view.normalize().reflect(cameraViewMatrix.transformDirection(up)).dot(cameraViewMatrix.transformDirection(vec3(0,1,0))).smoothstep(rough.mul(.5),rough.mul(-.5)).mul(steep).toVar()
    const way=skyward(ray,rough).toVar(),above=environment?pmremTexture(environment,way,rough).rgb.mul(u.sky):vec3(0)
    const sky=environment&&mist?sunless(above,way,mist.uniforms.sun,mist.light.mean):above
    // (Sand full of water, with no film on it, gathers light from a wide cone, but not through what
    // stands in its way. So it asks the scene too, where most of its light comes from, and takes a
    // much blurred picture of what stands there. Without that it glowed at dusk with the light that
    // the mountains hide: scene checker, 25 December. One ray stands for the whole cone.)
    const seen=mirror?sceneMirror({depth:depthCopy,origin:view.add(vec3(0,0,.01)),ray:mix(cameraViewMatrix.transformDirection(way),ray,pooled).normalize(),projection:cameraProjectionMatrix,steps:mirror,reach:120,share:fresnel.max(u.always),cone:pooled.oneMinus().mul(.4)}):vec4(0)
    // (Where it is the sky, the light of the sky has the clouds in it. A wood
    // farther away than the ray went is no sky: grass at the waterline of a
    // wooded bank would turn white.)
    const image=mix(seen.z.greaterThan(0).and(seen.w.lessThan(SKY_AWAY-1)).select(colourCopy.sample(seen.xy).level(mix(float(5),float(2.2),pooled)).rgb.mul(seen.z).add(sky.mul(seen.z.oneMinus())),sky),colourCopy.sample(screenUV).level(4).rgb,down).toVar()
    if(waves)If(film.mul(fresnel).greaterThan(.02),()=>{
      const ahead=waveAhead({aways:waves.aways,origin:view,dir:ray,proj:cameraProjectionMatrix,climbs:ray.dot(cameraViewMatrix.transformDirection(vec3(0,1,0))),tall:waves.tall,jitter:float(.5)}).toVar()
      If(ahead.greaterThan(0).and(seen.z.lessThan(.02).or(seen.w.greaterThan(ahead))),()=>{
        const was=waves.before.mul(cameraWorldMatrix.mul(vec4(view.add(ray.mul(ahead)),1))).toVar()
        const to=was.xy.div(was.w.max(1e-4)).mul(vec2(.5,-.5)).add(.5).toVar(),room=to.min(to.oneMinus())
        image.assign(mix(image,waves.memory.node.sample(to).level(1.7).rgb,smoothstep(0,.02,room.x.min(room.y)).mul(waves.memory.on).mul(was.w.greaterThan(.05).select(1,0))))
      })
    })
    const ground=colourCopy.sample(screenUV).level(0).rgb.toVar()
    const out=mix(mix(ground,wetted(ground,u.wet.mul(mix(u.drained,float(1),film.pow(.25)))),d.x),image,fresnel).toVar()
    // Whether the sun gets there: through the clouds, over the cliffs and
    // between the trees.
    const sunlight=mist?mist.sunlit(at).toVar():null
    const over=mist?mist.nodes.shade.sample(at.xz.div(mist.uniforms.span)).level(0).toVar():null
    const sunny=mist?smoothstep(-.3,.3,at.y.add(.3).sub(over.r.add(fields.datum))).mul(over.a.smoothstep(.15,.85)).toVar():null
    if(mist){
      // The sun in it. (Where one pixel holds many grains it shows what all of
      // them throw together, or they would flicker with every step.)
      const m=mist.uniforms,half=eye.add(m.sun).normalize(),turns=up.dFdx().dot(up.dFdx()).add(up.dFdy().dot(up.dFdy()))
      const wide=rough.pow4().add(turns.mul(.5).min(.18)).add(hidden.mul(hidden)).min(1).toVar(),lean=up.dot(half).clamp(),close=eye.dot(half).clamp()
      const throws=wide.div(lean.pow2().mul(wide.sub(1)).add(1).pow2().mul(Math.PI)).mul(close.oneMinus().pow(5).mul(.98).add(.02)).div(close.pow2().mul(4).max(.05))
      const glare=up.dot(m.sun).max(0).mul(throws).mul(film.add(damp)).mul(u.shine).mul(sunny).toVar()
      // (The map from above knows of woods and cliffs. What a log or a stone hides from its own
      // hollows only the picture knows: a few steps through it towards the sun, where that shines.)
      If(glare.greaterThan(.01),()=>{
        const to=cameraViewMatrix.transformDirection(m.sun).toVar()
        for(const far of [.03,.07,.16,.34,.7]){
          const p=view.add(to.mul(far)).toVar(),c=cameraProjectionMatrix.mul(vec4(p,1)).toVar(),s=c.xy.div(c.w.max(1e-4)).mul(vec2(.5,-.5)).add(.5).toVar()
          const before=getViewPosition(s,depthCopy.sample(s).level(0).r,cameraProjectionMatrixInverse).z.sub(p.z),slack=foot.mul(2).add(far*.12)
          glare.mulAssign(before.smoothstep(slack,slack.mul(2)).mul(before.smoothstep(far*1.5+.2,far+.1)).mul(s.min(s.oneMinus()).x.min(s.min(s.oneMinus()).y).step(0)).oneMinus())
        }
      })
      out.addAssign(sunlight.mul(glare))
    }
    if(foam&&mist){
      const flat=d.z.mul(bare).toVar()
      If(flat.greaterThan(.01),()=>{
        // Foam stays lying where the ground is flat: it slides off a stone.
        flat.mulAssign(broadly.smoothstep(.86,.97))
        const left=foamLeft({pictures:texture(foam.pictures.map,vec2(0)),states:fields.nodes.state,smp:fields.smp,p:at.xz,dx:across,dy:along,grids:fields.grids,clock:fields.clock,gain,grain:fineness(at.xz)}).toVar()
        If(left.x.greaterThan(.002),()=>{
          const m=mist.uniforms,sun=sunlight.mul(lie.dot(m.sun).max(0)).mul(sunny).div(Math.PI)
          out.assign(mix(out,sun.add(mist.light.mean).add(m.fill).mul(muddied(left.y,left.z)),left.x.mul(flat)))
        })
      })
    }
    return vec4(out,covered.oneMinus())
  })()
  function light(){
    u.sky.value=scene.environmentIntensity
    if(scene.environment===environment)return
    environment=scene.environment;material.fragmentNode=look();material.needsUpdate=true
  }
  light()
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
  const mesh=new T.Mesh(geometry,material)
  mesh.name='wet ground';mesh.frustumCulled=false;mesh.renderOrder=-99.5
  mesh.userData={noBounds:true,noDag:true,noField:true,noMerge:true}
  mesh.raycast=()=>{}
  // (The sky also when it is only compiled: with another it is another shader.)
  mesh.onBeforeRender=(renderer,scene,camera)=>{light();if(!compiling(renderer))before(renderer,camera)}
  let lower=false
  return {mesh,material,uniforms:u,light,at,
    // A custom fragmentNode bypasses NodeMaterial's ordinary mask.
    setDry(node){dry=node;material.fragmentNode=look();material.needsUpdate=true},
    // The spray of a large fall is seen from far away, and so is a lake that
    // has run out (`low`: some water stands lower than as a rule).
    look(low=lower){lower=low;u.far.value=Math.max(far,low?600:0,...(mist?.clouds??[]).map(c=>60*c.row[6]))},
    // bodies: as the solver gets them (flow-window.js).
    follow(bodies){
      const n=Math.min(bodies.length,MOVERS)
      u.movers.value=n
      for(let k=0;k<n;k++){
        const b=bodies[k],reach=b.feet?.3:.06
        boxes[2*k].set(b.x,b.z,b.length+reach,b.width+reach);boxes[2*k+1].set(Math.cos(b.heading??0),Math.sin(b.heading??0),b.bottom-.05,b.top+.05)
      }
    },
    dispose(){geometry.dispose();material.dispose()}}
}
