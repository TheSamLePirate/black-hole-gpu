// The mountains that the water mirrors where the picture does not show them.
//
// A mirrored ray looks for what it meets in the picture (mirror.js). What lies
// beside it or above it nobody has seen, and from the picture's rim one can
// only guess how far a mountain goes on there: a lake seen from above had pale
// patches with stepped edges on it. But a world knows how high its land is.
// With those heights the outline stands where it stands, and is as soft as the
// water is rough; its colour is still that of the rim. Near things, and what
// stands on the land, a tree or a house, go on as mirror.js has them.
//
//   heights [nz*nx], cell, origin [x, z]: metres, as the land's own long shadow
//   takes them (lighting/horizon.js)
//   beyond: the same of a wider and coarser grid, for a world that goes on
//   behind the edge of those heights, or null. (What stands out there is seen
//   from far inside. Without it a wall of rock five kilometres away was sky in
//   the lake where the picture did not show it, or only just did.)
import {DataUtils} from "../../three/build/three.webgpu.js"
import {SKY_AWAY,LAND_AWAY} from './mirror.js'

const LEVELS=8
// In how many parts the picture's upper edge tells what it cuts off (`cut` below).
export const CUTS=160

// The heights over the lowest of them, and their means over 2, 4, 8 ... cells,
// as the card can blend them: halves are exact enough, a far peak to 2 m.
export function skylineLevels({heights,nx,nz}){
  if(![nx,nz].every(n=>Number.isSafeInteger(n)&&n>=2&&n<=8192)||heights?.length!==nx*nz)throw RangeError('The heights of a skyline are a grid of nx times nz numbers')
  let base=Infinity,top=-Infinity
  for(const h of heights){if(h<base)base=h;if(h>top)top=h}
  if(!Number.isFinite(top-base))throw RangeError('The heights of a skyline are numbers')
  // (Plain loops: a million numbers through Array.from took half a second.)
  const levels=[],first=new Float32Array(nx*nz)
  for(let k=0;k<first.length;k++)first[k]=heights[k]-base
  for(let at={width:nx,height:nz,data:first};;){
    const {width:w,height:d,data}=at,halves=new Uint16Array(data.length)
    for(let k=0;k<halves.length;k++)halves[k]=DataUtils.toHalfFloat(data[k])
    levels.push({width:w,height:d,data:halves})
    if(levels.length===LEVELS||Math.min(w,d)<4)return {base,top,levels}
    const width=w>>1,height=d>>1,mean=new Float32Array(width*height)
    for(let j=0,k=0;j<height;j++)for(let i=0;i<width;i++,k++){const a=2*j*w+2*i;mean[k]=.25*(data[a]+data[a+1]+data[a+w]+data[a+w+1])}
    at={width,height,data:mean}
  }
}

// The heights and those of the wider grid around them as one grid, whose rows and
// columns lie further apart outside: so one texture does for both, and the means
// of one go over into those of the other. lead: how many of them come before the first
// that lies closer, far: how many metres those outside are apart.
export function skylineAround({heights,nx,nz,cell,origin,beyond=null}){
  if(!beyond)return {heights,nx,nz,lead:[0,0],far:cell}
  const {heights:wide,nx:w,nz:d,cell:far,origin:from}=beyond
  if(![w,d].every(n=>Number.isSafeInteger(n)&&n>=2)||wide?.length!==w*d||!(far>=cell)||from?.length!==2||!Array.from(from).every(Number.isFinite))throw RangeError('What lies beyond a skyline is a grid of heights too, no finer than its own')
  // Where every row and column lies in the wider grid.
  const lead=[],along=[]
  for(const [k,n,m] of [[0,nx,w],[1,nz,d]]){
    const room=x=>Math.max(0,Math.floor(x/far+1e-6)),end=origin[k]+(n-1)*cell,before=room(origin[k]-from[k]),after=room(from[k]+(m-1)*far-end)
    lead.push(before)
    along.push(Float64Array.from({length:before+n+after},(_,i)=>{
      const at=i-before,x=at<0?origin[k]+at*far:at<n?origin[k]+at*cell:end+(at-n+1)*far
      return Math.min(Math.max((x-from[k])/far,0),m-1)
    }))
  }
  const [across,down]=along,out=new Float32Array(across.length*down.length)
  for(let j=0,o=0;j<down.length;j++){
    const row=j-lead[1],z=Math.min(Math.floor(down[j]),d-2),b=down[j]-z
    for(let i=0;i<across.length;i++,o++){
      if(i===lead[0]&&row>=0&&row<nz){out.set(heights.slice(row*nx,row*nx+nx),o);i+=nx-1;o+=nx-1;continue}
      const x=Math.min(Math.floor(across[i]),w-2),a=across[i]-x,k=z*w+x
      out[o]=(wide[k]*(1-a)+wide[k+1]*a)*(1-b)+(wide[k+w]*(1-a)+wide[k+w+1]*a)*b
    }
  }
  return {heights:out,nx:across.length,nz:down.length,lead,far}
}

// On the card, with what the shader wants to know about it: `lies` where the
// first and the last of the closer heights are, `stands` the lowest and the
// highest, the size of a cell there and outside (0: there is no skyline), and `lead`.
export function skylineTexture(device,land){
  const {cell,origin,nx:n,nz:m}=land
  if(!(cell>0)||origin?.length!==2||!Array.from(origin).every(Number.isFinite))throw RangeError('A skyline needs the size of its cells and where the first one lies')
  const {heights,nx,nz,lead,far}=skylineAround(land),{base,top,levels}=skylineLevels({heights,nx,nz})
  const texture=device.createTexture({label:'skyline over the water',size:[nx,nz],format:'r16float',mipLevelCount:levels.length,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST})
  let bytes=0
  for(const [mipLevel,{width,height,data}] of levels.entries()){device.queue.writeTexture({texture,mipLevel},data,{bytesPerRow:2*width},[width,height]);bytes+=data.byteLength}
  return {texture,bytes,lies:[...origin,origin[0]+(n-1)*cell,origin[1]+(m-1)*cell],stands:[base,top,cell,far],lead,destroy(){texture.destroy()}}
}
export const NO_SKYLINE={lies:[0,0,0,0],stands:[0,0,1,0],lead:[0,0],over:[0,0,0,0]}

// A summit that stands in the clouds cannot be seen, and heights say nothing of
// clouds. Under a low grey sky the lake mirrored peaks with sharp outlines that
// nobody saw above it. So the weather is asked how
// low they hang over the land, place by place and a few places in every frame:
// ask({x, y, z}) gives how many metres `inside` a cloud that is, negative outside,
// and how much `water` it holds there (`cloudAt`, clouds/answers.js).
const PLACES=32,ASKS=12
export function skylineCeiling(device,land){
  const {heights,nx,nz,cell,origin:[x0,z0]}=land.beyond??land,n=PLACES,wide=(nx-1)*cell,deep=(nz-1)*cell
  // (Above the highest land nobody asks, but up to there at every place: a cloud
  // hides what stands behind it as well.)
  let low=Infinity,top=-Infinity
  for(const h of heights){if(h<low)low=h;if(h>top)top=h}
  // Of each place: how much of it lies under a cloud, and from what height on.
  const cover=new Float32Array(n*n),base=new Float32Array(n*n),half=new Uint16Array(2*n*n)
  const texture=device.createTexture({label:'clouds over the land around the water',size:[n,n],format:'rg16float',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST})
  // (A place without clouds gets the height that they have elsewhere, for the shader
  // takes the mean of four.)
  const show=()=>{
    let sum=0,all=0
    for(let k=0;k<n*n;k++){all+=cover[k];sum+=cover[k]*base[k]}
    const usual=all?sum/all:top
    for(let k=0;k<n*n;k++){half[2*k]=DataUtils.toHalfFloat(cover[k]);half[2*k+1]=DataUtils.toHalfFloat((cover[k]?base[k]:usual)*.001)}
    device.queue.writeTexture({texture},half,{bytesPerRow:4*n},[n,n])
  }
  let next=0,laps=0
  // over: where all of it lies, for the shader, once there is an answer for every place.
  return {texture,bytes:half.byteLength,over:[x0,z0,1/wide,1/deep],get laps(){return laps},cover,base,
    look(ask,asks=laps?ASKS:8*ASKS){
      const row=Math.floor(next/n),lap=laps
      while(asks>0){
        const k=next,x=x0+(k%n+.5)*wide/n,z=z0+(Math.floor(k/n)+.5)*deep/n
        let y=low,found=false
        while(y<top){
          const {inside,water}=ask({x,y,z});asks--
          if(inside>=30&&water>.2){found=true;break}
          y+=Math.max(-inside,40)
        }
        asks--
        // (Clouds drift, and between two answers to a place the picture goes on.)
        const share=laps?.4:1
        if(found)base[k]=cover[k]>0?base[k]+(y-base[k])*share:y
        cover[k]+=((found?1:0)-cover[k])*share
        if(cover[k]<.004)cover[k]=0
        if(++next===n*n){next=0;laps++}
      }
      if(laps!==lap||Math.floor(next/n)!==row)show()
    },
    destroy(){texture.destroy()}}
}

// Asks for `S.lies`, `S.stands`, `S.lead` and `S.over`, the textures `skyline` and
// `ceiling` and the sampler `smp`.
export const skylineWgsl=/* wgsl */`
// In which row and column of the heights a place lies.
fn land_place(p: vec2f) -> vec2f {
  let inner = clamp(p, S.lies.xy, S.lies.zw);
  return S.lead + 0.5 + (inner - S.lies.xy) / S.stands.z + (p - inner) / S.stands.w;
}
// How high the land stands there, a mean over so many metres. (Half a place of
// that size away from the edge of the world, for the sampler goes on there with
// the other side of it: far mountains stood in the lake that are behind one. And
// as far inside where the rows begin to lie further apart: a mean of both would
// be one over all that stands out there.)
fn land_height(p: vec2f, wide: f32) -> f32 {
  let beyond = any(p != clamp(p, S.lies.xy, S.lies.zw));
  let level = log2(max(wide / select(S.stands.z, S.stands.w, beyond), 1.0));
  let edge = 0.5 * exp2(ceil(level));
  let size = vec2f(textureDimensions(skyline));
  let low = select(S.lead, vec2f(0.0), beyond);
  let high = select(S.lead + 1.0 + (S.lies.zw - S.lies.xy) / S.stands.z, size, beyond);
  let away = min(vec2f(edge), 0.5 * (high - low));
  return S.stands.x + textureSampleLevel(skyline, smp, clamp(land_place(p), low + away, high - away) / size, level).x;
}
// What a ray that goes up from there meets of it, and rough water a cone around
// it, that reaches as far to both sides as soft says (a tangent). The steps
// grow with the way, and so does the stretch that each of them takes the mean
// of; around the highest come closer ones, twice, so that a sharp peak is as
// high as it is. Returns by how many times soft the land stands higher there
// than the ray goes (from 1 on all of the cone ends on it, from -1 on none), and
// how near it is, 1/m along the level: the mean of eight rays of that cone, so
// that behind the rim of a hill it is not all at once something else. (shift,
// -.5 to .5: by how much of the way from one of the eight to the next all of
// them are moved. With another one in every pixel and picture their eight small
// steps are none, and nobody sees where the steps of the way fall.)
struct LandMet { over: f32, near: f32 }
// How much no cloud hides of a place on the land from one below: they do where the
// way there goes through them, not only where that land stands. (A layer has gaps.
// One right over a summit drew a dark stripe into the pale image of the clouds.)
// wide: how many metres the cone of rough water reaches up and down there; the
// underside of the clouds is as soft in it as the outline of a mountain. (What hangs
// lower than the water, in the valley below a mountain lake, hides nothing from it.)
fn below_clouds(place: vec3f, land: vec3f, wide: f32) -> f32 {
  if (S.over.z == 0.0) { return 1.0; }
  let goes_in = 1000.0 * clouds_over(land).y + 60.0 + wide;
  let first = saturate((goes_in - place.y) / max(land.y - place.y, 1.0));
  var left = 1.0;
  for (var k = 0.0; k < 3.5; k += 1.0) {
    let p = mix(place, land, mix(first, 1.0, k / 3.0));
    let c = clouds_over(p);
    let low = 1000.0 * c.y;
    left = min(left, 1.0 - c.x * smoothstep(-20.0 - wide, 60.0 + wide, p.y - low) * smoothstep(-100.0, 0.0, low - place.y));
  }
  return left;
}
// How much of a place lies under a cloud, and how high that hangs, km.
fn clouds_over(p: vec3f) -> vec2f {
  let edge = ${(.5/PLACES).toFixed(6)};
  return textureSampleLevel(ceiling, smp, clamp((p.xz - S.over.xy) * S.over.zw, vec2f(edge), vec2f(1.0 - edge)), 0.0).xy;
}
fn land_meets(origin: vec3f, ray: vec3f, soft: f32, shift: f32) -> LandMet {
  let level = max(length(ray.xz), 1e-4);
  let way = ray.xz / level;
  let climbs = ray.y / level;
  let low = climbs - soft * (vec4f(0.875, 0.625, 0.375, 0.125) - 0.25 * shift);
  let high = climbs + soft * (vec4f(0.125, 0.375, 0.625, 0.875) + 0.25 * shift);
  let room = S.stands.y - origin.y;
  var rise = -1e3;
  var crest = 0.0;
  var near_low = vec4f(0.0);
  var near_high = vec4f(0.0);
  var last = vec2f(0.0);
  var r = 3.0 * S.stands.z * (1.0 + 0.08 * shift);
  for (var i = 0; i < 80 && room > r * max(rise, climbs - soft); i++) {
    let p = origin.xz + way * r;
    let at = land_place(p);
    if (any(at != clamp(at, vec2f(0.0), vec2f(textureDimensions(skyline))))) { break; }
    let h = land_height(p, 0.04 * r) - origin.y;
    if (h > rise * r) { rise = h / r; crest = r; }
    near_low = land_first(near_low, low, last, vec2f(r, h));
    near_high = land_first(near_high, high, last, vec2f(r, h));
    last = vec2f(r, h);
    r *= 1.08;
  }
  if (crest == 0.0) { return LandMet(-1e3, 1e-4); }
  var apart = 0.03;
  for (var k = 0; k < 2; k++) {
    let middle = crest;
    for (var i = 0; i < 4; i++) {
      let q = middle * (1.0 + apart * (f32(i) - select(2.0, 1.0, i > 1)));
      let s = (land_height(origin.xz + way * q, 0.25 * apart * q) - origin.y) / q;
      if (s > rise) { rise = s; crest = q; }
    }
    apart *= 0.33;
  }
  // (A ray that only just meets the highest of it counts for next to nothing.)
  let of_low = select(vec4f(0.0), saturate((rise - low) / (0.25 * soft)), near_low > vec4f(0.0));
  let of_high = select(vec4f(0.0), saturate((rise - high) / (0.25 * soft)), near_high > vec4f(0.0));
  let met = dot(of_low + of_high, vec4f(1.0));
  return LandMet((rise - climbs) / soft, select(1.0 / crest, (dot(of_low, near_low) + dot(of_high, near_high)) / max(met, 1e-4), met > 1e-3));
}
// Four rays that climb like that: where each of them first went below the land,
// between the last step and this one (way, height).
fn land_first(known: vec4f, climb: vec4f, last: vec2f, now: vec2f) -> vec4f {
  let after = now.y - now.x * climb;
  let before = select(last.y - last.x * climb, -after, vec4<bool>(last.x == 0.0));
  let at = mix(vec4f(last.x), vec4f(now.x), clamp(before / min(before - after, vec4f(-1e-6)), vec4f(0.0), vec4f(1.0)));
  return select(known, 1.0 / max(at, vec4f(1.0)), (known == vec4f(0.0)) & (after > vec4f(0.0)));
}
`

// Within the passes of the picture (picture-wgsl.js). met: what mirror.js says
// this pixel of the water mirrors: where in the picture, how much of it is no
// open sky, and how far away it is. In a calm lake that is it, but for what lies
// beside the picture. The rougher the water, the more of the land around is in
// every pixel; one ray, that ends on a mountain or in the sky above it, would
// draw the outline as hard as in a mirror. Returns how much and how far away.
export const besideWgsl=/* wgsl */`
// What a pixel shows: how many metres along the view it is away, how high the
// land is where it stands, and how high above that it is.
fn stands_there(at: vec2i, z: f32) -> vec3f {
  let away = S.proj[3].z / (S.proj[2].z + z);
  let there = (S.world * vec4f(sight_to(at, away), 1.0)).xyz;
  // (On a cliff the heights of one cell say little, so the highest around it.)
  let c = S.stands.z;
  let ground = max(max(land_height(there.xz + vec2f(c, 0.0), 0.0), land_height(there.xz - vec2f(c, 0.0), 0.0)),
    max(land_height(there.xz + vec2f(0.0, c), 0.0), land_height(there.xz - vec2f(0.0, c), 0.0)));
  return vec3f(away, ground, there.y - ground);
}
// How surely that belongs to a tree or a house, and not to the land itself.
fn treelike(s: vec3f) -> f32 { return smoothstep(1.0, 1.6, s.z / (4.0 + 0.012 * s.x)); }
// What of all that the picture's upper edge cuts off, in ${CUTS} parts of it: how
// much of each part is a tree or a house, 1/m how near, how high the land is
// there and how high above it the edge cuts. A crown is a sieve. Asked for one
// pixel of the edge it said leaf to one ray and gap to the next, the first ended
// in the tree and the other in the sky above the mountain behind it, and on
// the water under a wood lay white dots.
@compute @workgroup_size(16)
fn cut(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(depths));
  let first = i32(id.x) * size.x / ${CUTS};
  let count = 4 * max((i32(id.x) + 1) * size.x / ${CUTS} - first, 1);
  var sum = vec4f(0.0);
  for (var k = 0; k < count; k++) {
    let at = min(vec2i(first + k / 4, k % 4), size - 1);
    let z = textureLoad(depths, at, 0);
    if (z == select(0.0, 1.0, S.proj[2].z < -0.5)) { continue; }
    let s = stands_there(at, z);
    // (Leaves right before the eye hang on this side of all water.)
    sum += treelike(s) * smoothstep(6.0, 10.0, s.x) * vec4f(1.0, 1.0 / s.x, s.yz);
  }
  cutOut[id.x] = vec4f(sum.x / f32(count), sum.yzw / max(sum.x, 1e-4));
}
// The same around a place of that edge (0 to 1), a mean over six parts.
fn cut_off(x: f32) -> vec4f {
  let p = x * ${CUTS.toFixed(1)} - 0.5;
  var sum = vec4f(0.0);
  for (var k = -2.0; k < 3.5; k += 1.0) {
    let i = floor(p) + k;
    let c = cuts[u32(clamp(i, 0.0, ${(CUTS-1).toFixed(1)}))];
    sum += (1.0 + cos(1.0471976 * (i - p))) * c.x * vec4f(1.0, c.yzw);
  }
  return vec4f(sum.x / 6.0, sum.yzw / max(sum.x, 1e-4));
}
fn mirror_beside(met: vec4f, origin: vec3f, ray: vec3f, unseen: f32, shift: f32) -> vec2f {
  if (S.stands.w == 0.0) { return met.zw; }
  let soft = max(sqrt(1.5 * unseen), 1.5 / S.eye.w);
  let rim = 1.0 - min(smoothstep(0.0, 0.05, min(met.x, 1.0 - met.x)), smoothstep(0.0, max(0.5 * soft * abs(S.proj[1].y), 0.02), met.y));
  // (An eye close over the water sees a mountain at the same place of it, at
  // whatever distance the ray is taken to end. From high above it does not, and
  // there the outline would be a step from one place to another.)
  let apart = S.eye.w * max(-dot(origin, world_up()), 0.0) / (length(origin) + 500.0);
  let above = smoothstep(3.0, 12.0, soft * S.eye.w) * smoothstep(4.0, 16.0, apart);
  let part = max(select(1.0, rim, water_mirror_seen), above);
  if (part <= 0.0) { return met.zw; }
  let size = vec2i(textureDimensions(depths));
  let at = clamp(vec2i(vec2f(met.x, max(met.y, water_mirror_row)) * vec2f(size)), vec2i(0), size - 1);
  let z = textureLoad(depths, at, 0);
  let open = z == select(0.0, 1.0, S.proj[2].z < -0.5);
  // What is nearer than some cells of the heights the picture knows better, and
  // so it does what stands on the land: a tree, a house. (Seen from high above
  // only the first: there one ray, that meets a tree or passes it, is a step.)
  let place = (S.world * vec4f(origin, 1.0)).xyz;
  let world = (S.world * vec4f(ray, 0.0)).xyz;
  let up = met.y <= 0.0;
  var own = 1.0 - smoothstep(4.0 * S.stands.z, 12.0 * S.stands.z, met.w);
  if (!open && above < 1.0) {
    let s = stands_there(at, z);
    let tree = treelike(s);
    // (What the picture's side cuts off goes on for as high again, no higher.)
    own = select(max(own, (1.0 - above) * tree * (1.0 - smoothstep(1.5, 2.5, (place.y + world.y * met.w - s.y) / max(s.z, 0.1)))), own * (1.0 - tree), up);
  }
  // What the upper edge cuts off of them goes on in the same way: how much of
  // that this pixel mirrors, and how near it is. (Beside pictures through a wide
  // lens, which show their tops, most end at 1 to 1.5 times the height of the cut.)
  var crown = vec2f(0.0);
  if (up && above < 1.0 && ray.z < -0.02) {
    let a = S.proj * vec4f(origin, 1.0);
    let d = S.proj * vec4f(ray, 0.0);
    let leaves = (a.w - a.y) / max(d.y - d.w, 1e-5);
    let c = cut_off(saturate(0.5 * (a.x + d.x * leaves) / max(a.w + d.w * leaves, 1e-3) + 0.5));
    let passes = (1.0 / max(c.y, 1e-5) + origin.z) / -ray.z;
    if (c.x > 0.0 && passes > 0.0) {
      crown = vec2f((1.0 - above) * c.x * smoothstep(0.0, 0.25, passes / leaves) * (1.0 - smoothstep(1.0, 1.5, (place.y + world.y * passes - c.z) / max(c.w, 0.1))), 1.0 / passes);
    }
  }
  let land = land_meets(place, world, soft, shift);
  // Above the land comes the sky, first as the surroundings have it, and where
  // nothing of the land is in it any more as the picture shows it.
  var share = select(0.0, met.z, open && met.w > ${(.9*SKY_AWAY).toFixed(1)}) * smoothstep(1.0, 2.5, -land.over);
  var near = ${(1/SKY_AWAY).toFixed(8)};
  if (land.over > -1.0) {
    // (All of it. The four hundredths that \`water_mirror\` leaves to the sky are for guesses, and
    // these heights are none: at dusk the glow behind a mountain is many times as bright as its
    // slope, and four hundredths of that glow in the lake as well.)
    share = smoothstep(-1.0, 1.0, land.over);
    // (Whose colour is that of the land that is in it, not that of the sky
    // above: so the way ends where the picture shows as high a place as that.)
    let level = max(length(world.xz), 1e-4);
    let far = 1.0 / (level * land.near);
    share *= below_clouds(place, place + world * far, soft * far);
    let shown = S.proj * vec4f(origin + ray * far - world_up() * (max(0.5 * (1.0 - land.over), 0.0) * soft / land.near), 1.0);
    let a = S.proj * vec4f(origin, 1.0);
    let d = S.proj * vec4f(ray, 0.0);
    let y = shown.y / max(shown.w, 1e-3);
    let goes = d.y - y * d.w;
    near = 1.0 / clamp(select(far, (y * a.w - a.y) / goes, shown.w > 0.1 && goes > 1e-5), max(0.5 * far, 0.1), min(far, ${LAND_AWAY.toFixed(1)}));
  }
  share = mix(mix(share, max(share, met.z), own), 0.96, crown.x);
  near = mix(near, max(near, 1.0 / max(met.w, 0.1)), own);
  return vec2f(mix(met.z, share, part), 1.0 / mix(1.0 / max(met.w, 0.1), mix(near, max(near, crown.y), crown.x), part));
}
`
