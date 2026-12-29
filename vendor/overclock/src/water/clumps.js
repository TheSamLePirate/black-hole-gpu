// The clumps of white water in the picture (clumps-wgsl.js): the list that holds
// them, and the triangle that lights them and lays them over the scene.
//
// They are drawn before the water is lit (picture.js), into a picture of their own
// that says how much sunlight and how much light of the sky each place of them
// sends back, how deep in white water that comes from, and how much it hides. So
// they are lit once for each pixel, however many of them lie before one another,
// by the same sun and sky as everything else.
import * as T from "../../three/build/three.webgpu.js"
import {Fn,If,texture,vec2,vec4,float,ivec2,mrt,positionGeometry,screenCoordinate,screenSize,cameraPosition,cameraProjectionMatrix,cameraWorldMatrix} from "../../three/build/three.tsl.js"
import {MOST_CLUMPS,CLUMP_WORDS,CLUMP_ARGS,CLUMP_OVER,CLUMP_SKY,CLUMP_FILM} from './clumps-wgsl.js'
import {MOST_CELLS} from './clumps-crest-wgsl.js'
import {muddied} from './material.js'

// Written and drawn from by the passes of the picture, by their names there. sea: whether there
// are crests of waves with cells of their own.
export function clumpLists(renderer,sea=false){
  const {backend}=renderer,{device}=backend,B=GPUBufferUsage,make=(label,size,usage=0)=>device.createBuffer({label:'water clumps'+label,size,usage:B.STORAGE|usage})
  const cells=sea?make(', their cells',8*MOST_CELLS):null,groups=sea?make(', how many cells',16,B.INDIRECT|B.COPY_DST|B.COPY_SRC):null,extra=[cells,groups].filter(Boolean)
  const all=make('',MOST_CLUMPS*CLUMP_WORDS*4),drawn=new T.IndirectStorageBufferAttribute(new Uint32Array(CLUMP_ARGS),1),order=make(', in order',4*MOST_CLUMPS),kept=make(', how large',16,B.COPY_SRC)
  // (Three's own: it draws from it too.)
  backend.createIndirectStorageAttribute(drawn)
  const args=backend.get(drawn).buffer
  const every=[all,args,order,kept,...extra]
  return {args,drawn,kept,groups,bytes:every.reduce((a,b)=>a+b.size,0),
    bound:{clumpsOut:all,clumps:all,clumpArgs:args,clumpSorted:order,clumpOrder:order,clumpKept:kept,...(sea?{crestCells:cells,crestGroups:groups}:{})},
    destroy(){for(const b of every)b.destroy()}}
}

// picture: waterPicture(...). mist: waterMist(...), whose light they share.
// uniforms: those of the surface. dry: whether a pixel looks through air (below.js); under water
// one does not see what stands on top of it.
export function waterClumps({picture,mist,uniforms,dry=float(1)}){
  const u=mist.uniforms,sky=mist.light.mean.add(u.fill)
  const q=picture.nodes.crowds.load(ivec2(screenCoordinate.xy)).toVar(),cover=q.w.mul(dry).toVar(),k=q.xyz.div(q.w.max(1e-4)).toVar()
  // What comes from deeper in went a way through the water between the bubbles: a long one in
  // the hollows, a hand's breadth where they stand out, which is why those are white and not blue,
  // and also why they are not as warm as the sunlight is.
  // (In a muddy river that water is brown, and so are the hollows.)
  const mud=uniforms.muddy,clear=mud.mul(-3).exp()
  const far=uniforms.absorption.mul(k.z.mul(k.z).mul(.64).add(CLUMP_FILM)).mul(clear).negate().exp()
  // (What stands around one is as white as it is, and lights it: what sees half of the sky has
  // more than half of its light. Under a grey sky they would be dirty without that.)
  // Clouds shade them (mist.js `sunlit`). Nobody has written down how far off they are,
  // but the wave they stand on has: at this pixel, or lower down where they stand out
  // over its crest. A few metres more or less are nothing to the shade of a cloud
  //.
  const place=Fn(()=>{
    const away=float(0).toVar(),P=cameraProjectionMatrix
    for(const down of [0,.006,.02,.06])If(away.lessThanEqual(0),()=>{away.assign(picture.nodes.aways.load(ivec2(screenCoordinate.xy.add(vec2(0,screenSize.y.mul(down))).min(screenSize.sub(1)))).x)})
    const on=screenCoordinate.xy.div(screenSize).sub(.5).mul(vec2(2,-2)).div(vec2(P.element(0).x,P.element(1).y))
    return cameraPosition.add(cameraWorldMatrix.mul(vec4(on,-1,0)).xyz.mul(away.lessThanEqual(0).select(20,away)))
  })
  const at=place()
  const light=mist.sunlit(at).mul(k.x).mul(1.05/Math.PI).add(sky.mul(k.y.pow(.8)).mul(1.2*CLUMP_SKY)).mul(far).mul(.93).mul(muddied(float(1),mud,k.z))
  const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,depthTest:false,fog:false})
  material.name='water clumps'
  material.vertexNode=vec4(positionGeometry.xy,0,1)
  material.outputNode=vec4(light.mul(cover),cover)
  material.blending=T.CustomBlending
  material.blendSrc=material.blendSrcAlpha=T.OneFactor
  material.blendDst=material.blendDstAlpha=T.OneMinusSrcAlphaFactor
  // (They come and go within a few frames: what looks back at the frames before is
  // told so.)
  const add=new T.BlendMode(T.CustomBlending)
  add.blendSrc=add.blendDst=T.OneFactor
  const moves=mrt({velocity:vec4(0,0,0,cover.mul(-.75))}).setBlendMode('velocity',add)
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
  // (It draws nothing while there are none: the card knows that.)
  geometry.setIndirect(picture.crowd.drawn,4*CLUMP_OVER)
  const mesh=new T.Mesh(geometry,material)
  mesh.name='water clumps';mesh.frustumCulled=false;mesh.castShadow=mesh.receiveShadow=false;mesh.renderOrder=-98.2
  mesh.userData={noBounds:true,noDag:true,noField:true,noMerge:true};mesh.raycast=()=>{}
  mesh.onBeforeRender=r=>{material.mrtNode=r.getMRT()?moves:null}
  return {mesh,material,at,dispose(){geometry.dispose();material.dispose()}}
}
