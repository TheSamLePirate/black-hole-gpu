// Where the liquid is: one store that everything writes into and everything
// reads from. A river laid out by hand, a cooked river, the simulation, a
// spell that floods a cellar are all just writers of regions; the surface
// shader, gameplay, sound and particles read the same numbers.
//
// A region is a fixed grid over a piece of the world. A cell holds the bed
// height, the depth of liquid on it, the flow, which liquid it is and how
// much foam lies on it, all in whole numbers (millimetres, millimetres a
// second), so two machines that made the same writes hold the same bytes.
//
// Two ways out:
//   query(x,z)      for the game: liquid, depth, surface height, flow here
//   compose(eye)    for the GPU: a few square grids centred on the eye, each
//                   twice as coarse and twice as wide as the one before
//
// No GPU and no Three in here: it runs in Node and on a server.

const MM=1000
// Writes a region remembers the rectangles of.
const CHANGES=32
const whole=(v,label)=>{
  if(!Number.isInteger(v)||v<1)throw RangeError('Expected a whole number from 1 for '+label)
  return v
}

// A grid of `width` x `height` cells of `cell` metres, its corner at
// origin [x,z]. Cell (i,j) covers x from origin.x+i*cell, z from
// origin.z+j*cell; values are taken at cell centres.
export function liquidRegion({origin=[0,0],cell=.5,width,height,bed=0}){
  whole(width,'width');whole(height,'height')
  if(!(cell>0))throw RangeError('Expected a cell size above 0')
  const n=width*height,changes=[]
  const region={
    origin:[origin[0],origin[1]],cell,width,height,
    bed:new Int32Array(n).fill(Math.round(bed*MM)),   // mm above the world's zero
    depth:new Int32Array(n),                          // mm of liquid on the bed
    flowX:new Int32Array(n),flowZ:new Int32Array(n),  // mm a second
    kind:new Uint8Array(n),                           // 0 none, else liquid index + 1
    foam:new Uint8Array(n),                           // 0..255
    version:0,
    index:(i,j)=>j*width+i,
    // Cell under a world point, or -1.
    at(x,z){
      const i=Math.floor((x-region.origin[0])/cell),j=Math.floor((z-region.origin[1])/cell)
      return i<0||j<0||i>=width||j>=height?-1:j*width+i
    },
    // Tell readers the cells changed: all of them, or only those of the
    // rectangle [i0,j0,i1,j1) (i1, j1 not included), so a reader redoes
    // only what lies over it.
    touch(box=null){
      region.version++
      if(box){
        const i0=Math.max(0,box[0]),j0=Math.max(0,box[1]),i1=Math.min(width,box[2]),j1=Math.min(height,box[3])
        box=i1>i0&&j1>j0?[i0,j0,i1,j1]:[0,0,0,0]
      }
      changes.push({version:region.version,box})
      if(changes.length>CHANGES)changes.shift()
    },
    // What changed after a version a reader saw: null (nothing), a
    // rectangle [i0,j0,i1,j1), or true (all of it, or more writes ago than
    // are remembered).
    since(seen){
      if(seen===region.version)return null
      if(seen===undefined||seen>region.version||region.version-seen>changes.length)return true
      let out=null
      for(let k=changes.length-(region.version-seen);k<changes.length;k++){
        const b=changes[k].box
        if(!b)return true
        if(b[2]<=b[0])continue
        out=out?[Math.min(out[0],b[0]),Math.min(out[1],b[1]),Math.max(out[2],b[2]),Math.max(out[3],b[3])]:b.slice()
      }
      return out??[0,0,0,0]
    }
  }
  return region
}

// Lay a channel of liquid along a path into a region: the hand-made river.
//   path     [[x,z],...] its middle line
//   width    metres bank to bank, or one for each point of the path
//   surface  height of the liquid's surface, [start,end] for a fall along
//            the path, or one for each point of the path
//   depth    metres in the middle; the bed is a parabola up to the banks
//   speed    metres a second in the middle, along the path
//   kind     index of the liquid in the table
//   bed      (x,z) => height of the real ground. Given, the channel is not
//            dug: liquid stands wherever that ground is under the surface,
//            out to `reach` metres past the width (banks that lie wider
//            than the survey), and `depth` only scales the flow.
// Cells whose centre is within half the width of the path are written; the
// bed is lowered where the channel needs it, never raised.
//   dig      with a bed: the width is still dug to `depth` where that
//            ground stands above it.
export function channel(region,{path,width,surface=0,depth=.5,speed=0,kind=0,bed=null,reach=0,dig=false}){
  if(!Array.isArray(path)||path.length<2)throw RangeError('Expected a path of two points or more')
  const each=(v,label)=>{
    if(Array.isArray(v)&&v.length!==path.length)throw RangeError('Expected one '+label+' for each point of the path')
    return Array.isArray(v)?v:null
  }
  const lengths=[0]
  for(let k=1;k<path.length;k++)lengths.push(lengths[k-1]+Math.hypot(path[k][0]-path[k-1][0],path[k][1]-path[k-1][1]))
  const total=lengths.at(-1)
  if(!(total>0))throw RangeError('Expected a path with some length')
  const ends=Array.isArray(surface)&&surface.length===2&&path.length!==2?surface:null
  const levels=ends?null:each(surface,'surface'),widths=each(width,'width')
  if(!(depth>0)||!(widths?widths.every(w=>w>0):width>0))throw RangeError('Expected a width and a depth above 0')
  if(!(reach>=0))throw RangeError('Expected a reach from 0')
  const [top,bottom]=ends??[surface,surface]
  const widest=(widths?Math.max(...widths):width)/2+reach
  let written=0
  for(let j=0;j<region.height;j++)for(let i=0;i<region.width;i++){
    const x=region.origin[0]+(i+.5)*region.cell,z=region.origin[1]+(j+.5)*region.cell
    let best=Infinity,along=0,dx=0,dz=0,seg=0,part=0
    for(let k=1;k<path.length;k++){
      const ax=path[k-1][0],az=path[k-1][1],sx=path[k][0]-ax,sz=path[k][1]-az,len=lengths[k]-lengths[k-1]
      if(!(len>0))continue
      const t=Math.min(1,Math.max(0,((x-ax)*sx+(z-az)*sz)/(len*len)))
      const d=Math.hypot(x-ax-sx*t,z-az-sz*t)
      if(d<best){best=d;along=(lengths[k-1]+t*len)/total;dx=sx/len;dz=sz/len;seg=k;part=t}
    }
    if(best>=widest)continue
    const half=(widths?widths[seg-1]+(widths[seg]-widths[seg-1])*part:width)/2
    if(best>=half+reach)continue
    const across=Math.min(1,best/half),shape=1-across*across
    const height=levels?levels[seg-1]+(levels[seg]-levels[seg-1])*part:top+(bottom-top)*along
    const level=Math.round(height*MM),c=j*region.width+i
    let share=shape
    if(bed){
      let floor=Math.round(bed(x,z)*MM)
      // A surveyed channel is at least its section, even where the ground
      // given does not show it (a stone race the height map knows nothing of).
      if(dig&&best<half)floor=Math.min(floor,level-Math.round(depth*shape*MM))
      if(!(floor<level))continue
      region.bed[c]=floor
      // Slower where it is shallow and towards the banks.
      share=Math.max(shape,.15)*Math.min(1,(level-floor)/(depth*MM))
    }else region.bed[c]=Math.min(region.bed[c],level-Math.round(depth*shape*MM))
    region.depth[c]=Math.max(0,level-region.bed[c])
    region.flowX[c]=Math.round(dx*speed*share*MM);region.flowZ[c]=Math.round(dz*speed*share*MM)
    region.kind[c]=kind+1
    written++
  }
  region.touch()
  return written
}

// Floats a cell of a composed grid: surface height (where it is dry, that of
// liquid within two cells, else the bed), depth, flow x,
// flow z;
// and bytes: kind (liquid index + 1; where it is dry, that of liquid within
// two cells, else 0: the depth says whether a cell is wet), foam.
export const STACK_FLOATS=4,STACK_BYTES=2

// Heights go to the GPU as half floats measured from a datum near the eye
// (a half float has 11 bits: millimetres only within a few metres of 0).
export const stackDatum=eye=>Math.round((eye.length>2?eye[1]:0)/8)*8
// Float to half float, cut (not rounded), as Three's DataUtils.toHalfFloat.
const f32=new Float32Array(1),u32=new Uint32Array(f32.buffer),halfBase=new Uint32Array(512),halfShift=new Uint32Array(512)
for(let i=0;i<256;i++){
  const e=i-127
  if(e<-27){halfBase[i]=0;halfBase[i|256]=0x8000;halfShift[i]=halfShift[i|256]=24}
  else if(e<-14){halfBase[i]=0x0400>>(-e-14);halfBase[i|256]=(0x0400>>(-e-14))|0x8000;halfShift[i]=halfShift[i|256]=-e-1}
  else if(e<=15){halfBase[i]=(e+15)<<10;halfBase[i|256]=((e+15)<<10)|0x8000;halfShift[i]=halfShift[i|256]=13}
  else if(e<128){halfBase[i]=0x7c00;halfBase[i|256]=0xfc00;halfShift[i]=halfShift[i|256]=24}
  else{halfBase[i]=0x7c00;halfBase[i|256]=0xfc00;halfShift[i]=halfShift[i|256]=13}
}
export function toHalf(v){
  f32[0]=v>65504?65504:v<-65504?-65504:v
  const f=u32[0],e=(f>>23)&0x1ff
  return halfBase[e]+((f&0x007fffff)>>halfShift[e])
}
// A grid of compose as the texture holds it: four half floats a cell
// (surface less `datum`, depth, flow x, flow z).
export function levelHalf(level,datum,out=new Uint16Array(level.data.length)){
  const data=level.data
  for(let o=0;o<data.length;o+=4){
    out[o]=toHalf(data[o]-datum);out[o+1]=toHalf(data[o+1]);out[o+2]=toHalf(data[o+2]);out[o+3]=toHalf(data[o+3])
  }
  return out
}

export function liquidStack({table=null,cascades=3,size=128,cell=.125}={}){
  whole(cascades,'cascades');whole(size,'size')
  if(size%2)throw RangeError('Expected an even size')
  if(!(cell>0))throw RangeError('Expected a cell size above 0')
  const regions=[]
  let version=0
  const levels=Array.from({length:cascades},(_,l)=>({
    cell:cell*2**l,size,origin:[NaN,NaN],
    data:new Float32Array(size*size*STACK_FLOATS),meta:new Uint8Array(size*size*STACK_BYTES),bed:new Float32Array(size*size),
    seen:-1,versions:[],changed:false,whole:false,shift:null,dirty:[]
  }))

  // The wettest answer among the regions over a point: bilinear between
  // the four cell centres around it, counting only cells that hold liquid.
  function sample(x,z,out){
    out.kind=0;out.depth=0;out.surface=-Infinity;out.bed=-Infinity;out.flowX=0;out.flowZ=0;out.foam=0
    for(const r of regions){
      const u=(x-r.origin[0])/r.cell-.5,v=(z-r.origin[1])/r.cell-.5
      if(u<-.5||v<-.5||u>=r.width-.5||v>=r.height-.5)continue
      const i0=Math.floor(u),j0=Math.floor(v),fu=u-i0,fv=v-j0
      let weight=0,depth=0,surface=0,bed=0,fx=0,fz=0,foam=0,all=0,kind=0,most=0
      for(let k=0;k<4;k++){
        const i=Math.min(r.width-1,Math.max(0,i0+(k&1))),j=Math.min(r.height-1,Math.max(0,j0+(k>>1)))
        const w=((k&1)?fu:1-fu)*((k>>1)?fv:1-fv),c=j*r.width+i
        all+=w;bed+=w*r.bed[c]
        if(!r.kind[c]||r.depth[c]<=0)continue
        weight+=w;depth+=w*r.depth[c];surface+=w*(r.bed[c]+r.depth[c])
        fx+=w*r.flowX[c];fz+=w*r.flowZ[c];foam+=w*r.foam[c]
        if(w>most){most=w;kind=r.kind[c]}
      }
      out.bed=Math.max(out.bed,bed/all/MM)
      if(!(weight>0))continue
      // Towards dry cells the depth runs out; the surface height does not.
      const level=surface/weight/MM
      if(level<=out.surface)continue
      out.kind=kind;out.surface=level;out.depth=depth/all/MM
      out.flowX=fx/all/MM;out.flowZ=fz/all/MM;out.foam=foam/all/255
    }
    return out
  }
  const scratch={}

  const api={
    regions,levels,table,
    add(region){
      if(!regions.includes(region))regions.push(region)
      version++
      return region
    },
    remove(region){
      const at=regions.indexOf(region)
      if(at>=0){regions.splice(at,1);version++}
      return at>=0
    },
    // What is at a point of the map: null where it is dry, else
    // {kind, name, depth, surface, bed, flow:[x,z], foam}. kind is the
    // liquid's index in the table.
    query(x,z){
      const s=sample(x,z,scratch)
      if(!s.kind)return null
      return {kind:s.kind-1,name:table?.names[s.kind-1]??null,depth:s.depth,surface:s.surface,bed:s.bed,flow:[s.flowX,s.flowZ],foam:s.foam}
    },
    // How far under the surface a point is, in metres; 0 when it is not.
    submerged(x,y,z){
      const s=sample(x,z,scratch)
      return s.kind&&y<s.surface&&y>=s.bed-1e-6?s.surface-y:0
    },
    // The table row of the liquid a point is in, or null: what the game
    // asks to slow, burn or put out whoever stands there.
    in(x,y,z){
      if(!table)throw Error('The stack was made without a table')
      const s=sample(x,z,scratch)
      return s.kind&&y<s.surface&&y>=s.bed-1e-6?table.rows[s.kind-1]:null
    },
    // The grids for the GPU around an eye at [x,y,z] or [x,z]. A grid is
    // touched only when the eye crosses two of its cells or something was
    // written; `changed` says so, once. Cell (i,j) of a grid is centred on
    // origin + (i+.5, j+.5) * cell. When only the eye moved, the grid is
    // slid over (`shift` = [cells in x, cells in z] its contents moved by,
    // else null) and only the cells that came into it are worked out;
    // `dirty` lists the rectangles [i0,j0,i1,j1) whose cells are new.
    // Something written into a region with `touch([i0,j0,i1,j1])` redoes
    // only the cells of each grid that lie over that rectangle; `whole`
    // says a grid was redone entirely.
    compose(eye){
      const ex=eye[0],ez=eye.length>2?eye[2]:eye[1]
      for(const level of levels){
        const snap=level.cell*2,n=level.size
        const ox=(Math.round(ex/snap)-n/4)*snap,oz=(Math.round(ez/snap)-n/4)*snap
        const moved=ox!==level.origin[0]||oz!==level.origin[1]
        // What was written since this grid was made.
        let whole=level.seen!==version
        const boxes=[]
        if(!whole)for(let k=0;k<regions.length;k++){
          const b=regions[k].since(level.versions[k])
          if(b===true){whole=true;break}
          if(b&&b[2]>b[0])boxes.push([regions[k],b])
        }
        if(!whole&&!boxes.length)for(let k=0;k<regions.length;k++)level.versions[k]=regions[k].version
        level.changed=moved||whole||boxes.length>0
        level.shift=null;level.dirty=[];level.whole=false
        if(!level.changed)continue
        const {data,meta,bed}=level
        const di=Math.round((ox-level.origin[0])/level.cell),dj=Math.round((oz-level.origin[1])/level.cell)
        if(moved&&!(Math.abs(di)<n&&Math.abs(dj)<n))whole=true
        level.seen=version;level.origin[0]=ox;level.origin[1]=oz
        level.versions.length=regions.length
        for(let k=0;k<regions.length;k++)level.versions[k]=regions[k].version
        // The cells of a rectangle from the regions: as `sample`, a region
        // at a time and a row at a time.
        const fill=(i0,j0,i1,j1,quiet)=>{
          i0=Math.max(0,i0);j0=Math.max(0,j0);i1=Math.min(n,i1);j1=Math.min(n,j1)
          if(i1<=i0||j1<=j0)return
          if(!quiet)level.dirty.push([i0,j0,i1,j1])
          for(let j=j0;j<j1;j++)for(let i=i0,c=j*n+i0;i<i1;i++,c++){
            bed[c]=-Infinity;data[c*4+1]=0;data[c*4+2]=0;data[c*4+3]=0;meta[c*2]=0;meta[c*2+1]=0
          }
          const cell=level.cell
          for(const r of regions){
            const w=r.width,h=r.height,rx=r.origin[0],rz=r.origin[1],rc=r.cell
            const rbed=r.bed,rdepth=r.depth,rkind=r.kind,rfx=r.flowX,rfz=r.flowZ,rfoam=r.foam
            const a0=Math.max(i0,Math.floor((rx-ox)/cell-.5)-1),a1=Math.min(i1,Math.ceil((rx+w*rc-ox)/cell-.5)+1)
            const b0=Math.max(j0,Math.floor((rz-oz)/cell-.5)-1),b1=Math.min(j1,Math.ceil((rz+h*rc-oz)/cell-.5)+1)
            for(let j=b0;j<b1;j++){
              const v=(oz+(j+.5)*cell-rz)/rc-.5
              if(v<-.5||v>=h-.5)continue
              const jf=Math.floor(v),fv=v-jf,ja=Math.max(0,jf)*w,jb=Math.min(h-1,jf+1)*w
              for(let i=a0,c=j*n+a0;i<a1;i++,c++){
                const u=(ox+(i+.5)*cell-rx)/rc-.5
                if(u<-.5||u>=w-.5)continue
                const if0=Math.floor(u),fu=u-if0,ia=Math.max(0,if0),ib=Math.min(w-1,if0+1)
                const c0=ja+ia,c1=ja+ib,c2=jb+ia,c3=jb+ib
                const w0=(1-fu)*(1-fv),w1=fu*(1-fv),w2=(1-fu)*fv,w3=fu*fv
                const all=w0+w1+w2+w3
                const ground=(w0*rbed[c0]+w1*rbed[c1]+w2*rbed[c2]+w3*rbed[c3])/all/MM
                if(ground>bed[c])bed[c]=ground
                const d0=rkind[c0]?rdepth[c0]:0,d1=rkind[c1]?rdepth[c1]:0,d2=rkind[c2]?rdepth[c2]:0,d3=rkind[c3]?rdepth[c3]:0
                if(d0<=0&&d1<=0&&d2<=0&&d3<=0)continue
                let weight=0,depth=0,surface=0,fx=0,fz=0,foam=0,kind=0,most=0
                if(d0>0){weight+=w0;depth+=w0*d0;surface+=w0*(rbed[c0]+d0);fx+=w0*rfx[c0];fz+=w0*rfz[c0];foam+=w0*rfoam[c0];if(w0>most){most=w0;kind=rkind[c0]}}
                if(d1>0){weight+=w1;depth+=w1*d1;surface+=w1*(rbed[c1]+d1);fx+=w1*rfx[c1];fz+=w1*rfz[c1];foam+=w1*rfoam[c1];if(w1>most){most=w1;kind=rkind[c1]}}
                if(d2>0){weight+=w2;depth+=w2*d2;surface+=w2*(rbed[c2]+d2);fx+=w2*rfx[c2];fz+=w2*rfz[c2];foam+=w2*rfoam[c2];if(w2>most){most=w2;kind=rkind[c2]}}
                if(d3>0){weight+=w3;depth+=w3*d3;surface+=w3*(rbed[c3]+d3);fx+=w3*rfx[c3];fz+=w3*rfz[c3];foam+=w3*rfoam[c3];if(w3>most){most=w3;kind=rkind[c3]}}
                if(!(weight>0))continue
                const top=surface/weight/MM
                if(meta[c*2]&&top<=data[c*4])continue
                data[c*4]=top;data[c*4+1]=depth/all/MM;data[c*4+2]=fx/all/MM;data[c*4+3]=fz/all/MM
                meta[c*2]=kind;meta[c*2+1]=Math.round(foam/all)
              }
            }
          }
          for(let j=j0;j<j1;j++)for(let i=i0,c=j*n+i0;i<i1;i++,c++){
            if(bed[c]===-Infinity)bed[c]=0
            if(!meta[c*2])data[c*4]=bed[c]
          }
        }
        // A dry cell beside liquid takes that liquid's surface height, so a
        // sheet lifted to these heights runs level past the shore and into
        // the bank instead of folding down across the last wet cell...
        const carry=(i0,j0,i1,j1,rows)=>{
          i0=Math.max(0,i0);j0=Math.max(0,j0);i1=Math.min(n,i1);j1=Math.min(n,j1)
          if(i1<=i0||j1<=j0)return
          if(!rows)level.dirty.push([i0,j0,i1,j1])
          for(let j=j0;j<j1;j++){
            if(rows&&!(rows[j]|rows[j+1]|rows[j+2]|rows[j+3]|rows[j+4]))continue
            for(let i=i0,c=j*n+i0;i<i1;i++,c++){
              if(data[c*4+1]>0)continue
              let best=-Infinity,kind=0
              for(let b=Math.max(0,j-2),bn=Math.min(n-1,j+2);b<=bn;b++)for(let a=Math.max(0,i-2),an=Math.min(n-1,i+2),k=b*n+a;a<=an;a++,k++){
                if(data[k*4+1]>0&&data[k*4]>best){best=data[k*4];kind=meta[k*2]}
              }
              // ... and its kind, so a pixel between a wet and a dry cell, where
              // the depth is still running out, knows which liquid it is.
              // With none near it is its own bed again (the liquid it took
              // its height from may have slid out of the grid).
              data[c*4]=best>-Infinity?best:bed[c];meta[c*2]=kind
            }
          }
        }
        if(whole){
          level.whole=true
          fill(0,0,n,n,true)
          // Rows with liquid in them, two rows of padding either side.
          const rows=new Uint8Array(n+4)
          for(let j=0,c=0;j<n;j++)for(let i=0;i<n;i++,c++)if(data[c*4+1]>0){rows[j+2]=1;c+=n-i;break}
          carry(0,0,n,n,rows)
          level.dirty.push([0,0,n,n])
          continue
        }
        if(moved){
          // New cell (i,j) is old cell (i+di,j+dj).
          level.shift=[di,dj]
          const i0=Math.max(0,-di),i1=Math.min(n,n-di),j0=Math.max(0,-dj),j1=Math.min(n,n-dj)
          for(let r=0;r<j1-j0;r++){
            const j=dj>=0?j0+r:j1-1-r,to=j*n+i0,from=(j+dj)*n+i0+di
            data.copyWithin(to*4,from*4,(from+i1-i0)*4);meta.copyWithin(to*2,from*2,(from+i1-i0)*2);bed.copyWithin(to,from,from+i1-i0)
          }
          fill(0,0,n,j0);fill(0,j1,n,n);fill(0,j0,i0,j1);fill(i1,j0,n,j1)
          // Dry cells within two cells of what came in may now lie beside liquid.
          // So may dry cells at the edge the grid slid away from have lost theirs.
          if(dj>0){carry(0,j1-2,n,n);carry(0,0,n,2)}else if(dj<0){carry(0,0,n,j0+2);carry(0,n-2,n,n)}
          if(di>0){carry(i1-2,0,n,n);carry(0,0,2,n)}else if(di<0){carry(0,0,i0+2,n);carry(n-2,0,n,n)}
        }
        // What was written: a cell of a region reaches the grid's cells
        // within one of its own cells (the blend between cell centres).
        for(const [r,b] of boxes){
          const i0=Math.floor((r.origin[0]+(b[0]-1)*r.cell-ox)/level.cell)-1,i1=Math.ceil((r.origin[0]+(b[2]+1)*r.cell-ox)/level.cell)+1
          const j0=Math.floor((r.origin[1]+(b[1]-1)*r.cell-oz)/level.cell)-1,j1=Math.ceil((r.origin[1]+(b[3]+1)*r.cell-oz)/level.cell)+1
          fill(i0,j0,i1,j1,true)
          carry(i0-2,j0-2,i1+2,j1+2)
        }
      }
      return levels
    },
    // The light the liquids that glow give the world: the glowing cells
    // gathered into blocks of `block` metres, a lamp over each, brightest
    // first, at most `most`. {position, colour, reach}: colour is the
    // liquid's emission times the square metres of it (less its crust),
    // for the lamps of src/scene/gpu-light.js or any other light list. The
    // same writes give the same lamps on every machine.
    lamps({most=8,block=2,lift=.25}={}){
      if(!table)throw Error('The stack was made without a table')
      const found=new Map()
      for(const r of regions){
        const area=r.cell*r.cell
        for(let j=0,c=0;j<r.height;j++)for(let i=0;i<r.width;i++,c++){
          const k=r.kind[c]
          if(!k||r.depth[c]<=0)continue
          const row=table.rows[k-1]
          if(!(row.emission[0]+row.emission[1]+row.emission[2]>0))continue
          const x=r.origin[0]+(i+.5)*r.cell,z=r.origin[1]+(j+.5)*r.cell
          const key=Math.floor(x/block)+','+Math.floor(z/block)+','+k
          let b=found.get(key)
          if(!b)found.set(key,b={row,area:0,x:0,y:0,z:0})
          b.area+=area;b.x+=x*area;b.z+=z*area;b.y+=(r.bed[c]+r.depth[c])/MM*area
        }
      }
      const lamps=[]
      for(const b of found.values()){
        const bare=b.area*(1-.9*b.row.crust)
        lamps.push({position:[b.x/b.area,b.y/b.area+lift,b.z/b.area],colour:b.row.emission.map(e=>e*bare),reach:Math.min(12,2+3*Math.sqrt(b.area))})
      }
      const power=l=>l.colour[0]+l.colour[1]+l.colour[2]
      return lamps.sort((a,b)=>power(b)-power(a)||a.position[0]-b.position[0]||a.position[2]-b.position[2]).slice(0,most)
    },
    // One number for everything held, to compare two machines.
    hash(){
      let h=0x811c9dc5
      const eat=v=>{h=Math.imul(h^(v&255),0x01000193);h=Math.imul(h^((v>>>8)&255),0x01000193);h=Math.imul(h^((v>>>16)&255),0x01000193);h=Math.imul(h^(v>>>24),0x01000193)}
      for(const r of regions){
        eat(Math.round(r.origin[0]*MM));eat(Math.round(r.origin[1]*MM));eat(Math.round(r.cell*MM));eat(r.width);eat(r.height)
        for(const a of [r.bed,r.depth,r.flowX,r.flowZ,r.kind,r.foam])for(let i=0;i<a.length;i++)eat(a[i])
      }
      return h>>>0
    }
  }
  return api
}
