// The ground under the water of any scene, as heights on a grid.
//
//   const ground = waterGround((x, z) => height(x, z), {solids: [rocks, bridge]})
//   const bed = await ground.read({origin: [x, z], cell: .25, width, height})
//
// ground, whichever a game has:
//   (x, z) => metres                 read every `detail` metres, smooth between
//   {origin, cell, width, height, heights}    a grid of heights (a heightmap)
//   {read({origin, cell, width, height}) => heights or a promise}
//                                    its own way: a worker, a streamed world
//   meshes (an Object3D, or a list)  whatever faces up lowest is the floor
//
// solids: what stands in the water, as Object3Ds (instanced ones too), plain
// {positions, index, matrices} or the engine's scattered models {lods,
// instances}, six numbers each. Every object is looked at by itself,
// column by column: where its underside comes within a hand's breadth or two
// of the ground it stands there and the water goes around it; where it
// hangs higher (a bridge, an overhang, a branch) the water runs through
// below. Leaves are not solids: give what is hard.
//
// sea: the level of a sea, if there is one (the plan says so). A sea does not
// end where the ground of a game does: from the edge on its floor falls away,
// and where a game has no ground at all the water is deep. Land at the edge
// goes on as land. An open sea with no ground supplied starts DEEP metres
// above a uniform bed, the same depth as the far end of a coastal shelf.
//
// Heights in metres. No Three, no GPU, no clock: the same numbers come out
// on every machine for the same numbers in.

const GAP=.3
const breathe=globalThis.setImmediate?()=>new Promise(r=>setImmediate(r)):
  globalThis.MessageChannel?()=>new Promise(r=>{const c=new MessageChannel();c.port1.onmessage=()=>{c.port1.close();r()};c.port2.postMessage(0)}):()=>Promise.resolve()

// Millimetres; ground nobody asked for, because no water comes near it.
export const UNKNOWN=1e9

// Work in pieces: `await turn()` gives the page its time back after some
// milliseconds of it; with `hurry` it goes on without.
export function pieces(ms=4){
  let since=performance.now()
  return {hurry:false,async turn(){
    if(this.hurry||performance.now()-since<ms)return
    await breathe();since=performance.now()
  }}
}

// Cubic through four values a step apart (Catmull-Rom), but never beyond the
// two it runs between: at the edge of a cliff it would raise a rim there
// that dams a river.
const cubic=(a,b,c,d,t)=>{
  const y=b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
  return b<c?y<b?b:y>c?c:y:y<c?c:y>b?b:y
}

// Heights of a function on its own lattice, kept in blocks, so that a trace
// of the river, its bed and the sea around it all share them. The lattice
// has its places where a grid of `detail` metres has the middles of its cells.
const SIDE=32,KEPT=2048
function sampled(f,detail){
  const blocks=new Map()
  function block(i,j){
    const key=i+','+j
    let b=blocks.get(key)
    if(b)return b
    b=new Float32Array(SIDE*SIDE)
    for(let v=0,k=0;v<SIDE;v++)for(let u=0;u<SIDE;u++,k++)b[k]=f((i*SIDE+u+.5)*detail,(j*SIDE+v+.5)*detail)
    if(blocks.size>=KEPT)blocks.delete(blocks.keys().next().value)
    blocks.set(key,b)
    return b
  }
  return {
    height:f,
    async read({origin:[x0,z0],cell,width:w,height:h},work){
      const out=new Float32Array(w*h)
      // Coarser than the lattice: just there.
      if(cell>=detail*1.5){
        for(let j=0,c=0;j<h;j++){for(let i=0;i<w;i++,c++)out[c]=f(x0+(i+.5)*cell,z0+(j+.5)*cell);await work.turn()}
        return out
      }
      const u0=Math.floor((x0+.5*cell)/detail-.5)-1,v0=Math.floor((z0+.5*cell)/detail-.5)-1
      const nu=Math.floor((x0+(w-.5)*cell)/detail-.5)+3-u0,nv=Math.floor((z0+(h-.5)*cell)/detail-.5)+3-v0
      const at=new Float32Array(nu*nv)
      for(let j=Math.floor(v0/SIDE);j<=Math.floor((v0+nv-1)/SIDE);j++)for(let i=Math.floor(u0/SIDE);i<=Math.floor((u0+nu-1)/SIDE);i++){
        const b=block(i,j)
        for(let v=Math.max(v0,j*SIDE);v<Math.min(v0+nv,(j+1)*SIDE);v++)for(let u=Math.max(u0,i*SIDE);u<Math.min(u0+nu,(i+1)*SIDE);u++)
          at[(v-v0)*nu+u-u0]=b[(v-j*SIDE)*SIDE+u-i*SIDE]
        await work.turn()
      }
      // Along x first, then along z.
      const rows=new Float32Array(w*nv)
      for(let i=0;i<w;i++){
        const p=(x0+(i+.5)*cell)/detail-.5-u0,a=Math.floor(p),t=p-a
        for(let v=0;v<nv;v++){const o=v*nu+a;rows[v*w+i]=cubic(at[o-1],at[o],at[o+1],at[o+2],t)}
      }
      await work.turn()
      for(let j=0;j<h;j++){
        const p=(z0+(j+.5)*cell)/detail-.5-v0,a=Math.floor(p),t=p-a
        for(let i=0;i<w;i++){const o=a*w+i;out[j*w+i]=cubic(rows[o-w],rows[o],rows[o+w],rows[o+2*w],t)}
      }
      return out
    },
    forget(box){
      if(!box){blocks.clear();return}
      const s=SIDE*detail,m=2*detail
      for(const key of [...blocks.keys()]){const [i,j]=key.split(',').map(Number);if((i+1)*s+m>box[0]&&i*s-m<box[2]&&(j+1)*s+m>box[1]&&j*s-m<box[3])blocks.delete(key)}
    }
  }
}

function heightmap({origin:[ax,az],cell:step,width:n,height:m,heights,data=heights,scale=1,corner=false}){
  if(!(data?.length>=n*m))throw RangeError('Ground: a grid of heights has width x height of them')
  // `corner`: the first height lies at the origin, else in the middle of the first cell.
  const s=corner?0:.5
  const height=(px,pz)=>{
    const x=Math.min(n-1,Math.max(0,(px-ax)/step-s)),z=Math.min(m-1,Math.max(0,(pz-az)/step-s))
    const a=Math.min(n-2,Math.floor(x)),b=Math.min(m-2,Math.floor(z)),f=x-a,g=z-b,o=b*n+a
    return scale*((data[o]*(1-f)+data[o+1]*f)*(1-g)+(data[o+n]*(1-f)+data[o+n+1]*f)*g)
  }
  return {height,
    read({origin:[x0,z0],cell,width:w,height:h}){
      const out=new Float32Array(w*h)
      for(let j=0,c=0;j<h;j++)for(let i=0;i<w;i++,c++)out[c]=height(x0+(i+.5)*cell,z0+(j+.5)*cell)
      return out
    }
  }
}

// ---------------------------------------------------------------- meshes
// Object3Ds and plain meshes as one list of [positions, index, matrix].
function flatten(list){
  const out=[]
  const one=(positions,stride,index,m)=>out.push({positions,stride,index,m})
  const visit=o=>{
    if(!o)return
    if(Array.isArray(o)){o.forEach(visit);return}
    if(o.isObject3D){
      o.updateWorldMatrix?.(true,true)
      o.traverse(q=>{
        const g=q.geometry,p=g?.attributes?.position
        if(!q.isMesh||!p||q.userData?.water===false)return
        const array=p.isInterleavedBufferAttribute?p.data.array:p.array,stride=p.isInterleavedBufferAttribute?p.data.stride:p.itemSize,shift=p.isInterleavedBufferAttribute?p.offset:0
        const at=shift?array.subarray(shift):array,index=g.index?.array??null
        if(!q.isInstancedMesh){one(at,stride,index,q.matrixWorld.elements);return}
        for(let k=0;k<q.count;k++)one(at,stride,index,multiply(q.matrixWorld.elements,q.instanceMatrix.array.subarray(k*16,k*16+16)))
      })
      return
    }
    if(o.lods&&o.instances){
      // The second level of detail has the shape and a tenth of the corners.
      const variants=o.lods[Math.min(1,o.lods.length-1)],a=o.instances
      for(let k=0;k+5<a.length;k+=6){
        const [x,y,z,yaw,s,v]=a.subarray(k,k+6),c=Math.cos(yaw)*s,n=Math.sin(yaw)*s,m=[c,0,-n,0,0,s,0,0,n,0,c,0,x,y,z,1]
        for(const {geometry:g} of variants[v]){const p=g.attributes.position;one(p.array,p.itemSize,g.index?.array??null,m)}
      }
      return
    }
    if(!o.positions)throw TypeError('Solids are Object3Ds, {positions, index, matrices} or {lods, instances}')
    const matrices=o.matrices??(o.matrix?[o.matrix]:[null]),many=ArrayBuffer.isView(matrices)
    for(let k=0;k<(many?matrices.length/16:matrices.length);k++)one(o.positions,3,o.index??o.indices??null,many?matrices.subarray(k*16,k*16+16):matrices[k])
  }
  visit(list)
  return out
}
function multiply(a,b){
  const o=new Float64Array(16)
  for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3]
  return o
}

// The world corners of an object's box, from the corners of its mesh.
const boxes=new WeakMap()
function boxOf({positions:p,stride,m}){
  let b=boxes.get(p)
  if(!b){
    b=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]
    for(let i=0;i+2<p.length;i+=stride)for(let a=0;a<3;a++){const v=p[i+a];if(v<b[a])b[a]=v;if(v>b[a+3])b[a+3]=v}
    boxes.set(p,b)
  }
  if(!m)return b
  const o=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]
  for(let c=0;c<8;c++){
    const x=b[c&1?3:0],y=b[c&2?4:1],z=b[c&4?5:2]
    for(let a=0;a<3;a++){const v=m[a]*x+m[4+a]*y+m[8+a]*z+m[12+a];if(v<o[a])o[a]=v;if(v>o[a+3])o[a+3]=v}
  }
  return o
}

// Lowest and highest point of one object in every column of a grid, by the
// middles of its cells. A wall too thin to hold a middle counts where it
// crosses a cell, or water would pass between.
const none=[new Float32Array(0),new Float32Array(0),new Float32Array(0),new Float32Array(0)]
let scratch=none,moved=new Float64Array(0)
export function columns(object,box,{origin:[x0,z0],cell,width:w,height:h}){
  const i0=Math.max(0,Math.floor((box[0]-x0)/cell)),i1=Math.min(w-1,Math.floor((box[3]-x0)/cell))
  const j0=Math.max(0,Math.floor((box[2]-z0)/cell)),j1=Math.min(h-1,Math.floor((box[5]-z0)/cell))
  if(i1<i0||j1<j0)return null
  const n=i1-i0+1,m=j1-j0+1
  if(scratch[0].length<n*m)scratch=none.map(()=>new Float32Array(Math.ceil(n*m*1.5)))
  const [lo,hi,thinLo,thinHi]=scratch
  lo.fill(Infinity,0,n*m);hi.fill(-Infinity,0,n*m);thinLo.fill(Infinity,0,n*m);thinHi.fill(-Infinity,0,n*m)
  const {positions:p,stride,index,m:M}=object,count=Math.floor(p.length/stride)
  if(moved.length<count*3)moved=new Float64Array(Math.ceil(count*3.6))
  const q=moved,gx=x0+(i0+.5)*cell,gz=z0+(j0+.5)*cell
  // In cells from the middle of the first one.
  for(let k=0;k<count;k++){
    const x=p[k*stride],y=p[k*stride+1],z=p[k*stride+2]
    q[k*3]=((M?M[0]*x+M[4]*y+M[8]*z+M[12]:x)-gx)/cell
    q[k*3+1]=M?M[1]*x+M[5]*y+M[9]*z+M[13]:y
    q[k*3+2]=((M?M[2]*x+M[6]*y+M[10]*z+M[14]:z)-gz)/cell
  }
  let thin=false
  for(let t=0,end=index?index.length:count;t+2<end;t+=3){
    const a=(index?index[t]:t)*3,b=(index?index[t+1]:t+1)*3,c=(index?index[t+2]:t+2)*3
    const ax=q[a],ay=q[a+1],az=q[a+2],bx=q[b],by=q[b+1],bz=q[b+2],cx=q[c],cy=q[c+1],cz=q[c+2]
    const xa=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),xb=Math.min(n-1,Math.floor(Math.max(ax,bx,cx)))
    const za=Math.max(0,Math.ceil(Math.min(az,bz,cz))),zb=Math.min(m-1,Math.floor(Math.max(az,bz,cz)))
    const ux=bx-ax,uz=bz-az,vx=cx-ax,vz=cz-az,det=ux*vz-uz*vx
    if(xa<=xb&&za<=zb&&Math.abs(det)>1e-12)for(let j=za;j<=zb;j++)for(let i=xa;i<=xb;i++){
      const dx=i-ax,dz=j-az,u=(dx*vz-dz*vx)/det,v=(ux*dz-uz*dx)/det
      if(u<-1e-9||v<-1e-9||u+v>1+1e-9)continue
      const y=ay+u*(by-ay)+v*(cy-ay),o=j*n+i
      if(y<lo[o])lo[o]=y;if(y>hi[o])hi[o]=y
    }
    // Upright: seen from above hardly wider than a line.
    const high=Math.max(ay,by,cy)-Math.min(ay,by,cy),long=Math.max(Math.hypot(ux,uz),Math.hypot(vx,vz),Math.hypot(cx-bx,cz-bz))
    if(high>.15*cell&&Math.abs(det)*cell<.18*long*high){
      thin=true
      for(const [px,py,pz,rx,ry,rz] of [[ax,ay,az,bx,by,bz],[bx,by,bz,cx,cy,cz],[cx,cy,cz,ax,ay,az]]){
        const s=Math.ceil(Math.hypot(rx-px,rz-pz)*2)+1
        for(let k=0;k<=s;k++){
          const f=k/s,i=Math.round(px+(rx-px)*f),j=Math.round(pz+(rz-pz)*f)
          if(i<0||j<0||i>=n||j>=m)continue
          const y=py+(ry-py)*f,o=j*n+i
          if(y<thinLo[o])thinLo[o]=y;if(y>thinHi[o])thinHi[o]=y
        }
      }
    }
  }
  if(thin)for(let j=0,o=0;j<m;j++)for(let i=0;i<n;i++,o++){
    if(hi[o]>-Infinity||thinHi[o]===-Infinity)continue
    let around=0
    for(let b=Math.max(0,j-1);b<=Math.min(m-1,j+1);b++)for(let a=Math.max(0,i-1);a<=Math.min(n-1,i+1);a++)if(hi[b*n+a]>-Infinity&&!(thinLo[b*n+a]===-1e9))around++
    // (The outline of something thick has a whole side of it next to it.)
    if(around<3){lo[o]=thinLo[o];thinLo[o]=-1e9;hi[o]=thinHi[o]}
  }
  return {i0,j0,n,m,lo,hi}
}

// Several objects over a grid of heights, the lowest first, so that a stone
// on a stone stands on it.
const BUCKET=32
function standing(list){
  const all=flatten(list).map(o=>({...o,box:boxOf(o)})).filter(o=>o.box[3]>o.box[0]||o.box[5]>o.box[2]),buckets=new Map()
  all.sort((a,b)=>a.box[1]-b.box[1]).forEach((o,k)=>{
    o.k=k
    const [x0,,z0,x1,,z1]=o.box
    for(let j=Math.floor(z0/BUCKET);j<=Math.floor(z1/BUCKET);j++)for(let i=Math.floor(x0/BUCKET);i<=Math.floor(x1/BUCKET);i++){
      const key=i+','+j;(buckets.get(key)??buckets.set(key,[]).get(key)).push(o)
    }
  })
  return {count:all.length,
    // [x0, z0, x1, z1] around all of them.
    get box(){return all.length?all.reduce((b,o)=>[Math.min(b[0],o.box[0]),Math.min(b[1],o.box[2]),Math.max(b[2],o.box[3]),Math.max(b[3],o.box[5])],[Infinity,Infinity,-Infinity,-Infinity]):null},
    near({origin:[x0,z0],cell,width,height}){
      const x1=x0+width*cell,z1=z0+height*cell,found=new Set()
      for(let j=Math.floor(z0/BUCKET);j<=Math.floor(z1/BUCKET);j++)for(let i=Math.floor(x0/BUCKET);i<=Math.floor(x1/BUCKET);i++)for(const o of buckets.get(i+','+j)??[])
        if(o.box[3]>x0&&o.box[0]<x1&&o.box[5]>z0&&o.box[2]<z1)found.add(o)
      return [...found].sort((a,b)=>a.k-b.k)
    }}
}

// Under a sea: metres it gets deeper a metre beyond the edge of the ground, how
// deep it gets there, and how deep it is where there is no ground.
const AWAY=.04,DEEP=100,HOLE=30
// ground: see above. solids: what stands in the water. detail: metres
// between the places where a function is asked. gap: how high over the
// ground the underside of a solid may hang and still stop the water.
// within: [x0, z0, x1, z1] where a function knows the ground; beyond, it goes
// on as it is at that edge. (A place without ground, NaN, is a wall.)
// sea: the level of a sea. It does not end where the ground of a game does:
// what lies under it at the edge of the ground falls away from there, to open
// water within some hundreds of metres, and where there is no ground at all
// it is deep.
export function waterGround(ground,{solids=[],detail=.25,gap=GAP,within=null,sea=null}={}){
  if(ground?.isWaterGround)return ground
  let floor=null,meshes=null,edge=within
  const open=ground==null&&Number.isFinite(sea)
  if(open)floor={height:()=>sea-DEEP}
  else if(typeof ground==='function'){
    const f=within?(x,z)=>ground(Math.min(within[2],Math.max(within[0],x)),Math.min(within[3],Math.max(within[1],z))):ground
    floor=sampled((x,z)=>{const y=f(x,z);return y===y?y:1e4},detail)
  }
  else if(typeof ground?.read==='function')floor=ground
  else if(ground?.heights||ground?.data){
    const {origin:[x,z],cell,width,height}=ground
    floor=heightmap(ground);edge??=[x,z,x+cell*width,z+cell*height]
  }
  else if(ground?.isObject3D||Array.isArray(ground)||ground?.positions){meshes=standing(ground);edge??=meshes.box}
  else throw TypeError('Water needs a ground: a function of x and z, a grid of heights, meshes, or {read}')
  let objects=standing(solids)
  // The height y of a place as a sea finds it.
  const under=(x,z,y)=>{
    const none=!(y<1e4)
    if(!none&&y>=sea)return y
    const a=edge?Math.max(edge[0]-x,0,x-edge[2]):0,b=edge?Math.max(edge[1]-z,0,z-edge[3]):0,least=sea-DEEP
    if(none)y=sea-HOLE
    return y<=least?y:Math.max(y-AWAY*Math.sqrt(a*a+b*b),least)
  }
  return {isWaterGround:true,detail,
    // The height at one place without what stands on it, where that can be
    // said at once; else null.
    height(x,z){const y=floor?.height?.(x,z)??null;return y===null||sea===null?y:under(x,z,y)},
    // larger: leaves out solids that are narrower than this many metres.
    async read(area,work=pieces(),{larger=0}={}){
      const {width:w,height:h,cell}=area
      let bed
      if(open)bed=new Float32Array(w*h).fill(sea-DEEP)
      else if(floor)bed=Float32Array.from(await floor.read(area,work))
      else{
        // The floor: the lowest thing in every column that is open upwards,
        // and what stands on it.
        bed=new Float32Array(w*h).fill(NaN)
        const near=meshes.near(area)
        for(const o of near){const s=columns(o,o.box,area);if(s)each(s,w,(c,lo,hi)=>{if(!(bed[c]<=lo))bed[c]=lo});await work.turn()}
        for(const o of near){const s=columns(o,o.box,area);if(s)each(s,w,(c,lo,hi)=>{if(lo<=bed[c]+gap&&hi>bed[c])bed[c]=hi});await work.turn()}
        // No ground at all: a wall, not a hole.
        for(let c=0;c<bed.length;c++)if(!(bed[c]===bed[c]))bed[c]=1e4
      }
      if(bed.length!==w*h)throw RangeError('Ground: '+bed.length+' heights instead of '+w*h)
      if(sea!==null&&!open)for(let j=0,c=0;j<h;j++)for(let i=0;i<w;i++,c++)bed[c]=under(area.origin[0]+(i+.5)*cell,area.origin[1]+(j+.5)*cell,bed[c])
      // (A stone smaller than two cells is a rough bed, no obstacle.)
      for(const o of objects.near(area)){
        if(Math.max(o.box[3]-o.box[0],o.box[5]-o.box[2])<Math.max(cell*1.6,larger))continue
        const s=columns(o,o.box,area)
        if(s)each(s,w,(c,lo,hi)=>{if(lo<=bed[c]+gap&&hi>bed[c])bed[c]=hi})
        await work.turn()
      }
      return bed
    },
    get solids(){return objects.count},
    // The ground or what stands in it changed: all of it, or in a box
    // [x0, z0, x1, z1]; with a new list of solids when those changed.
    changed({box=null,solids:next=null}={}){
      floor?.forget?.(box)
      if(next)objects=standing(next)
    }}
}
function each({i0,j0,n,m,lo,hi},w,f){
  for(let j=0,o=0;j<m;j++)for(let i=0;i<n;i++,o++)if(hi[o]>-Infinity)f((j+j0)*w+i+i0,lo[o],hi[o])
}
