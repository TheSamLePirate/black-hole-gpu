import {StorageTexture,HalfFloatType,LinearFilter,Vector3} from "../../three/build/three.webgpu.js"
import {positionWorld,texture,vec2,smoothstep} from "../../three/build/three.tsl.js"
import {earth} from './scattering.js'
import {sunLight} from './sun-light.js'

// Regional shadows beyond the caster cache. Keep the light source and
// the terrain independent of which patches the camera currently sees.
// A receiver above the terrain (tree, water, mist) can clear the ridge.
const active=new WeakMap()
export const terrainShadow=sun=>active.get(sun)
// Three's materials have that shadow in the colour of the light. A shader that
// takes the sun from the light itself asks here how much of it comes over the
// ridges to a place: a node, or null without them, as cloud-shadow.js has it for
// clouds. Ask while the shader is being built.
export const terrainShade=(sun,place)=>active.get(sun)?.at?.(place)??null

export function horizonGrid({nx,nz,origin,cell,heights},limit=8192){
  if(![nx,nz].every(n=>Number.isSafeInteger(n)&&n>=2&&n<=limit)||
    !Number.isFinite(cell)||cell<=0||!Array.isArray(origin)||origin.length!==2||
    !origin.every(Number.isFinite)||!(heights instanceof Float32Array)||heights.length!==nx*nz)
    throw RangeError('Invalid terrain light grid')
  return Float32Array.of(origin[0],origin[1],1/cell,0)
}

export async function terrainHorizon(renderer,sun,terrain){
  if(!sun?.isDirectionalLight||active.has(sun))throw Error('Expected a directional sun without a terrain horizon')
  const {nx,nz,origin,cell,heights}=terrain
  const {device}=renderer.backend
  const grid=horizonGrid(terrain,device.limits.maxTextureDimension2D)
  const module=device.createShaderModule({label:'Terrain horizon',code:horizonShader})
  const C=GPUShaderStage.COMPUTE,layout=device.createBindGroupLayout({label:'Terrain horizon',entries:[
    {binding:0,visibility:C,buffer:{type:'read-only-storage'}},{binding:1,visibility:C,buffer:{type:'storage'}},
    {binding:2,visibility:C,storageTexture:{format:'rgba16float'}},{binding:3,visibility:C,buffer:{hasDynamicOffset:true}},
    {binding:4,visibility:C,buffer:{type:'storage'}},{binding:5,visibility:C,buffer:{type:'storage'}}]})
  const [sweep,shade]=await Promise.all(['sweep','shade'].map(entryPoint=>device.createComputePipelineAsync({
    label:'Terrain horizon '+entryPoint,layout:device.createPipelineLayout({bindGroupLayouts:[layout]}),compute:{module,entryPoint}})))
  const map=new StorageTexture(nx,nz)
  map.name='Terrain horizon'
  map.type=HalfFloatType
  map.minFilter=map.magFilter=LinearFilter
  map.generateMipmaps=false
  renderer.initTexture(map)
  const image=renderer.backend.get(map).texture
  const U=GPUBufferUsage
  const bed=device.createBuffer({size:heights.byteLength,usage:U.STORAGE|U.COPY_DST})
  const sky=device.createBuffer({size:heights.byteLength,usage:U.STORAGE})
  const uniforms=device.createBuffer({size:STRIPS*256,usage:U.UNIFORM|U.COPY_DST})
  const rays=device.createBuffer({size:rayRoom(nx,nz)*4,usage:U.STORAGE}),crests=device.createBuffer({size:(nx+nz+4)*8,usage:U.STORAGE})
  device.queue.writeBuffer(bed,0,heights)
  let low=Infinity,top=-Infinity
  for(const h of heights){if(h<low)low=h;if(h>top)top=h}
  const group=device.createBindGroup({layout,entries:[
    {binding:0,resource:{buffer:bed}},{binding:1,resource:{buffer:sky}},
    {binding:2,resource:image.createView()},{binding:3,resource:{buffer:uniforms,size:64}},
    {binding:4,resource:{buffer:rays}},{binding:5,resource:{buffer:crests}}]})

  const original=sun.colorNode
  function sample(p){
    const uv=p.xz.sub(vec2(...origin)).div(cell).add(.5).div(vec2(nx,nz))
    const border=uv.min(uv.oneMinus()).mul(vec2(nx,nz))
    const weight=smoothstep(0,8,border.x.min(border.y))
    const q=texture(map,uv).level(0)
    const above=p.y.sub(q.x).max(0).sub(q.y)
    const visibility=smoothstep(q.w.negate(),q.w,above)
    const skyView=q.z.oneMinus().mul(weight).oneMinus()
    return {visibility:visibility.oneMinus().mul(weight).oneMinus(),skyView}
  }
  const {visibility,skyView}=sample(positionWorld)
  const light=(original??sunLight(sun)).mul(visibility)
  sun.colorNode=light
  const last=new Vector3(),before=new Vector3(),dir=new Vector3(),target=new Vector3()
  let updates=0,done=STRIPS,plan=null
  active.set(sun,{grid,texture:image,at:place=>sample(place).visibility,get revision(){return updates}})
  // Call it in every frame. A sun that moves at about its own pace gets a new
  // map strip by strip in as many frames. One that leaps or runs, and "whole",
  // gets it at once.
  function update(whole=false){
    sun.getWorldPosition(dir).sub(sun.target.getWorldPosition(target)).normalize()
    if(!dir.lengthSq())throw Error('The sun needs a direction')
    const runs=whole||before.distanceTo(dir)>5e-5
    before.copy(dir)
    // Less than half a metre of motion after a five kilometre flight.
    const moved=last.distanceToSquared(dir)>=1e-8
    if(moved&&(runs||done===STRIPS)){last.copy(dir);prepare();done=0}
    if(done===STRIPS)return
    const encoder=device.createCommandEncoder()
    const pass=encoder.beginComputePass({label:'Terrain horizon'}),across=Math.ceil((plan.room-2)/8)
    do{
      const lines=Math.ceil((plan.strips[done][1]-plan.strips[done][0])/8)
      pass.setBindGroup(0,group,[done*256])
      pass.setPipeline(sweep)
      pass.dispatchWorkgroups(Math.ceil(plan.count/64))
      pass.setPipeline(shade)
      pass.dispatchWorkgroups(plan.swap?across:lines,plan.swap?lines:across)
      done++
    }while(done<STRIPS&&(runs||!updates))
    pass.end()
    device.queue.submit([encoder.finish()])
    if(done===STRIPS)updates++
  }
  function prepare(){
    plan=rayPlan(nx,nz,dir.x,dir.z)
    const data=new Float32Array(STRIPS*64),whole=new Int32Array(data.buffer)
    // After sunset a shadow climbs over the crest that throws it.
    const falls=Math.max(0,-dir.y)/Math.max(1e-4,Math.hypot(dir.x,dir.z)),round=1000*earth.radius
    const far=Math.min(Math.hypot(nx,nz)*cell,falls*round),climb=far*(falls-far/(2*round))
    plan.strips.forEach((strip,i)=>{
      data.set([dir.x,dir.y,dir.z,updates===0?1:0,cell,low-cell*4,(top+climb-low+cell*4)/0xfffff,plan.slip],i*64)
      whole.set([plan.first,plan.room,plan.count,...strip],i*64+8)
    })
    device.queue.writeBuffer(uniforms,0,data)
  }
  function dispose(){
    if(sun.colorNode===light)sun.colorNode=original
    active.delete(sun)
    map.dispose();for(const b of [bed,sky,rays,crests,uniforms])b.destroy()
  }
  return {update,dispose,sample,skyView,map,stats:()=>({nx,nz,cell,updates,bytes:heights.byteLength*4+rays.size+crests.size+uniforms.size})}
}

// Rays of light cross the land side by side, one point of the grid apart, and
// go from one line of the grid to the next along the axis they are closer to.
// "slip" is how far a line further they were aside, "first" the number of the
// first ray, "count" how many it takes to cover the land. On each line there
// are never more of them on the land than fit into "room" places. The lines
// are worked on in "strips", those nearest to the sun first.
const STRIPS=8
export function rayPlan(nx,nz,x,z){
  const swap=Math.abs(z)>Math.abs(x),[along,across]=swap?[nz,nx]:[nx,nz],[a,b]=swap?[z,x]:[x,z]
  const slip=a?b/Math.abs(a):0,drift=slip*(along-1)
  const first=Math.floor(Math.min(0,drift)),count=Math.floor(Math.max(0,drift))+across+1-first
  const strips=Array.from({length:STRIPS},(_,i)=>[i,i+1].map(k=>Math.floor(k*along/STRIPS)))
  return {swap,slip,first,count,room:across+2,strips}
}
const rayRoom=(nx,nz)=>Math.max(Math.ceil(nx/STRIPS)*(nz+2),Math.ceil(nz/STRIPS)*(nx+2))

export const horizonShader=/* wgsl */`
@group(0) @binding(0) var<storage,read> ground: array<f32>;
@group(0) @binding(1) var<storage,read_write> open_sky: array<f32>;
@group(0) @binding(2) var result: texture_storage_2d<rgba16float,write>;
// "low" and "fine" turn heights into whole numbers, see keep.
struct Horizon { sun: vec4f, cell: f32, low: f32, fine: f32, slip: f32, first: i32, room: i32, count: i32, begin: i32, end: i32 }
@group(0) @binding(3) var<uniform> state: Horizon;
@group(0) @binding(4) var<storage,read_write> rays: array<u32>;
@group(0) @binding(5) var<storage,read_write> crests: array<vec2f>;

fn height(ij: vec2i, dims: vec2i) -> f32 {
  let q = clamp(ij, vec2i(0), dims - 1);
  return ground[q.y*dims.x+q.x];
}

// Whether the light is closer to the Z axis, and the size of the land along
// the light and across it.
fn turned() -> bool { return abs(state.sun.z) > abs(state.sun.x); }
fn spans(dims: vec2i) -> vec2i { return select(dims,dims.yx,turned()); }
// How much lower a ray is after so many lines. The round planet falls away
// from a straight line to the sun. Once the sun has set, the shadow of the
// land climbs on, and where there is no land in the way the light of each
// height knows when it ends.
fn drop_after(lines: f32) -> f32 {
  let axis = max(0.0001,select(abs(state.sun.x),abs(state.sun.z),turned()));
  let r = lines*state.cell*max(1.0,length(state.sun.xz)/axis);
  return r*(state.sun.y/max(0.0001,length(state.sun.xz))+r*${1/(2000*earth.radius)});
}
// The altitude below which a place lies in shadow, in steps of some
// millimetres, and how many lines away the crest is that throws it.
fn keep(high: f32, lines: i32) -> u32 {
  if (high <= state.low) { return 0u; }
  return (u32(clamp((high-state.low)/state.fine,0.0,1048575.0))<<12u)|u32(min(lines,4095));
}
fn seat(line: i32, ray: i32) -> i32 { return (line-state.begin)*state.room+(ray-state.first)%state.room; }
fn kept(line: i32, ray: i32) -> vec2f {
  let v = rays[seat(line,ray)];
  return vec2f(f32(v>>12u)*state.fine+state.low,f32(v&4095u));
}

// Follow each ray from the sunward side of the land to the other. It only
// has to remember one crest, the one that throws the longest shadow, also
// from one strip to the next.
@compute @workgroup_size(64)
fn sweep(@builtin(global_invocation_id) id: vec3u) {
  if (i32(id.x) >= state.count) { return; }
  let dims = vec2i(textureDimensions(result));
  let size = spans(dims);
  let ray = state.first+i32(id.x);
  let sunward = select(state.sun.x,state.sun.z,turned()) > 0.0;
  // The lines on which the ray is over the land or right beside it.
  var line = state.begin;
  var last = state.end-1;
  if (abs(state.slip) > 0.000001) {
    let a = (f32(ray)+1.0)/state.slip;
    let b = f32(ray-size.y)/state.slip;
    line = max(line,i32(ceil(min(a,b))));
    last = min(last,i32(floor(max(a,b))));
  }
  var crest = state.low;
  var gone = 0;
  if (state.begin > 0) {
    let v = crests[id.x];
    crest = v.x;
    gone = i32(v.y);
  }
  for (; line <= last; line++) {
    let shade = max(state.low,crest-drop_after(f32(gone)));
    rays[seat(line,ray)] = keep(shade,gone);
    let across = clamp(f32(ray)-state.slip*f32(line),0.0,f32(size.y-1));
    let along = select(line,size.x-1-line,sunward);
    let j = min(i32(across),size.y-2);
    let i = select(vec2i(j,j+1)*dims.x+along,along*dims.x+vec2i(j,j+1),turned());
    let land = mix(ground[i.x],ground[i.y],across-f32(j));
    if (land >= shade) { crest = land; gone = 0; }
    gone++;
  }
  crests[id.x] = vec2f(crest,f32(gone));
}

// The portion of the hemisphere above the local tangent that sees sky.
// Sample longer distances more sparsely. Only the first update needs it.
fn sky_fraction(q: vec2i, here: f32, dims: vec2i) -> f32 {
  let x = vec2i(1,0);
  let z = vec2i(0,1);
  let n = normalize(vec3f(height(q-x,dims)-height(q+x,dims),2.0*state.cell,height(q-z,dims)-height(q+z,dims)));
  let compass = array(vec2i(1,0),vec2i(1,1),vec2i(0,1),vec2i(-1,1),vec2i(-1,0),vec2i(-1,-1),vec2i(0,-1),vec2i(1,-1));
  var blocked = 0.0;
  for (var i = 0; i < 8; i++) {
    var high = 0.0;
    for (var d = 1; d <= 512; d += max(1,d/8)) {
      let offset = d*compass[i];
      let a = q + offset;
      if (any(a < vec2i(0)) || any(a >= dims)) { break; }
      let delta = vec3f(vec2f(offset)*state.cell, height(a,dims)-here).xzy;
      high = max(high, dot(normalize(delta),n));
    }
    blocked += high*high;
  }
  return clamp(1.0-blocked*0.125,0.1,1.0);
}

@compute @workgroup_size(8,8)
fn shade(@builtin(global_invocation_id) id: vec3u) {
  let dims = vec2i(textureDimensions(result));
  let size = spans(dims);
  let swap = turned();
  let part = select(vec2i(id.xy),vec2i(id.yx),swap);
  let line = state.begin+part.x;
  if (line >= state.end || part.y >= size.y) { return; }
  let sunward = select(state.sun.x,state.sun.z,swap) > 0.0;
  let at = vec2i(select(line,size.x-1-line,sunward),part.y);
  let q = select(at,at.yx,swap);
  let index = q.y*dims.x+q.x;
  let here = ground[index];
  if (state.sun.w > 0.0) { open_sky[index] = sky_fraction(q,here,dims); }
  // Between the two rays that pass on either side.
  let ray = f32(at.y)+state.slip*f32(line);
  let a = kept(line,i32(floor(ray)));
  let b = kept(line,i32(floor(ray))+1);
  // The sun is half a degree wide, so the edge of a shadow is as wide as the
  // crest is far.
  let axis = max(0.0001,select(abs(state.sun.x),abs(state.sun.z),swap));
  let soft = state.cell*(0.26+vec2f(a.y,b.y)*0.00465/axis);
  // The height above this place that the light needs to come over the crest.
  let need = max(vec2f(a.x,b.x)-here,-max(vec2f(state.cell*4.0),soft*1.5));
  let mixed = mix(vec2f(need.x,soft.x),vec2f(need.y,soft.y),fract(ray));
  textureStore(result,q,vec4f(here,mixed.x-state.cell*0.31,open_sky[index],mixed.y));
}
`
