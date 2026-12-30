// The net of light on the ground under the water near the eye. The rays of
// the sun that enter through the cells of the ripple window (ripples.js) are
// followed down to the ground they fall on, and the sheet of light they make
// is drawn there as it is: drawn together where a wave gathers it, folded
// over itself where rays cross. So the lines close, split and run into each
// other as they do over a real bed, and the light that one place gains
// another loses. One picture a frame, read once by whatever lies under water.
import * as T from "../../three/build/three.webgpu.js"
import {texture,vec2} from "../../three/build/three.tsl.js"
import {uniformBlock,blockText,shaderModule,kernel,gpuTexture,bindings,once} from './gpu-kit.js'

const FIELDS={origin:'vec2f',span:'f32',cells:'i32',offset:'vec2i',every:'i32',level:'i32',live:'vec4f',sun:'vec3f',texel:'f32'}
const code=blockText('Net',FIELDS)+/* wgsl */`
@group(0) @binding(0) var<uniform> N: Net;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var shape: texture_2d<f32>;
@group(0) @binding(3) var surf: texture_2d<f32>;
@group(0) @binding(4) var landOut: texture_storage_2d<rgba32float, write>;
@group(0) @binding(5) var land: texture_2d<f32>;
@group(0) @binding(6) var finer: texture_2d<f32>;
@group(0) @binding(7) var foam: texture_2d<f32>;

// How steep the ripples are there. Small waves gather the light close under them; further
// down it has spread again, and what draws the net there are longer ones: the deeper the
// ground, the wider the waves that are asked. The lower the sun, the more each of them bends
// its light, up to eight times as much as from straight above, and the sooner. (Through the
// small ones each piece of light would lie metres wide on the bed of a lake, a hundred of them
// over each other and all together even: ten times the work, and nothing drawn.)
fn leaning(i: vec2i, p: vec2f, h: f32) -> vec2f {
  let down = sqrt(1.0 - 0.5625 * (1.0 - N.sun.y * N.sun.y));
  let far = h * 4.0 * (1.0 - 0.75 * N.sun.y / down) / (down * down);
  let more = min(log2(max(far / 7.5, 1.0)), f32(textureNumLevels(shape)) - 1.0 - f32(N.level));
  if (more <= 0.0) { return textureLoad(shape, (i + N.offset / N.every) % (N.cells / N.every), N.level).yz; }
  let l = f32(N.level) + floor(more);
  let at = fract(p / N.span);
  return mix(textureSampleLevel(shape, smp, at, l).yz, textureSampleLevel(shape, smp, at, l + 1.0).yz, fract(more));
}
fn wavy(p: vec2f) -> f32 { return sin(dot(p, vec2f(2.7, -4.9))) + sin(dot(p, vec2f(3.9, 1.7))); }
// How far from where it entered each ray comes down, metres, and how much of
// it foam and bubbles took out of its way.
@compute @workgroup_size(8, 8)
fn trace(@builtin(global_invocation_id) gid: vec3u) {
  let i = vec2i(gid.xy);
  let count = N.cells / N.every;
  let dx = N.span / f32(count);
  let p = N.origin + (vec2f(i) + 0.5) * dx;
  // (The ripples lie wrapped around, this picture does not.)
  let S = textureSampleLevel(surf, smp, fract(p / N.live.z), 0.0);
  let s = leaning(i, p, S.y);
  // The front of a wave is not as straight as the solver has it, nor is the
  // water in it clear: what it gathers falls in a line that wavers and breaks.
  let front = length(S.zw);
  let steep = smoothstep(0.10, 0.40, front);
  let wavers = vec2f(sin(dot(p, vec2f(5.3, 2.9)) + 1.7 * sin(dot(p, vec2f(-1.9, 3.7)))), sin(dot(p, vec2f(-3.1, 6.1)) + 1.9 * sin(dot(p, vec2f(4.3, 1.3)))))
    + 0.6 * vec2f(sin(dot(p, vec2f(11.9, -7.7)) + 1.3 * wavy(p)), sin(dot(p, vec2f(8.3, 12.7)) - 1.3 * wavy(p)));
  let slope = S.zw + s + 0.5 * steep * min(front, 1.0) * wavers;
  let r = refract(-N.sun, normalize(vec3f(-slope.x, 1.0, -slope.y)), 0.75);
  let white = textureSampleLevel(foam, smp, fract(p / N.live.z), 0.0);
  textureStore(landOut, i, vec4f(r.xz / max(-r.y, 0.2) * max(S.y, 0.0), clamp(white.x + 0.4 * white.y + 0.45 * steep, 0.0, 1.0), 0.0));
}

struct Ray { @builtin(position) at: vec4f, @location(0) from_: vec2f, @location(1) bright: f32, @location(2) lost: f32 }
fn landing(i: vec2i) -> vec2f { return textureLoad(land, clamp(i, vec2i(0), vec2i(N.cells / N.every - 1)), 0).xy; }
@vertex
fn ray(@builtin(vertex_index) v: u32, @builtin(instance_index) row: u32) -> Ray {
  let i = vec2i(i32(v >> 1u), i32(row + (v & 1u)));
  let dx = N.span / f32(N.cells / N.every);
  let p = (vec2f(i) + 0.5) * dx;
  let x = (landing(i + vec2i(1, 0)) - landing(i - vec2i(1, 0))) / (2.0 * dx);
  let z = (landing(i + vec2i(0, 1)) - landing(i - vec2i(0, 1))) / (2.0 * dx);
  var o: Ray;
  let q = (p + landing(i)) / N.span;
  o.at = vec4f(2.0 * q.x - 1.0, 1.0 - 2.0 * q.y, 0.0, 1.0);
  o.from_ = p;
  o.bright = 1.0 / max(abs((1.0 + x.x) * (1.0 + z.y) - x.y * z.x), 0.12);
  o.lost = textureLoad(land, clamp(i, vec2i(0), vec2i(N.cells / N.every - 1)), 0).z;
  return o;
}
@fragment
fn light(r: Ray) -> @location(0) vec4f {
  // As much light as fell on the piece of surface it came through. Within a
  // flat piece that is the same everywhere: where the sheet is smooth take
  // it as smooth. Where it folds, or is torn wide apart by waves too short
  // for the smooth estimate, only the pieces themselves lose no light and
  // make none.
  let a = dpdx(r.from_);
  let b = dpdy(r.from_);
  let gathered = clamp(abs(a.x * b.y - a.y * b.x) / (N.texel * N.texel), 1e-4, 8.0);
  // (On the rim of a small piece the middle of the pixel lies outside it.)
  let even = clamp(r.bright, 0.05, 8.4);
  let light = mix(even, gathered, smoothstep(0.32, 1.15, abs(log2(gathered / even))));
  // (Foam throws back part of it and lets the rest through in all directions:
  // no wave gathers that.)
  let lost = clamp(r.lost, 0.0, 1.0);
  return vec4f(light * (1.0 - 0.9 * lost) + 0.45 * lost * min(light, 1.0), 0.0, 0.0, 1.0);
}

@vertex
fn whole(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f {
  return vec4f(f32(v & 1u) * 4.0 - 1.0, f32(v >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
@fragment
fn halve(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let i = vec2i(at.xy) * 2;
  return 0.25 * (textureLoad(finer, i, 0) + textureLoad(finer, i + vec2i(1, 0), 0) + textureLoad(finer, i + vec2i(0, 1), 0) + textureLoad(finer, i + vec2i(1, 1), 0));
}`

// Where the sheet folds its pieces are thinner than a cell of the picture.
const SAMPLES=4,FORMAT='r16float'
// ripples: the window (ripples.js). every: cells of it between two rays.
export const causticKernels=device=>once(device,'water caustics',async()=>{
  const module=await shaderModule(device,'water caustics',code)
  const draw=(label,vertex,fragment,topology,blend)=>device.createRenderPipelineAsync({label:'water caustics '+label,layout:'auto',
    vertex:{module,entryPoint:vertex},fragment:{module,entryPoint:fragment,targets:[{format:FORMAT,...(blend?{blend:{color:{srcFactor:'one',dstFactor:'one'},alpha:{srcFactor:'one',dstFactor:'one'}}}:{})}]},primitive:{topology},multisample:{count:blend?SAMPLES:1}})
  const [trace,sheet,halve]=await Promise.all([kernel(device,{module,code,entry:'trace',names:['N','smp','shape','surf','landOut','foam'],label:'water caustics trace'}),
    draw('sheet','ray','light','triangle-strip',true),draw('smaller','whole','halve','triangle-list',false)])
  return {trace,sheet,halve}
})
export async function causticNet(renderer,{ripples,fields,every=2,levels=7}){
  const device=renderer.backend.device,size=ripples.size,count=size/every,format=FORMAT
  const K=await causticKernels(device)
  const N=uniformBlock(device,'Net',FIELDS,'water caustics'),groups=bindings()
  const land=gpuTexture(device,{label:'water caustics landing',size:count,format:'rgba32float'})
  const picture=device.createTexture({label:'water caustics',size:[size,size],format,mipLevelCount:levels,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC})
  const fine=device.createTexture({label:'water caustics samples',size:[size,size],format,sampleCount:SAMPLES,usage:GPUTextureUsage.RENDER_ATTACHMENT}),samples=fine.createView()
  const views=Array.from({length:levels},(_,m)=>picture.createView({baseMipLevel:m,mipLevelCount:1}))
  // Read with the sampler of another of the water's textures (gpu-kit.js).
  const map=new T.ExternalTexture(picture)
  map.name='water caustics';map.minFilter=map.magFilter=T.NearestFilter;map.wrapS=map.wrapT=T.RepeatWrapping;map.generateMipmaps=false;map.colorSpace=T.NoColorSpace
  map.type=T.HalfFloatType;map.format=T.RedFormat
  const smp=once(device,'water sampler',()=>device.createSampler({label:'water',addressModeU:'repeat',addressModeV:'repeat',magFilter:'linear',minFilter:'linear'}))
  const bind=(pipeline,entries)=>device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries})
  const sheet=bind(K.sheet,[{binding:0,resource:{buffer:N.buffer}},{binding:5,resource:land.texture.createView()}])
  const halves=views.slice(0,-1).map(v=>bind(K.halve,[{binding:6,resource:v}]))
  let bytes=land.bytes+size*size*2*SAMPLES
  for(let m=0;m<levels;m++)bytes+=(size>>m)**2*2
  return {node:texture(map,vec2(0)),map,picture,size,bytes,
    // sun: the way to it. After the ripples of the same frame.
    update({encoder,sun}){
      if(!ripples.active||sun.y<.04)return
      const g=ripples.corner.value,live=fields.grids.value.elements,span=ripples.grid.value.z,n=size,cell=span/n,mod=(a,m)=>((a%m)+m)%m
      N.set({origin:[g.x,g.y],span,cells:n,offset:[mod(Math.round(g.x/cell),n),mod(Math.round(g.y/cell),n)],every,level:Math.log2(every),live:[live[0],live[1],live[2],live[3]],sun:[sun.x,sun.y,sun.z],texel:cell}).flush()
      const pass=encoder.beginComputePass({label:'water caustics rays'})
      K.trace.run(pass,groups.get(K.trace,{N:N.buffer,smp,shape:ripples.map.texture,surf:fields.layer(0).surface[0],landOut:land.texture,foam:fields.layer(0).foam}),count/8,count/8)
      pass.end()
      for(let m=0;m<levels;m++){
        const p=encoder.beginRenderPass({label:'water caustics'+(m?' smaller':''),colorAttachments:[{...(m?{view:views[m],storeOp:'store'}:{view:samples,resolveTarget:views[0],storeOp:'discard'}),loadOp:'clear',clearValue:[0,0,0,0]}]})
        if(m){p.setPipeline(K.halve);p.setBindGroup(0,halves[m-1]);p.draw(3)}
        else{p.setPipeline(K.sheet);p.setBindGroup(0,sheet);p.draw(2*count,count-1)}
        p.end()
      }
    },
    dispose(){map.dispose();picture.destroy();fine.destroy();land.destroy();N.destroy();groups.clear()}}
}

// Material side: how much light of the sun falls on a place under h metres of
// water, against still water (1). foot: metres a pixel covers there.
export const readCausticWgsl=/* wgsl */`
// The net as it is, 1 on average: smooth where a cell of it is large in the picture.
fn water_net(net: texture_2d<f32>, smp: sampler, uv: vec2f, lod: f32) -> f32 {
  if (lod >= 0.5) { return textureSampleLevel(net, smp, uv, lod).x; }
  let n = f32(textureDimensions(net).x);
  let t = uv * n;
  let c = floor(t) + 0.5;
  let f = t - c;
  let a = 0.5 - f;
  let b = 0.5 + f;
  let lo = (c - 0.5 * a) / n;
  let hi = (c + 0.5 * b) / n;
  return (textureSampleLevel(net, smp, lo, 0.0).x * a.x + textureSampleLevel(net, smp, vec2f(hi.x, lo.y), 0.0).x * b.x) * a.y
       + (textureSampleLevel(net, smp, vec2f(lo.x, hi.y), 0.0).x * a.x + textureSampleLevel(net, smp, hi, 0.0).x * b.x) * b.y;
}
// Beyond the window the light is worked out where it is seen, from the waves
// that the wind raises there: back along the way it came to where it went in,
// and how the surface is bent at that place says how much it gathers. (Waves
// that gather it long before it is down have no part in it: from there on it
// spreads.) gain: how high the waves of the tile go here, slope: how steep.
fn net_lean(waves: texture_2d_array<f32>, smp: sampler, p: vec2f, layer: i32, size: f32, lod: f32) -> vec2f {
  let q = p / size;
  let o = ww_patches(q);
  var s = vec2f(0.0);
  for (var k = 0; k < 3; k++) {
    let w = pick3(o.share, k);
    if (w > 0.0) { s += w * textureSampleLevel(waves, smp, q + ww_shift(o, k), layer, lod).yz; }
  }
  return s;
}
fn net_gathers(waves: texture_2d_array<f32>, smp: sampler, came: vec2f, bend: f32, foot: f32, layer: i32, size: f32, gain: f32, slope: f32) -> f32 {
  let texel = size / f32(textureDimensions(waves).x);
  let lod = log2(max(max(foot, 2.1 * bend * slope) / texel, 1.0));
  if (lod > 5.0 || slope < 1e-4) { return 1.0; }
  let d = bend * gain;
  var p = came - d * net_lean(waves, smp, came, layer, size, lod);
  p = came - d * net_lean(waves, smp, p, layer, size, lod);
  let t = texel * exp2(lod);
  let s = net_lean(waves, smp, p, layer, size, lod);
  let x = (net_lean(waves, smp, p + vec2f(t, 0.0), layer, size, lod) - s) * d / t;
  let z = (net_lean(waves, smp, p + vec2f(0.0, t), layer, size, lod) - s) * d / t;
  return 1.0 / max(abs((1.0 + x.x) * (1.0 + z.y) - x.y * z.x), 0.12);
}
fn water_caustic(net: texture_2d<f32>, waves: texture_2d_array<f32>, smp: sampler, bed: vec2f, h: f32, sun: vec3f, foot: f32, grid: vec4f, corner: vec2f, tiles: vec4f, rough: vec4f, gain: vec4f, away_: f32) -> f32 {
  if (h < 0.004 || h > 12.0 || sun.y < 0.04) { return 1.0; }
  let away = sun.xz * 0.75;
  let down = sqrt(max(1.0 - dot(away, away), 0.1));
  let came = bed + h * away / down;
  // Where it lies and where its light comes in: both have to be in the window.
  // (And from a mast or a drone one would see where that ends.)
  let share = water_near(bed, grid) * water_near(came, grid) * smoothstep(20.0, 12.0, away_);
  let n = f32(textureDimensions(net).x);
  // The sun is no point: its half degree softens the net with every metre.
  let soft = max(foot, 0.012 * h);
  var light = 0.0;
  if (share > 0.0) { light = share * water_net(net, smp, (bed - corner) / grid.z, log2(max(soft * n / grid.z, 1e-3))); }
  if (share < 1.0) {
    // (In shallow water it is the ripples that draw it, further down waves a pace long.)
    let bend = 0.25 * h / (down * down);
    let low = 1.0 - smoothstep(0.35, 1.0, h);
    var far = 1.0;
    if (h > 0.2) { far = net_gathers(waves, smp, came, bend, soft, 1, tiles.y, gain.y, gain.y * rough.y); }
    if (low > 0.0) { far *= mix(1.0, net_gathers(waves, smp, came, bend, soft, 2, tiles.z, gain.z, gain.z * rough.z), low); }
    light += (1.0 - share) * far;
  }
  // What the front of a wave gathers into one line, waves too small to be
  // followed spread again, the more the deeper it lies.
  let room = 2.5 - 1.5 * smoothstep(0.15, 1.6, h);
  let over = max(light - 1.5, 0.0);
  light = min(light, 1.5) + over / (1.0 + over / room);
  return mix(1.0, light, exp(-0.2 * h));
}
`
