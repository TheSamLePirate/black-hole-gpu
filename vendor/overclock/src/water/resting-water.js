// The water of a region as it lies or runs when nothing disturbs it: a
// cooked river, a pond filled to its brim, the state of a flood. The live
// window (flow-window.js) starts new cells from it, keeps to it along open
// ends and springs, and gives way to it with distance.
//
//   region  a liquidRegion (liquid-stack.js): millimetres on a grid
//   fine    a finer ground under it, optional: {cell, width, height, bed},
//           bed in millimetres, covering the same rectangle
//   hold    metres along the region's border where the live water follows
//           the resting one; 0 for a region that lies inside a coarser one
//   holdAt  [{x, z, radius}]: springs and drains, held as well
//   open    the water goes on beyond the region as it is along its border
// A region may have more lists than other liquids, a number a cell:
//   rough   how rough its bed is, for stones that the ground does not have,
//           roots, reeds: 0 the usual (.028 by Manning), each step the fourth
//           root of two times as much, up to 15
//   hold    0..255: how closely the live water keeps to the resting one there
//   body    which body of water it is (plan.js `index`), for those that rise
//           and sink in play (turns.js)
//   need    for cells that are dry at rest: how many metres that water has to
//           rise to come there, Infinity: it never does; and `over`: the
//           level at rest that belongs to it there, metres
//   falling 1 for cells half-way down a fall: squares at rest leave them to
//           the falling water, as if they were dry
import {uniformBlock} from './gpu-kit.js'
import {REGION_FIELDS,packFlow,unpackX,unpackZ} from './flow-wgsl.js'

const NONE=-1e6,BLOCK=16,LEAST=1e-3
const ROUGH=8192,BODY=256,FALLING=64

// Four cells of `cell` metres into one: the mean of those that hold water,
// else of those that only carry a level, or that water may come to: as soon as
// it comes to one of them. Where water stands at two heights, at a fall, the
// deeper counts: the mean of both would be a hill of water before the rock.
// (What is half-way down counts only where there is nothing else.)
export function average(from,fw,to,w,h,cell){
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    let wet=0,near=0,level=0,edge=0,depth=0,low=Infinity,fx=0,fz=0,foam=0,hold=0,rough=0,body=0,rim=0,need=-Infinity,most=0,main=0,falls=1
    for(let k=0;k<4;k++){const o=((j*2+(k>>1))*fw+i*2+(k&1))*4;if(from[o]>NONE&&!(Math.floor(from[o+3]/FALLING)&1))falls=0}
    for(let k=0;k<4;k++){const o=((j*2+(k>>1))*fw+i*2+(k&1))*4;if(from[o]>NONE&&from[o+1]>most&&(Math.floor(from[o+3]/FALLING)&1)===falls){most=from[o+1];main=from[o]}}
    for(let k=0;k<4;k++){
      const o=((j*2+(k>>1))*fw+i*2+(k&1))*4,l=from[o]
      const v=Math.floor(from[o+3])
      hold=Math.max(hold,v%64);rough+=Math.floor(v/ROUGH)/4
      if(!(l>NONE)||(Math.floor(v/FALLING)&1)!==falls)continue
      const d=from[o+1],q=from[o+2],b=Math.floor(v/BODY)%32
      if(d>0){if(Math.abs(l-main)>cell+.3)continue;wet++;level+=l;depth+=d;fx+=unpackX(q)*d;fz+=unpackZ(q)*d;foam+=from[o+3]%1;body=b}
      else{if(l<low-cell-.3){near=edge=0;low=l}else if(l>low+cell+.3)continue;low=Math.min(low,l);near++;edge+=l;if(d>need||!rim)rim=b;need=Math.max(need,d)}
    }
    const o=(j*w+i)*4
    to[o]=wet?level/wet:near?edge/near:NONE;to[o+1]=wet?depth/wet:near?need:0
    to[o+2]=wet?packFlow(fx/depth,fz/depth):2048*4096+2048
    to[o+3]=(wet?Math.min(.99,foam/wet):0)+hold+(wet||near?FALLING*falls:0)+BODY*(wet?body:rim)+ROUGH*Math.round(rough)
  }
}

// The region's level carried two cells into the dry, so that a finer ground
// can cut it where it wants. Metres; NONE where there is no water near, and on
// ground that lies lower than the water beside it: something holds it back
// there, a dam that may be too thin for these cells to know of.
// bodies: a list for the body that each of these levels belongs to, and 32
// more where it is that of falling water.
export function levelSheet(region,reach=2,bodies=null){
  const {width:w,height:h,bed,depth,hold,body,need,over,falling}=region,n=w*h,far=1.3*region.cell+.3,below=.3+.05*region.cell,level=new Float32Array(n).fill(NONE)
  let edge=[]
  for(let c=0;c<n;c++)if(depth[c]>0){
    level[c]=(bed[c]+depth[c])/1000;if(bodies)bodies[c]=(body?body[c]:0)+(falling?32*falling[c]:0)
    // (Only the outermost wet cells have anything dry beside them.)
    const i=c%w
    if(i===0||i===w-1||c<w||c>=n-w||!(depth[c-1]>0&&depth[c+1]>0&&depth[c-w]>0&&depth[c+w]>0&&depth[c-w-1]>0&&depth[c-w+1]>0&&depth[c+w-1]>0&&depth[c+w+1]>0))edge.push(c)
  }
  const asked=new Uint8Array(n)
  for(let r=0;r<reach;r++){
    const found=[],height=[],whose=[]
    for(const e of edge){
      const i=e%w,j=(e-i)/w
      for(let v=Math.max(0,j-1);v<=Math.min(h-1,j+1);v++)for(let u=Math.max(0,i-1);u<=Math.min(w-1,i+1);u++){
        const c=v*w+u
        // (Not into cells that are to stay as dry as they are.)
        if(level[c]!==NONE||asked[c]||hold&&hold[c]>127)continue
        asked[c]=1
        // (At a fall not the mean of the levels above and below it, but that
        // at its foot; what is half-way down only where there is nothing else.)
        let sum=0,k=0,low=Infinity,falls=true,from=e
        for(let y=Math.max(0,v-1);y<=Math.min(h-1,v+1);y++)for(let x=Math.max(0,u-1);x<=Math.min(w-1,u+1);x++){
          const o=y*w+x,l=level[o]
          if(!(l>NONE))continue
          const down=!!bodies&&bodies[o]>31
          if(falls&&!down){falls=false;low=Infinity}
          if(down===falls&&l<low){low=l;from=o}
        }
        for(let y=Math.max(0,v-1);y<=Math.min(h-1,v+1);y++)for(let x=Math.max(0,u-1);x<=Math.min(w-1,u+1);x++){
          const o=y*w+x,l=level[o]
          if(l>NONE&&(!!bodies&&bodies[o]>31)===falls&&l-low<far){sum+=l;k++}
        }
        if(bed[c]/1000<sum/k-below)continue
        found.push(c);height.push(sum/k);if(bodies)whose.push(bodies[from])
      }
    }
    for(let k=0;k<found.length;k++){level[found[k]]=height[k];if(bodies)bodies[found[k]]=whose[k]}
    edge=found
  }
  if(need)for(let c=0;c<n;c++)if(!(depth[c]>0)&&need[c]<Infinity){level[c]=over[c];if(bodies)bodies[c]=body[c]}
  return level
}

//   later   its cells are not taken yet: `await water.readSlowly(work)` first
//   turns   how the bodies of water stand now (turns.js)
export function restingWater(region,{fine=null,hold=3,holdAt=[],foam=1,shift=0,open=false,later=false,turns=null}={}){
  const {width:w,height:h,cell,origin}=region,n=w*h
  // Averages of the sheet for wide grids: down to cells of some 32 m.
  // (Land without any has none.)
  const levels=Math.max(1,Math.min(1+Math.ceil(Math.log2(32/cell)),1+Math.floor(Math.log2(Math.min(w,h)))))
  let sheets=[]
  const blocksX=Math.ceil(w/BLOCK),blocksZ=Math.ceil(h/BLOCK)
  // For each block: the sum of its levels and how many, their body; the least
  // that water has to rise to come to a dry cell, the level there, its body.
  const mean=new Float32Array(blocksX*blocksZ*6)
  const risen=(b,level)=>turns?turns.rise(b,level):0
  const bedOf=fine||{cell,width:w,height:h,bed:region.bed}
  if(Math.abs(bedOf.width*bedOf.cell-w*cell)>1e-3||Math.abs(bedOf.height*bedOf.cell-h*cell)>1e-3)throw RangeError('The finer ground covers another rectangle than its region')
  let block=null,textures=null,dry=false,still=false
  // dry: there is no water in it, nor does any come to it by itself. still: none
  // of what is in it runs at rest.
  const water={origin,cell,width:w,height:h,bound:new Map(),get dry(){return dry},get still(){return still},get held(){return hold>0||holdAt.length>0||!!region.hold},region,fine:bedOf,shift,foam,open,
    // The resting level at the water nearest to a place, or null.
    levelAt(x,z){
      const bi=Math.floor((x-origin[0])/cell/BLOCK),bj=Math.floor((z-origin[1])/cell/BLOCK)
      for(let r=0;r<6;r++){
        let sum=0,k=0
        for(let j=bj-r;j<=bj+r;j++)for(let i=bi-r;i<=bi+r;i++){
          if(Math.max(Math.abs(i-bi),Math.abs(j-bj))!==r||i<0||j<0||i>=blocksX||j>=blocksZ)continue
          const o=(j*blocksX+i)*6,count=mean[o+1]
          if(count){sum+=mean[o]+count*risen(mean[o+2],mean[o]/count);k+=count}
          else if(mean[o+3]<Infinity){const up=risen(mean[o+5],mean[o+4]);if(up>mean[o+3]){sum+=mean[o+4]+up;k++}}
        }
        if(k)return sum/k+shift
      }
      return null
    },
    // Whether any of its water lies in a box, to within a block of cells.
    wetIn(x0,z0,x1,z1){
      if(open)return !water.everywhere
      const s=cell*BLOCK,i0=Math.max(0,Math.floor((x0-origin[0])/s)),j0=Math.max(0,Math.floor((z0-origin[1])/s)),i1=Math.min(blocksX-1,Math.floor((x1-origin[0])/s)),j1=Math.min(blocksZ-1,Math.floor((z1-origin[1])/s))
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const o=(j*blocksX+i)*6;if(mean[o+1]||mean[o+3]<Infinity&&risen(mean[o+5],mean[o+4])>mean[o+3])return true}
      return false
    },
    // Whether any level, its water's or one carried on into the dry, lies there.
    nears(x0,z0,x1,z1){
      if(open)return true
      if(dry||!sheets.length)return false
      const i0=Math.max(0,Math.floor((x0-origin[0])/cell)),j0=Math.max(0,Math.floor((z0-origin[1])/cell)),i1=Math.min(w-1,Math.floor((x1-origin[0])/cell)),j1=Math.min(h-1,Math.floor((z1-origin[1])/cell))
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)if(sheets[0][(j*w+i)*4]>NONE)return true
      return false
    },
    // Take the region's cells again after a change: at once, or a few
    // milliseconds at a time (`work.turn()`, ground.js).
    read(){for(const _ of reading());return water},
    async readSlowly(work){for(const _ of reading())await work.turn();return water},
    uniform(device){
      if(!block)make(device)
      return block
    },
    get flow(){return textures.flow},get bed(){return textures.bed},
    get bytes(){return sheets.reduce((a,s)=>a+s.byteLength,0)+bedOf.width*bedOf.height*4},
    dispose(){water.bound.clear();block?.destroy();textures?.flow.destroy();textures?.bed.destroy();block=textures=null}
  }
  function *reading(){
    const {need}=region
    dry=!open;still=true
    for(let c=0;c<n&&dry;c++)if(region.depth[c]>0||need&&need[c]<Infinity)dry=false
    mean.fill(0);for(let k=3;k<mean.length;k+=6)mean[k]=Infinity
    if(dry)sheets=[]
    else if(!sheets.length)sheets=Array.from({length:levels},(_,m)=>new Float32Array(Math.max(1,w>>m)*Math.max(1,h>>m)*4))
    if(dry){if(textures)upload();return}
    const bodies=new Uint8Array(n),level=levelSheet(region,2,bodies),sheet=sheets[0]
    yield
    for(let j=0,c=0;j<h;j++)for(let i=0;i<w;i++,c++){
      const d=region.depth[c]/1000,o=c*4
      if(d>0&&(region.flowX[c]||region.flowZ[c]))still=false
      let led=0
      if(hold>0)led=1-(Math.min(i+.5,j+.5,w-i-.5,h-j-.5)*cell)/hold
      for(const s of holdAt){
        const far=Math.hypot(origin[0]+(i+.5)*cell-s.x,origin[1]+(j+.5)*cell-s.z)/s.radius
        led=Math.max(led,1.4-far*1.4)
      }
      if(region.hold)led=Math.max(led,region.hold[c]/255)
      const more=d>0||!need?Infinity:need[c]
      sheet[o]=level[c];sheet[o+1]=more<Infinity?-Math.max(more,LEAST):d;sheet[o+2]=packFlow(region.flowX[c]/1000,region.flowZ[c]/1000)
      sheet[o+3]=region.foam[c]/255*.99+Math.round(Math.min(1,Math.max(0,led))*63)+(bodies[c]>31?FALLING:0)+BODY*(bodies[c]%32)+(region.rough?ROUGH*region.rough[c]:0)
      const b=((j/BLOCK|0)*blocksX+(i/BLOCK|0))*6
      if(d>0){
        mean[b]+=level[c];mean[b+1]++;mean[b+2]=bodies[c]%32
      }else if(more<mean[b+3]){mean[b+3]=more;mean[b+4]=level[c];mean[b+5]=bodies[c]%32}
      if(i===w-1&&j%32===31)yield
    }
    for(let m=1;m<levels;m++){average(sheets[m-1],Math.max(1,w>>(m-1)),sheets[m],Math.max(1,w>>m),Math.max(1,h>>m),cell*2**(m-1));yield}
    if(textures)upload()
  }
  const use=()=>GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST
  const flowOf=device=>device.createTexture({label:'resting water',size:dry?[1,1]:[w,h],mipLevelCount:dry?1:levels,format:'rgba32float',usage:use()})
  function make(device){
    textures={device,flow:flowOf(device),dry,bed:device.createTexture({label:'resting water bed',size:[bedOf.width,bedOf.height],format:'r32float',usage:use()})}
    block=uniformBlock(device,'Region',REGION_FIELDS,'resting water')
    upload(true)
  }
  function upload(bed=false){
    const q=textures.device.queue
    // (Land that water is described for by now, or the other way round.)
    if(textures.dry!==dry){textures.flow.destroy();water.bound.clear();Object.assign(textures,{flow:flowOf(textures.device),dry})}
    if(dry)q.writeTexture({texture:textures.flow},new Float32Array([NONE,0,2048*4096+2048,0]),{},[1,1])
    block.set({origin,cell,fine:bedOf.cell,size:[w,h],fineSize:[bedOf.width,bedOf.height],shift,foam,open:open?1:0}).flush()
    sheets.forEach((s,m)=>q.writeTexture({texture:textures.flow,mipLevel:m},s,{bytesPerRow:Math.max(1,w>>m)*16},[Math.max(1,w>>m),Math.max(1,h>>m)]))
    if(!bed&&bedOf.bed!==region.bed)return
    const metres=new Float32Array(bedOf.width*bedOf.height)
    for(let c=0;c<metres.length;c++)metres[c]=bedOf.bed[c]/1000
    q.writeTexture({texture:textures.bed},metres,{bytesPerRow:bedOf.width*4},[bedOf.width,bedOf.height])
  }
  return later?water:water.read()
}
