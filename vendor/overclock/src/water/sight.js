// What of the water is in sight: what nobody sees need not run. Most views of
// an open world show no water at all, or one far off behind a wood.
//
// Two things are counted on the graphics card in every frame, and arrive two
// or three frames later:
//
//   within  the patches of the mesh that hold water and lie in the view, or
//           a little beside it, so that a camera that turns finds the water
//           awake (tiles.js counts them where it picks what is drawn)
//   seen    the pixels of the last picture that showed water, or ground that
//           it wetted: one of every eight by eight, another one each frame
//
// each in four bands: around the eye as far as the ripples go, the rest of
// the live square, the square after it, and everything beyond.
import {uniformBlock,blockText,shaderModule,kernel,bindings,once} from './gpu-kit.js'

export const BANDS=4
// Looks that something unseen stays awake. (Every pixel is looked at once in
// STEP * STEP of them; what shows at all is found again before that. There is
// one look a frame, unless the graphics card is far behind.)
export const HOLD=72,STEP=8
// The buffer both counts go to: seen, within, and whether mist is in view.
export const COUNTS=2*BANDS+1

const FIELDS={back:'mat4x4f',grids:'mat4x4f',eye:'vec4f',shift:'vec2u',datum:'f32',sea:'f32',rise:'f32',sky:'f32'}
const code=blockText('Sight',FIELDS)+/* wgsl */`
@group(0) @binding(0) var<uniform> E: Sight;
@group(0) @binding(1) var depths: texture_depth_2d;
@group(0) @binding(2) var surfaces: texture_2d_array<f32>;
@group(0) @binding(3) var damps: texture_2d_array<f32>;
@group(0) @binding(4) var<storage, read_write> counts: array<atomic<u32>, ${COUNTS}>;
@compute @workgroup_size(8, 8)
fn look(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(depths);
  let t = id.xy * ${STEP}u + E.shift;
  if (any(t >= size)) { return; }
  let d = textureLoad(depths, t, 0);
  if (d == E.sky) { return; }
  let q = E.back * vec4f((vec2f(t) + 0.5) / vec2f(size) * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), d, 1.0);
  let p = q.xyz / q.w;
  let away = length(p - E.eye.xyz);
  // (Far off a pixel is less sure of its height.)
  let slack = 0.12 + E.rise + 0.002 * away;
  for (var c = 0; c < 4; c++) {
    let g = E.grids[c];
    if (g.w <= 0.0) { continue; }
    let r = p.xz - g.xy;
    if (any(r < vec2f(0.02 * g.z)) || any(r > vec2f(0.98 * g.z))) { continue; }
    let n = i32(textureDimensions(surfaces).x);
    let dx = g.z / f32(n);
    let i = vec2i(floor(p.xz / dx - 0.5));
    var hit = false;
    for (var k = 0; k < 4; k++) {
      let u = (((i + vec2i(k & 1, k >> 1)) % n) + n) % n;
      let s = textureLoad(surfaces, u, c, 0);
      let level = s.x + E.datum;
      if (s.y > 0.0) {
        hit = hit || (p.y < level + slack + 0.02 * dx && p.y > level - s.y - 1.5);
      } else if (g.w > 1.5) {
        let w = textureLoad(damps, u, c, 0);
        if ((w.w > -50.0 && p.y < level + w.w + 0.06 && p.y > level - 0.5) || (w.x > 0.02 && abs(p.y - level) < 0.35)) { atomicAdd(&counts[c + 1], 1u); return; }
      }
    }
    if (hit) { atomicAdd(&counts[select(min(c + 1, 3), 0, c == 0 && length(p.xz - E.eye.xz) < E.eye.w)], 1u); }
    return;
  }
  if (E.sea > -9.0e4 && p.y < E.sea + slack + E.rise) { atomicAdd(&counts[3], 1u); }
}`
export const sightKernel=device=>once(device,'water in sight',async()=>kernel(device,{module:await shaderModule(device,'water in sight',code),code,entry:'look',names:['E','depths','surfaces','damps','counts'],label:'water in sight'}))

// The rules, apart from the counting. For each band: 0 it is not in view,
// 1 it would be but something hides it, 2 it is seen, or may be.
export function sightRules({hold=HOLD,linger=6,patience=40}={}){
  const row=v=>new Array(BANDS).fill(v),seen=row(-1e9),within=row(-1e9),came=row(-1e9),least=row(0)
  // (All of them count answers, `heard` and `since` frames.)
  let heard=-1,since=0,over=-1e9,k=0
  return {
    // What was counted in frame n. over: something stands in the air over the
    // near water (mist, a fall, drops), which `seen` knows nothing about.
    hear(n,c){
      if(n<=heard||n<since)return
      heard=n;k++
      for(let b=0;b<BANDS;b++){
        if(c.seen[b])seen[b]=k
        if(c.within[b])within[b]=k
        // More of it in view than there was when it was last found hidden.
        if(c.within[b]>1.25*least[b]+2){came[b]=k;least[b]=c.within[b]}
        else if(c.within[b]<least[b])least[b]=c.within[b]
      }
      if(c.over)over=k
    },
    states(n){
      // Nothing heard, or not for long: take no chances.
      if(heard<since||n-heard>patience)return row(2)
      return seen.map((at,b)=>k-within[b]>=linger&&k-at>=linger?0:k-at<hold||k-came[b]<hold||b<2&&k-over<hold?2:1)
    },
    // From frame n on the eye is somewhere else: what was counted before says
    // nothing about it.
    forget(n=0){since=n;over=-1e9;for(const a of [seen,within,came])a.fill(-1e9);least.fill(0)}
  }
}

export async function waterSight(renderer,{fields}){
  const backend=renderer.backend,device=backend.device,look=await sightKernel(device)
  const E=uniformBlock(device,'Sight',FIELDS,'water in sight'),groups=bindings(),rules=sightRules()
  const size=4*(COUNTS+2),counts=device.createBuffer({label:'water in sight',size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC})
  const slots=Array.from({length:4},()=>({buffer:device.createBuffer({label:'water in sight',size,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}),busy:false}))
  const surfaces=fields.maps.surface.texture.createView({dimension:'2d-array'}),damps=fields.maps.damp.texture.createView({dimension:'2d-array'}),views=new WeakMap()
  let sent=null,before=null,looks=0
  const api={
    counts,rules,last:null,
    states:n=>rules.states(n),forget:n=>rules.forget(n),
    // First in the water's encoder, while the fields are those of the last
    // picture. depth: its depth as a texture of Three, back: from its clip
    // space to the world, frame: number of this frame.
    look(encoder,{frame,depth,back,eye,reach,datum,sea,rise}){
      const slot=slots.find(s=>!s.busy),old=before
      sent=null;before=[...eye]
      if(!slot)return
      sent={frame,slot,blind:true}
      encoder.clearBuffer(counts)
      const t=depth&&backend.get(depth)?.texture
      // (Without a picture to look at everything in view counts as seen.)
      if(!t||t.sampleCount>1||!(t.usage&GPUTextureUsage.TEXTURE_BINDING)||!old)return
      let view=views.get(t)
      if(!view)views.set(t,view=t.createView({aspect:'depth-only'}))
      // Another pixel of every square in each frame, none beside the last one.
      const k=(looks++*29)%(STEP*STEP)
      E.set({back,grids:fields.grids.value.elements,eye:[...old,reach],shift:[k%STEP,Math.floor(k/STEP)],datum,sea:sea??-1e5,rise,sky:renderer.reversedDepthBuffer?0:1}).flush()
      const pass=encoder.beginComputePass({label:'water in sight'})
      look.run(pass,groups.get(look,{E:E.buffer,depths:view,surfaces,damps,counts}),Math.ceil(t.width/STEP/8),Math.ceil(t.height/STEP/8))
      pass.end();sent.blind=false
    },
    // Last in it, when the tiles are counted. falls, spray: buffers whose
    // second number says how many there are.
    ask(encoder,{falls,spray}){
      const s=sent?.slot
      if(!s)return
      encoder.copyBufferToBuffer(counts,0,s.buffer,0,4*COUNTS)
      if(falls)encoder.copyBufferToBuffer(falls,4,s.buffer,4*COUNTS,4)
      if(spray)encoder.copyBufferToBuffer(spray,4,s.buffer,4*COUNTS+4,4)
      s.busy=true
    },
    // After it was sent off.
    hear(){
      const q=sent,s=q?.slot
      sent=null
      if(!s)return
      s.buffer.mapAsync(GPUMapMode.READ).then(()=>{
        const v=[...new Uint32Array(s.buffer.getMappedRange())];s.buffer.unmap();s.busy=false
        const within=v.slice(BANDS,2*BANDS),near=within[0]+within[1]>0
        api.last={frame:q.frame,seen:q.blind?within:v.slice(0,BANDS),within,misty:v[2*BANDS]>0,over:v[2*BANDS]>0||near&&v[COUNTS]+v[COUNTS+1]>0}
        rules.hear(q.frame,api.last)
      }).catch(()=>{s.busy=false})
    },
    dispose(){E.destroy();counts.destroy();for(const s of slots)s.buffer.destroy();groups.clear()}
  }
  return api
}
