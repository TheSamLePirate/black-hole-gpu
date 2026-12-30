// Runs the kernels that tell a live square which of its water belongs to a wave
// that turns over, and lead it there (barrels-wgsl.js), and holds the table of
// what such a wave looks like (barrel-shape.js) for the shaders that draw it
// (picture-wgsl.js).
//
//   const barrels = await seaBarrels(renderer, {cells, cell, crests})
//   crests: time => {book, share}: which waves break where and when
//   (barrel-book.js), and how much of that holds now; null: none do.
//   for each moment that is drawn or run through: barrels.begin({encoder, time,
//   eye}); when its square moves on (flow-window.js), in the pass of that, after
//   the waves of the sea: barrels.run(pass, {P, base, swell, highs}); then the
//   steps of that square and of the one within it are led by barrels.leads, and
//   their foam goes by barrels.curls
import {FLOW_FIELDS} from './flow-wgsl.js'
import {barrelsWgsl,PAGE_FIELDS,MOST_PIECES,FIRST_PIECES,PIECE_STRIDE,ROLL_ROWS as ROWS} from './barrels-wgsl.js'
import {COLUMNS,CELL,STEP,ROWS as CRESTS} from './barrel-book.js'
import {barrelTable,barrelLines} from './barrel-lines.js'
import {uniformBlock,blockText,shaderModule,kernel,gpuTexture,bindings,once} from './gpu-kit.js'

export const barrelKernels=device=>once(device,'water barrels',async()=>{
  const code=blockText('Flow',FLOW_FIELDS)+blockText('Page',PAGE_FIELDS)+barrelsWgsl,module=await shaderModule(device,'water barrels',code)
  const made=await Promise.all(Object.entries({tell:'B given told',find:'P B lines base swell highs barrelLine breakOut leadOut curlOut due',lay:'B lines pieces drawn'})
    .map(async([entry,names])=>[entry,await kernel(device,{module,code,entry,names:names.split(' '),label:'water barrels '+entry})]))
  return Object.fromEntries(made)
})

// The mesh of one piece: rows of points from one end to the other. near: all of
// them; middle: every second row and point; far: that, and only one row between the two
// ends; distant: of the points only what gives it its outline, but two rows between the
// ends, for a piece is twice as long there. (With the ends alone far breakers in a storm
// were walls with a level upper edge, like ice floes: scene checker, 24 December.)
function mesh(points,rows,shown){
  const out=[]
  for(let r=0;r<rows.length-1;r++)for(let k=0;k<shown.length-1;k++){
    const a=rows[r]*points+shown[k],b=rows[r]*points+shown[k+1],c=rows[r+1]*points+shown[k],d=rows[r+1]*points+shown[k+1]
    out.push(a,c,b,b,c,d)
  }
  return out
}
const FEW=[0,10,20,28,36,42,46,50,54,60,68,78,88,98,107,114,120,127]

// The table, its lines and the corners of the meshes, on the graphics card.
export function barrelShape(device){
  const X=GPUTextureUsage,B=GPUBufferUsage
  return once(device,'water barrel shape',()=>{
    const t=barrelTable(),lines=barrelLines(t)
    const table=device.createTexture({label:'water barrel shape',size:[t.points,t.rows],format:'rgba16sint',usage:X.TEXTURE_BINDING|X.COPY_DST})
    device.queue.writeTexture({texture:table},t.data,{bytesPerRow:t.points*8},[t.points,t.rows])
    const line=device.createTexture({label:'water barrel lines',size:[lines.columns,lines.rows],format:'rgba32float',usage:X.TEXTURE_BINDING|X.COPY_DST})
    device.queue.writeTexture({texture:line},lines.data,{bytesPerRow:lines.columns*16},[lines.columns,lines.rows])
    const every=Array.from({length:ROWS},(_,r)=>r),points=Array.from({length:t.points},(_,p)=>p),half=points.filter(p=>p%2===0||p===t.points-1)
    const parts=[mesh(t.points,every,points),mesh(t.points,every.filter(r=>r%2===0),half),mesh(t.points,[0,(ROWS-1)/2,ROWS-1],half),mesh(t.points,every.filter(r=>r%2===0),FEW)],all=new Uint16Array(parts.flat())
    // (Three corners for each of an even number of triangles: whole fours of bytes.)
    const index=device.createBuffer({label:'water barrel corners',size:all.byteLength,usage:B.INDEX|B.COPY_DST})
    device.queue.writeBuffer(index,0,all)
    return {table:table.createView(),line:line.createView(),index,parts:parts.map(p=>p.length),bytes:t.points*t.rows*8+lines.data.byteLength+all.byteLength}
  })
}

// cells, cell: of the square whose waves turn over, how many and metres.
export async function seaBarrels(renderer,{cells,cell,crests=()=>null}){
  const device=renderer.backend.device,K=await barrelKernels(device),B=GPUBufferUsage,groups=bindings()
  const tex=(label,format)=>gpuTexture(device,{label:'water '+label,size:cells,format})
  const breaks=tex('breaks','rg32uint'),leads=tex('leads','rgba16float'),curls=tex('curls','rgba16float')
  const shape=barrelShape(device)
  // The page of the book, row by row, as it is written and for this moment.
  const page=uniformBlock(device,'Page',PAGE_FIELDS,'water breakers now'),rows=new Float32Array(CRESTS*COLUMNS*CELL)
  const [given,lines]=['as written','now'].map(what=>device.createBuffer({label:'water breakers, their crests '+what,size:rows.byteLength,usage:B.STORAGE|B.COPY_DST|B.COPY_SRC}))
  const pieces=device.createBuffer({label:'water barrel pieces',size:MOST_PIECES*PIECE_STRIDE*16,usage:B.STORAGE|B.COPY_SRC})
  const drawn=device.createBuffer({label:'water barrel pieces, how many',size:80,usage:B.STORAGE|B.INDIRECT|B.COPY_DST|B.COPY_SRC})
  const first=k=>shape.parts.slice(0,k).reduce((a,b)=>a+b,0),none=new Uint32Array(shape.parts.flatMap((n,k)=>[n,0,first(k),0,0]))
  // Those of them that lie in a picture (picture.js), and how that list begins.
  const seen=device.createBuffer({label:'water barrel pieces in the picture',size:none.byteLength+4*MOST_PIECES,usage:B.STORAGE|B.INDIRECT|B.COPY_DST})
  const blank=device.createBuffer({label:'water barrel pieces, none yet',size:none.byteLength,usage:B.COPY_SRC|B.COPY_DST})
  device.queue.writeBuffer(blank,0,none)
  const all=[breaks,leads,curls]
  // Pages stand for whole steps of the clock. The one that comes next is shown, by
  // as much less of what changes until then as it is still to come, while the one
  // after it is made, some columns in each frame.
  const LIVE=Math.SQRT1_2*cells*cell+8*cell,sheets=new WeakMap()
  let now=null,next=null,last=0
  const fits=(p,q)=>p&&p.book===q.book&&p.k===q.k&&p.reach>=q.reach&&(p.at[0]-q.at[0])**2+(p.at[1]-q.at[1])**2<1024
  function start(q){
    if(!sheets.has(q.book))sheets.set(q.book,q.book.sheet())
    const sheet=sheets.get(q.book);sheet.open(q.k*STEP,{at:q.at,reach:q.reach,step:STEP})
    return {...q,sheet}
  }
  const api={pieces,drawn,seen,blank,shape,breaks:breaks.texture,leads:leads.texture,curls:curls.texture,page:page.buffer,lines,
    bytes:all.reduce((a,t)=>a+t.bytes,pieces.size+seen.size+2*lines.size+shape.bytes),
    // led: whether the squares are led now; on: whether there is anything to draw.
    led:false,on:false,
    // How long foam lasts on this sea now and how its edges are torn (sea.js `surfFoam`).
    lasts:1,torn:0,
    // eye: [x, y, z]. sea: its level. near: only as far as the live squares reach
    // (for water that runs through what was before). In a pass of its own, before
    // all others.
    begin({encoder,time,eye,sea=0,near=false}){
      const c=crests(time),since=Math.max(time-last,0);last=time
      api.led=api.on=false
      device.queue.writeBuffer(drawn,0,none)
      if(!c)now=next=null
      else{
        const q={book:c.book,k:Math.ceil(time/STEP-1e-6),at:[eye[0],eye[2]],reach:near?LIVE:c.book.REACH}
        if(!fits(now,q)){
          if(!fits(next,q))next=start(q)
          next.sheet.fill();now={...next,...next.sheet.close(rows)};next=null
          if(now.rows)device.queue.writeBuffer(given,0,rows,0,now.rows*COLUMNS*CELL)
        }
        if(!near){
          const then={...q,k:q.k+1}
          if(!fits(next,then))next=start(then)
          // (So many that it is ready when this one is over.)
          next.sheet.fill(Math.ceil(next.sheet.left*since/Math.max(q.k*STEP-time+since,1e-3)))
        }
      }
      page.set({eye:[...eye,sea],way:c?.book.way??[1,0],column:c?.book.COLUMN??1,base:now?.base??0,first:now?.first??0,columns:now?.columns??0,rows:now?.rows??0,
        ago:now?now.k-time/STEP:0,step:STEP,share:c?.share??0,reach:now?.reach??0,far:now?now.reach-30:0,lasts:api.lasts,torn:api.torn}).flush()
      if(!now?.rows)return
      const pass=encoder.beginComputePass({label:'water breakers'})
      K.tell.run(pass,groups.get(K.tell,{B:page.buffer,given,told:lines}),Math.ceil(now.columns/64),now.rows)
      K.lay.run(pass,groups.get(K.lay,{B:page.buffer,lines,pieces,drawn}),Math.ceil(now.columns/8),now.rows)
      pass.end();api.on=true
    },
    run(pass,{P,base,swell,highs,due}){
      K.find.run(pass,groups.get(K.find,{P,B:page.buffer,lines,base,swell,highs,due,barrelLine:shape.line,breakOut:breaks.texture,leadOut:leads.texture,curlOut:curls.texture}),cells/8,cells/8)
      api.led=true
    },
    // What stands in the book for this moment (tests, tools).
    get now(){return now},
    // Reads the pieces of this moment back (tests, tools).
    async read(){
      const size=drawn.size+pieces.size,to=device.createBuffer({size,usage:B.COPY_DST|B.MAP_READ}),encoder=device.createCommandEncoder()
      encoder.copyBufferToBuffer(drawn,0,to,0,drawn.size);encoder.copyBufferToBuffer(pieces,0,to,drawn.size,pieces.size)
      device.queue.submit([encoder.finish()]);await to.mapAsync(GPUMapMode.READ)
      const raw=to.getMappedRange().slice(0);to.destroy()
      const n=new Uint32Array(raw,0,20),v=new Float32Array(raw,drawn.size),of=k=>v.slice(k*PIECE_STRIDE*4,(k+1)*PIECE_STRIDE*4)
      return Object.fromEntries(['near','middle','far','distant'].map((name,j)=>[name,Array.from({length:n[5*j+1]},(_,k)=>of(FIRST_PIECES[j]+k))]))
    },
    dispose(){for(const t of [...all,page,given,lines,pieces,drawn,seen,blank])t.destroy();groups.clear()}
  }
  device.queue.writeBuffer(drawn,0,none)
  return api
}
