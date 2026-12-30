import {BufferAttribute,BufferGeometry,Mesh,MeshBasicNodeMaterial,MeshStandardNodeMaterial,PlaneGeometry,RendererUtils,StandardDrawingPipeline} from "../../three/build/three.webgpu.js"
import {rollOf} from '../scene/roll-call.js'
import {setCurrentStack,vec3,vec4} from "../../three/build/three.tsl.js"

// Three r187 issues a queue write for each disjoint uniform range.
// A small lighting group can have twenty of them. Its CPU buffer
// always holds every member, including unchanged values. Clearing
// the ranges requests one whole-buffer write from the same backend.
// Leave large tables, contiguous edits and GPU-owned buffers alone.
export function combineUniformWrites(backend){
  if(!backend.isWebGPUBackend)return
  const update=backend.updateBinding
  backend.updateBinding=function(binding){
    if(binding.isUniformsGroup&&binding.updateRanges.length>1&&binding.buffer.byteLength<=2048){
      const spans=binding.updateRanges
      for(let i=1;i<spans.length;i++){
        const prev=spans[i-1]
        if(prev.start+prev.count!==spans[i].start){
          binding.clearUpdateRanges()
          break
        }
      }
    }
    return update.call(this,binding)
  }
}

// What Three r187 does not say about a draw, or asks again each time, for
// those that know better (steady-draws.js).
//
//   same        the draw that is the same as the last time. It is not compared
//               with its pipeline once more (needsRenderUpdate)
//   given       how many textures and lists have been given back so far
//   gone        and how often each of them. What was bound to one that is still
//               in use has to be bound again, and neither its number nor its
//               version shows it
//   targetOf    a number for all of a target that a pipeline depends on
//   prepare     finds the values behind the shader of a draw, and says those
//               that are the same for a whole picture. Three does it only
//               together with all that is the draw's own
//   levels      does this texture, which compute writes, wait for its smaller
//               levels? They are made when it is bound
//   answers     how many draws were left alone, had only the values of the
//               picture said again, or everything
const drawStates=new WeakMap()
export function drawState(renderer){
  let state=drawStates.get(renderer)
  if(state)return state
  const {backend,_textures:textures,_attributes:attributes,_nodes:nodes,_bindings:bindings}=renderer,{utils}=backend,targets=new Map()
  drawStates.set(renderer,state={same:null,given:0,gone:new WeakMap(),answers:[0,0,0],count(answer){this.answers[answer]++;return answer},
    prepare(draw){
      nodes.updateBefore(draw);nodes.updateForRender(draw)
      const groups=bindings.getForRender(draw)
      for(const group of groups)if(group.bindings[0].groupNode.shared)bindings._update(group,groups)
    },
    levels:texture=>texture.mipmapsAutoUpdate&&!!bindings.get(texture).needsMipmap,
    targetOf(context){
      const key=[utils.getSampleCountRenderContext(context),utils.getCurrentColorSpace(context),utils.getCurrentColorFormat(context),utils.getCurrentDepthStencilFormat(context)].join()
      return targets.get(key)??targets.set(key,targets.size).get(key)
    }})
  const compare=backend.needsRenderUpdate,destroy=textures._destroyTexture,remove=attributes.delete
  const giveBack=o=>{state.given++;state.gone.set(o,(state.gone.get(o)??0)+1)}
  backend.needsRenderUpdate=function(draw){
    if(state.same!==draw)return compare.call(this,draw)
    state.same=null
    return false
  }
  textures._destroyTexture=function(texture){
    if(this.has(texture))giveBack(texture)
    return destroy.call(this,texture)
  }
  attributes.delete=function(attribute){
    const data=remove.call(this,attribute)
    if(data!==null)giveBack(attribute)
    return data
  }
  return state
}

// Has the game thrown this texture away? Three would load it once more for whoever
// draws with it, and nobody would throw it away again. (One that no shader has
// asked for has never been on the card.) It is noted from when this is called.
export function thrownAway(renderer){
  const {gone}=drawState(renderer)
  return texture=>gone.has(texture)&&!renderer._textures.has(texture)
}

export const drawAnswers=renderer=>drawStates.get(renderer)?.answers.slice()??[0,0,0]

// Three r187 shares what is bound for a whole picture between all shaders that
// ask for the same of it. Two things of that are done in another way here.
//
// It lays such a group out by the age of its parts, so the text of a shader
// depends on what else there is. The first material to ask for, say, the
// inverse of a projection has another layout when it is built again for its
// first frame, and its pipeline is made once more while the whole picture
// waits for it. And a visit whose files come in another order than those of the
// visit before writes other shaders, so what a game brings with it
// (shader-library.js) fits none of them. Here each shader keeps the order in
// which it comes upon them itself. Shaders that ask for the same do so in the
// same order: of the 267 of a large landscape that have such a group not one
// shares it with fewer others than before.
//
// And Three can name numbers only. Here a texture may be one of the parts
// (setGroup(renderGroup)). One that is another texture in every frame is then
// bound once, not once for each draw.
const grouped=new WeakSet()
export function shareGroups(renderer){
  const bindings=renderer._bindings
  if(!bindings||grouped.has(bindings))return
  grouped.add(bindings)
  bindings.getSharedBindGroup=function(group,context=null){
    context??=this.backend.renderer._currentRenderContext||this.backend.renderer
    let name=''
    for(const binding of group.bindings){
      if(binding.isNodeUniformsGroup)for(const {nodeUniform} of binding.uniforms)name+=nodeUniform.node.id+','
      else name+=(binding.nodeUniform??=binding.textureNode).id+','
      name+=';'
    }
    let known=this._sharedBindGroups.get(context)
    if(!known)this._sharedBindGroups.set(context,known=new Map())
    let shared=known.get(name)
    if(!shared){
      known.set(name,shared=this.has(group)?group.clone():group)
      Object.assign(this.get(shared),{renderContext:context,cacheKey:name})
    }
    return shared
  }
}

const recording=new WeakSet()

// Three r187 invokes object.onBeforeRender during compileAsync. It has
// no rendered colour or depth then. The flag is scoped to each work item,
// so an actual draw interleaved with compilation still captures its inputs.
export function compiling(renderer){
  return renderer._precompilationState!=null||recording.has(renderer)
}

// A covered pass owns an explicitly draw-disabled traversal.
export function recordingPass(renderer){
  return recording.has(renderer)
}

// Three skips shadows during compileAsync. A draw-disabled pass can
// visit the actual shadow overrides while they are installed. Tell
// streamed draws this is a recording without suppressing Three's own
// shadow traversal. Do not consume a one-shot request for a shadow.
// draw: what is visited, if that is more than the pass, such as the whole
// picture that is made from it.
export function recordPass(renderer,pass,draw=()=>pass.updateBefore({renderer})){
  if(compiling(renderer))throw Error('Already compiling this renderer')
  const {camera,scene}=pass,{lighting,contextNode}=renderer
  const {name}=scene,mask=camera.layers.mask,dirty=[]
  const state=RendererUtils.saveRendererAndSceneState(renderer,scene)
  scene.traverseVisible(o=>{if(o.isLight&&o.shadow?.needsUpdate)dirty.push(o.shadow)})
  recording.add(renderer)
  try{
    draw()
  }catch(error){
    // r187's PassNode restores its target and overrides only on success.
    RendererUtils.restoreRendererAndSceneState(renderer,scene,state)
    throw error
  }finally{
    recording.delete(renderer)
    for(const shadow of dirty)shadow.needsUpdate=true
    renderer.contextNode=contextNode
    renderer.lighting=lighting
    scene.name=name
    camera.layers.mask=mask
  }
}

// Three r187 cannot make shaders ahead for two at once. What it has set up on
// the renderer for a piece of the one is changed for the other while it waits for
// that piece: then a shader is made for a target it is never drawn into, or both
// end with an error. So whoever has shaders made ahead stands in one line, and what
// a game asks for by itself (renderer.compileAsync) stands in it too.
const lines=new WeakMap(),lined=new WeakSet()
// make() begins at once where nobody is before it, else when all of those are
// through. What it asks Three for later on, after it has waited for something, it
// has to ask for with inTurn: else it waits for itself.
export async function inLine(renderer,make){
  lineUp(renderer)
  const before=lines.get(renderer);let over
  const mine=new Promise(done=>{over=done})
  lines.set(renderer,mine)
  try{
    if(before)await before
    return await ask(renderer,make)
  }finally{
    if(lines.get(renderer)===mine)lines.delete(renderer)
    over()
  }
}
let within=null
function ask(renderer,call){
  const was=within
  within=renderer
  try{return call()}finally{within=was}
}
// Whose turn it is asks Three with this. What goes wrong on the way would leave the
// renderer as it is in the middle of a piece: from then on all that is drawn would
// only be listed to be made ready.
const SET=['_currentRenderContext','_currentRenderObjectFunction','_handleObjectFunction','_compilationPromises']
export async function inTurn(renderer,call){
  const kept=SET.map(key=>renderer[key]),frame=renderer._nodes?.nodeFrame,number=frame?.renderId
  try{return await ask(renderer,call)}
  catch(error){
    if(renderer._precompilationState)renderer._finishPreCompile()
    if(renderer._compilationPromises!==kept.at(-1)){
      SET.forEach((key,i)=>{renderer[key]=kept[i]})
      if(frame)frame.renderId=number
    }
    throw error
  }
}
const pageOf=renderer=>[renderer.getRenderTarget(),renderer.getActiveCubeFace(),renderer.getActiveMipmapLevel(),renderer.getMRT()]
const turnTo=(renderer,[target,face,mip,mrt])=>{renderer.setRenderTarget(target,face,mip);renderer.setMRT(mrt)}
// From here on a call of the game's own waits for its turn as well. It is made for
// the target that was set when it was asked for.
export function lineUp(renderer){
  const {compileAsync}=renderer
  if(lined.has(renderer)||!compileAsync||!renderer.getRenderTarget)return
  lined.add(renderer)
  renderer.compileAsync=function(...given){
    if(within===this)return compileAsync.apply(this,given)
    const asked=pageOf(this)
    return inLine(this,()=>{
      const now=pageOf(this)
      turnTo(this,asked)
      try{return inTurn(this,()=>compileAsync.apply(this,given))}finally{turnTo(this,now)}
    })
  }
}

// Three builds and asks for one material after the other, in the order they
// are drawn, and compiling goes on beside that. What takes longest should not
// come last: then the whole picture waits for it alone. Meshes marked with
// userData.compileFirst are asked for before the rest of the pass, without
// waiting for them there (r187 cannot run two compilations side by side).
// A plain lit surface goes ahead of them: it asks for what all lit surfaces
// share, which for the reason above must exist before a layout counts on it.
async function heaviestFirst(renderer,pass,compile){
  const first=[],waiting=[],{backend}=renderer
  pass.scene?.traverseVisible(o=>{if(o.userData.compileFirst)first.push(o)})
  if(!first.length||!backend.createRenderPipeline)return compile()
  const all=renderer.compileAsync,create=backend.createRenderPipeline
  renderer.compileAsync=async function(scene,camera,...rest){
    renderer.compileAsync=all
    backend.createRenderPipeline=function(object,promises){return create.call(this,object,promises&&waiting)}
    const plain=new Mesh(new PlaneGeometry(1,1),new MeshStandardNodeMaterial())
    plain.material.name='plain surface';plain.receiveShadow=true;plain.frustumCulled=false
    try{for(const mesh of [plain,...first])await ask(renderer,()=>all.call(renderer,mesh,camera,scene))}finally{backend.createRenderPipeline=create;plain.geometry.dispose();plain.material.dispose()}
    return ask(renderer,()=>all.call(renderer,scene,camera,...rest))
  }
  try{return await compile()}finally{renderer.compileAsync=all;await Promise.all(waiting)}
}

// Three r187 reads the presentation depth and stencil flags when it
// compiles, but the target flags when it draws. The world can have
// depth even when its final canvas has none. Scope these to the same
// operation as the pass's own target and MRT change.
export async function compilePass(renderer,pass){
  if(!pass?.compileAsync)return
  const t=pass.renderTarget
  if(!t)return inLine(renderer,()=>inTurn(renderer,()=>pass.compileAsync(renderer)))
  return inLine(renderer,async()=>{
    const {depth,stencil,contextNode}=renderer,page=pageOf(renderer)
    try{
      renderer.depth=t.depthBuffer
      renderer.stencil=t.stencilBuffer
      return await inTurn(renderer,()=>heaviestFirst(renderer,pass,()=>pass.compileAsync(renderer)))
    }finally{
      renderer.depth=depth
      renderer.stencil=stencil
      renderer.contextNode=contextNode
      turnTo(renderer,page)
    }
  })
}

// What a draw going on now is made for. Ask while it is. A shadow map is
// drawn with one material in place of all others. level: how many renders
// it is within. Three keeps the draws of each level apart (RenderContexts).
export const drawnInto=(renderer,scene=null)=>({target:renderer.getRenderTarget(),mrt:renderer.getMRT(),depth:renderer.depth,stencil:renderer.stencil,level:renderer._callDepth,
  override:scene?.overrideMaterial?.isShadowPassMaterial?scene.overrideMaterial:null})
// The camera whose picture has just asked for a pass of its own: a shadow
// map, or what a mirror shows. Ask as that pass begins, before it draws.
export const askedBy=renderer=>renderer._nodes?.nodeFrame?.camera??null

// The number that nodes are told of the frame that is being drawn.
export const frameId=renderer=>renderer._nodes?.nodeFrame?.frameId??0
// And of the picture: every call of render() has one of its own, also those that
// are made while another is being drawn. That one goes on with its own afterwards.
export const renderId=renderer=>renderer._nodes?.nodeFrame?.renderId??0
// A shadow map asks each thing for its alpha, and so for all of its colour. A
// mirror of Three r187 (`reflector`) that is asked has a picture drawn for
// whoever looks, here for the sun, in the middle of the one for the eye, and
// goes on to show that of the sun. In plain Three it comes to that when the
// mirror is the first lit thing to be drawn. Beside clusters it always is. A
// shadow does not have to know what a mirror shows.
const calm=new WeakSet()
export function calmMirror({reflector:mirror}){
  if(!mirror||calm.has(mirror))return
  calm.add(mirror)
  const {updateBefore}=mirror
  mirror.updateBefore=function(frame){return frame.scene?.overrideMaterial?.isShadowPassMaterial?false:updateBefore.call(this,frame)}
}

// Take part in the pictures of a scene without being in it. Three asks its
// drawing pipeline (Renderer.drawingPipeline, r187) what a camera sees.
// Whenever that is all of `root`, whether by itself or in what it stands in,
// guest({camera,scene,seen,hides}) is asked first and says
//
//   without  has(object): what is not to be drawn this time
//   and      objects that are drawn as well, though they stand nowhere
//   like     like(object): what one of these is to be taken for by a game that
//            sorts its draws by a rule of its own: {object, geometry, material}
//   over     over(list): told as soon as Three has listed all that is to be drawn
//            and before that is sorted. It may take from the list
//
// They come where the first of what they replace would have come. Sorted by a
// rule of the game they have the places that those they are like would have, and
// fill these in their own order.
//
// scene: what is drawn. seen(object): whether this camera sees it, as Three
// finds that out. hides(object): whether it is out of sight by a rule that the
// game's own pipeline has, or null where it has none.
// A part of `root` or a copy of it is drawn as it is. What a game has in its
// scene stays its own: nothing is added, nothing is changed. A pipeline that it
// has set, or sets later, goes on doing its work. Returns how to leave.
//
// ready: a promise, if the guest needs something of the card for its pictures.
// It takes part without that as well, but those that get ready for the first
// picture wait for it (guestsReady).
//
// tells: what moves of all that it draws into shadow maps, for a map that is not
// drawn anew in every frame (shadow-rest.js). {takes, a set: what it leaves out;
// movers(): {sways, others, key}}. A guest without it may draw anything.
const parties=new WeakMap(),watched=new WeakSet()
const partyOf=renderer=>parties.get(renderer)??parties.set(renderer,new Set()).get(renderer)
export function takePart(renderer,root,guest,ready=null,tells=null){
  const guests=partyOf(renderer)
  if(!watched.has(renderer)){
    watched.add(renderer)
    let owner=renderer
    while(!Object.hasOwn(owner,'drawingPipeline'))owner=Object.getPrototypeOf(owner)
    const {get,set}=Object.getOwnPropertyDescriptor(owner,'drawingPipeline')
    Object.defineProperty(renderer,'drawingPipeline',{configurable:true,enumerable:true,get:()=>get.call(renderer),
      set(pipeline){set.call(renderer,pipeline);admit(pipeline,guests)}})
    admit(renderer.drawingPipeline,guests)
  }
  const one={root,guest,ready,tells}
  guests.add(one)
  return ()=>guests.delete(one)
}
// Those that take part in a picture of all of this scene.
const standsIn=(root,scene)=>{
  let at=root
  while(at&&at!==scene&&at.visible)at=at.parent
  return at===scene&&at.visible
}
export const partsOf=(renderer,scene)=>[...parties.get(renderer)??[]].filter(one=>standsIn(one.root,scene))
export const guestsReady=renderer=>Promise.all([...partyOf(renderer)].map(one=>one.ready))
// The next picture of this scene meets the objects that list(taken) names then,
// with all that hangs below them, and no others of the scene. Guests are asked as
// ever, taken(object) says what they leave out (taken.many of them), and culling,
// layers, levels of detail and the order of the draws stay Three's. The scene is not touched, so whatever adds to it meanwhile finds it
// as it is. Returns what ends this if no such picture came, or null where Three
// walks in another way.
const lists=new WeakMap()
export function visitOnly(renderer,scene,list){
  const pipeline=renderer.drawingPipeline,one={scene,list}
  if(typeof pipeline?.project!=='function')return null
  admit(pipeline,partyOf(renderer))
  lists.set(pipeline,one)
  return ()=>{if(lists.get(pipeline)===one)lists.delete(pipeline)}
}
// What an object has done right before or after it is drawn (onBeforeRender) can
// count on the picture it stands in. A function in here only picks what the camera
// sees, so the object may as well be drawn into another picture for the same eye.
export const inAnyPicture=new WeakSet()
// The next picture of this scene, or of objects that are compiled: change(list) is
// called with what Three has listed for it (RenderList, r187), before that is
// sorted. Returns what ends this if no such picture came.
const changes=new WeakMap()
export function onceListed(renderer,scene,change){
  const pipeline=renderer.drawingPipeline,one={scene,change}
  if(typeof pipeline?.project!=='function')return null
  admit(pipeline,partyOf(renderer))
  changes.set(pipeline,one)
  return ()=>{if(changes.get(pipeline)===one)changes.delete(pipeline)}
}
const admitted=new WeakSet(),NOTHING=Object.freeze([])
function admit(pipeline,guests){
  if(!pipeline||admitted.has(pipeline))return
  admitted.add(pipeline)
  const {begin,project,isCulled}=pipeline,{isCulled:usual,project:usualWalk}=StandardDrawingPipeline.prototype
  let here=[]
  pipeline.begin=function(...a){here=[];this.project=enter;return begin.apply(this,a)}
  pipeline.isCulled=function(object,camera){
    for(const one of here)if(one.without.has(object)){
      one.come()
      return true
    }
    return isCulled.call(this,object,camera)
  }
  // A scene that knows what in it can be drawn (scene/roll-call.js). Three meets
  // only that, one after the other, and of it only what no guest draws.
  function fromRoll(scene,camera,...rest){
    if(scene.visible===false)return
    rollOf(scene).drawn((o,whole)=>{
      for(const one of here)if(one.without.has(o)){
        if(o.layers.test(camera.layers))one.come()
        return
      }
      const {children}=o
      if(whole||!children.length)return project.call(this,o,camera,...rest)
      // What hangs below it comes by itself.
      o.children=NOTHING
      try{project.call(this,o,camera,...rest)}finally{o.children=children}
    })
  }
  // With the first object of a picture. The others go the usual way.
  function enter(object,camera,...rest){
    this.project=project
    const {renderer}=this,likes=[],overs=[]
    for(const {root,guest} of guests){
      if(!standsIn(root,object))continue
      const its=guest({camera,scene:object,seen:o=>!isCulled.call(this,o,camera),
        hides:isCulled===usual?null:o=>isCulled.call(this,o,camera)&&!usual.call(this,o,camera)})
      if(!its)continue
      let there=false
      here.push({without:its.without,come:()=>{
        if(there)return
        there=true
        for(const o of its.and)project.call(this,o,camera,...rest)
      }})
      if(its.like)likes.push(its.like)
      if(its.over)overs.push(its.over)
    }
    const only=lists.get(this)
    if(only?.scene===object){
      lists.delete(this)
      const taken=o=>{for(const one of here)if(one.without.has(o))return true;return false}
      taken.many=here.reduce((n,one)=>n+(one.without.size??0),0)
      if(object.visible)for(const o of only.list(taken))project.call(this,o,camera,...rest)
    }else if(project===usualWalk&&rollOf(object))fromRoll.call(this,object,camera,...rest)
    else project.call(this,object,camera,...rest)
    for(const one of here)one.come()
    here=[]
    const late=changes.get(this)
    if(late?.scene===object){changes.delete(this);late.change(rest[1])}
    for(const over of overs)over(rest[1])
    if(likes.length&&renderer.sortObjects&&renderer._opaqueSort)sortAs(rest[1],o=>{for(const like of likes){const as=o.userData.virtual&&like(o);if(as)return as}return null})
  }
}
// The next time that this list is sorted.
function sortAs(list,like){
  list.sort=function(opaque,transparent){
    delete this.sort
    const ours=new Map()
    for(const item of this.opaque){
      const as=like(item.object)
      if(as)ours.set(item,{...item,...as,id:as.object.id,renderOrder:as.object.renderOrder})
    }
    this.sort((a,b)=>opaque(ours.get(a)??a,ours.get(b)??b),transparent)
    const own=[...ours.keys()].sort((a,b)=>a.renderOrder-b.renderOrder||a.id-b.id)
    let k=0
    for(let i=0;i<this.opaque.length;i++)if(ours.has(this.opaque[i]))this.opaque[i]=own[k++]
  }
}
// What a material asks of the object it is on is asked of `of(object)` where
// there is one, for a draw that stands for an object of the game. `drawn` of the
// frame is the one that is drawn.
const speaking=new WeakSet()
export function speakFor(renderer,of){
  const nodes=renderer._nodes
  if(speaking.has(nodes))return
  speaking.add(nodes)
  const {getNodeFrame}=nodes
  nodes.getNodeFrame=function(renderer,scene,object,...rest){
    const frame=getNodeFrame.call(this,renderer,scene,object&&of(object)||object,...rest)
    frame.drawn=object
    return frame
  }
}

// What the game has for this object in each of these uniforms (onObjectUpdate), as
// one word: the same for another object that gets the same.
const wordOf=v=>v?.isTexture?v.uuid:Array.isArray(v)?v.map(wordOf).join():v?.elements?.join()??v?.toArray?.().join()??v
export function answersOf(renderer,{scene,camera,object,material},uniforms){
  const frame=renderer._nodes.getNodeFrame(renderer,scene,object,camera,material)
  let word
  for(const u of uniforms){
    u.update(frame)
    const its=wordOf(u.value)
    word=word===undefined?its:word+' and '+its
  }
  return word
}
// A draw that stands for several objects answers as `of(draw)` does, one of them.
const spoken=new WeakMap()
export function answerAs(uniform,of){
  if(spoken.get(uniform)===uniform.update)return
  const {update}=uniform
  uniform.update=function(frame){
    const {object}=frame,one=of(object)
    if(one)frame.object=one
    try{return update.call(this,frame)}finally{frame.object=object}
  }
  spoken.set(uniform,uniform.update)
}

// What a pass that says itself how an object is drawn (setRenderObjectFunction)
// would do with this one: a word for each draw, the same where the same is
// done to another object. Asked while nothing is being drawn yet.
const looksOf=m=>[m.type,m.name,m.side,m.transparent,m.opacity,m.color?.getHex(),m.emissive?.getHex(),...['colorNode','fragmentNode','outputNode'].map(k=>m[k]?.isUniformNode?JSON.stringify(m[k].value):!!m[k])].join()
export function drawnAs(renderer,scene,camera,object,geometry,material,group=null){
  const own=Object.getOwnPropertyDescriptor(renderer,'renderObject'),{_handleObjectFunction:handle}=renderer,said=[]
  const note=(o,m)=>{said.push(o!==object?'another':m===material?'as it is':looksOf(m))}
  renderer.renderObject=(o,s,c,g,m)=>note(o,m)
  // One that has kept Three's own function from before.
  renderer._handleObjectFunction=note
  try{renderer.getRenderObjectFunction()(object,scene,camera,geometry,material,group,renderer.lighting.getNode(scene),null,null)}
  catch(e){said.push(String(e))}
  finally{
    if(own)Object.defineProperty(renderer,'renderObject',own);else delete renderer.renderObject
    renderer._handleObjectFunction=handle
  }
  return said.join(' and ')
}

// What moves and turns the pictures that a node takes from a texture.
export const movedBy=texture=>texture.getBase()._matrixUniform

// All that a shader is made of when it is built from these nodes of a material
// on this object, each with the stage it belongs to: [stage, node]. That is
// Three's first stage (r187), which looks into functions and has every node say
// what stands for it. No shader comes of it. known(node): it is not looked into.
// What Three works out for each material by itself is not looked into either.
export function nodesBehind(renderer,{scene,camera,object,material},nodes,known){
  const builder=renderer.backend.createNodeBuilder(object,renderer)
  Object.assign(builder,{scene,camera,material})
  Object.assign(builder.context,{material,setupNormal:()=>vec3(0,0,1),setupClearcoatNormal:()=>vec3(0,0,1),setupPositionView:()=>vec3(0),setupModelViewProjection:()=>vec4(0),clipSpace:vec4(0)})
  // (A call of a function is not on Three's own list.)
  const {getNodeProperties}=builder,met=new Set()
  builder.getNodeProperties=function(node,...rest){
    const properties=getNodeProperties.call(this,node,...rest)
    if(known(node)){properties.initialized=true;met.add(node)}
    return properties
  }
  builder.setBuildStage('setup')
  try{
    for(const [stage,node] of nodes){
      builder.setShaderStage(stage)
      builder.addStack()
      node.build(builder)
      builder.removeStack()
    }
  }finally{
    if(builder.stacks.length)setCurrentStack(builder.stacks[0])
  }
  return [...new Set([...builder.nodes,...met])]
}

// What Three lends that one material of the object it draws, for as long as
// it does. The work beside the frames comes later and needs it once more.
//
// It also needs the scene to have that material in place of all others, as
// it has while it is drawn. Only then does Three ask what is lent (r187,
// `getCustomProgramCacheKey`). Of a material of its own it asks once and
// keeps the answer, so all shadows were taken for the first one's: a second
// kind of leaf was given the shader of the first, and each was put together
// once more, and some built, inside the frame that drew it first. And it
// keeps the draw under the object's own material as well.
const LENT=['positionNode','colorNode','depthNode','_alphaTest','alphaMap','displacementMap','displacementScale','displacementBias','transparent']
const lent=m=>LENT.map(key=>m[key])
const lend=(m,values)=>LENT.forEach((key,i)=>{m[key]=values[i]})

// Compile objects that are not in the scene yet for such a draw, between
// two frames and beside those that follow. Three works through them a piece
// at a time. After each piece it goes back to the target it saw at the very
// beginning, which is the one set here and not what the page has by then.
//
// One call at a time (inLine). It is over when Three has done its part, and
// says when the driver has: {ready, draws, pieces, ms}. The driver takes much
// longer, but can work on many at once, so the next call need not wait for it.
//
// What is made is the very draw that the frame looks for: for the same
// target, the same material and the same level. Also what is out of sight now
// will be looked at.
const pending=new WeakMap()
// change(list): may take from what Three has listed of them (onceListed).
export const compileFor=(renderer,into,objects,camera,scene,change=null)=>inLine(renderer,()=>compileNow(renderer,into,objects,camera,scene,change))
async function compileNow(renderer,{target,mrt,depth,stencil,level=0,override=null},objects,camera,scene,change){
  const begin=renderer._beginPreCompile,finish=renderer._finishPreCompile,queue=renderer._createObjectPipeline,held=[]
  const pipelines=renderer._pipelines,find=pipelines.getForRender,waits=[],count={draws:0,pieces:0,ms:0}
  const now=()=>pageOf(renderer),back=page=>turnTo(renderer,page),{frustumCulled}=objects
  const page=now(),flags=[renderer.depth,renderer.stencil],{overrideMaterial,background,backgroundNode}=scene
  // The first piece is begun before `compileAsync` returns, and is over later.
  let entered=true,from=0
  renderer._beginPreCompile=function(state){
    const item=state.item?.lent?state.item:null,was={page:entered?page:now(),level:this._callDepth}
    if(item){
      const {material,scene}=item
      Object.assign(was,{material,scene,lent:lent(material),override:entered?overrideMaterial:scene.overrideMaterial,source:this._currentSourceMaterial})
      lend(material,item.lent)
      scene.overrideMaterial=material
      this._currentSourceMaterial=item.source
    }
    held.push(was)
    this._callDepth=level-1
    from=performance.now()
    return begin.call(this,state)
  }
  renderer._finishPreCompile=function(){
    finish.call(this)
    count.pieces++;count.ms+=performance.now()-from
    const was=held.pop()
    this._callDepth=was.level
    if(was.material){
      lend(was.material,was.lent)
      was.scene.overrideMaterial=was.override
      this._currentSourceMaterial=was.source
    }
    back(was.page)
  }
  if(override)renderer._createObjectPipeline=function(object,material,...rest){
    queue.call(this,object,material,...rest)
    if(material.isShadowPassMaterial&&this._compilationPromises)Object.assign(this._compilationPromises.at(-1),{lent:lent(material),source:this._currentSourceMaterial})
  }
  pipelines.getForRender=function(draw,promises=null){
    if(!promises)return find.call(this,draw)
    const mine=[],pipeline=find.call(this,draw,mine)
    count.draws++
    if(mine.length)pending.set(pipeline,Promise.all(mine).then(()=>pending.delete(pipeline)))
    if(pending.has(pipeline))waits.push(pending.get(pipeline))
    return pipeline
  }
  try{
    let work
    const unchanged=change&&onceListed(renderer,objects,change)
    try{
      if(override)Object.assign(scene,{overrideMaterial:override,background:null,backgroundNode:null})
      back([target,0,0,mrt])
      if(target){renderer.depth=target.depthBuffer;renderer.stencil=target.stencilBuffer}else{renderer.depth=depth;renderer.stencil=stencil}
      objects.frustumCulled=false
      work=inTurn(renderer,()=>renderer.compileAsync(objects,camera,scene))
    }finally{
      entered=false
      objects.frustumCulled=frustumCulled
      unchanged?.()
      if(override)Object.assign(scene,{overrideMaterial,background,backgroundNode})
      ;[renderer.depth,renderer.stencil]=flags
      back(page)
    }
    await work
    return {...count,ready:Promise.all(waits)}
  }finally{
    delete renderer._beginPreCompile
    delete renderer._finishPreCompile
    delete renderer._createObjectPipeline
    delete pipelines.getForRender
  }
}

// A BatchedMesh as it is now, which Three r187 keeps to itself. things: by
// their numbers. places, tints: sixteen and four floats each,
// or null: it has been disposed of, or has no colours.
// sorted: a thing came, went, was hidden or is of another geometry. Three
// takes this mark away when it draws, and so does `seen`; `stir` sets it.
export function batchState(batch){
  const {_matricesTexture:m,_colorsTexture:c}=batch
  return {things:batch._instanceInfo,places:m?.image.data??null,tints:c?.image.data??null,
    matrices:m?m.id+'/'+m.version:'',colours:c?c.id+'/'+c.version:'',sorted:batch._visibilityChanged,
    seen(){batch._visibilityChanged=false},stir(){batch._visibilityChanged=true}}
}

// Let go of the vertices of a geometry on the card if nothing has been drawn
// with them since `calls`, a count of renderer.info.render. Should it be
// drawn again after all, Three brings them back by itself, also for a bundle
// that was recorded. Returns whether nothing of it is left.
export function freeVertices(renderer,geometry,calls){
  const {_attributes:held,_geometries:{attributeCall:last}}=renderer
  let free=true
  for(const a of [geometry.index,...Object.values(geometry.attributes)]){
    const of=a?.isInterleavedBufferAttribute?a.data:a
    if(!of||!held.has(of))continue
    // One that shaders read or write is not only vertices.
    if(of.isStorageBufferAttribute||of.isStorageInstancedBufferAttribute)continue
    if(last.get(of)>calls)free=false
    else held.delete(of)
  }
  return free
}

// Three remembers every draw it has ever made, one for each pass that an object
// was in: what is bound for it, a small buffer on the card, that its shader has a
// user. It lets go of that when the mesh is disposed of and not before. What is
// drawn in another way from now on can be a thousand objects. `spent(geometry)`
// asks for all records of what is drawn with it to go, once its vertices have
// gone (freeVertices). `step` does some of that: it looks at so many of the
// records at a time, and drops so many of them. Should Three draw one of them
// again after all, it makes it anew.
export function drawRecords(renderer){
  const {_attributes:held}=renderer,left=new Set()
  let at=null,round=null
  const vertices=({attributes:{position:p}})=>p?.isInterleavedBufferAttribute?p.data:p
  return {
    spent(geometry){left.add(geometry)},
    step(looked=1000,dropped=40){
      if(!at){
        if(!left.size)return
        // What is asked for on the way is looked for in the next round.
        round=new Set(left);left.clear()
        at=renderer._objects._renderObjects.values()
      }
      while(looked--&&dropped){
        const {value:draw,done}=at.next()
        if(done){at=round=null;return}
        if(!round.has(draw.geometry)||held.has(vertices(draw.geometry)))continue
        draw.dispose();dropped--
      }
    }
  }
}

// Hold the next animation request until the queue has room.
export function animationContext(renderer){
  return renderer._animation
}

// A nested colour pass owns its clear, depth and colour bindings.
// Restore even a cube face or a mip view on failure.
export function colourPass(renderer,draw){
  const clear=renderer.autoClear,target=renderer.getRenderTarget(),mrt=renderer.getMRT()
  const face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel()
  try{
    renderer.setMRT(null)
    renderer.autoClear=true
    return draw()
  }finally{
    renderer.autoClear=clear
    renderer.setRenderTarget(target,face,level)
    renderer.setMRT(mrt)
  }
}

// Stop the pass that is being drawn, let `work` record something that reads
// what has been drawn so far, and go on with it. work(encoder,context) gets
// Three's own encoder, so all of it stays in order. This is what Three does
// to copy a framebuffer. Call it from a mesh's onBeforeRender.
//
// between: called after that. It may draw and compute with the renderer like
// anywhere else. Three gives each of its passes an encoder of its own and
// hands it over at once, so what has been recorded so far goes off before.
//
// A pause costs the card time of its own. `atNextPause` is for work that would like
// to see what has been drawn but can do without: it is done when somebody else
// stops this pass, and not at all if nobody does. One piece for each owner.
const resting=new WeakMap()
export function atNextPause(renderer,owner,work){
  const context=renderer._currentRenderContext
  if(!context)return
  if(!resting.has(context))resting.set(context,new Map())
  resting.get(context).set(owner,work)
}
export function pausePass(renderer,work,between=null){
  const {backend}=renderer,context=renderer._currentRenderContext,state=context&&backend.get(context)
  const {encoder,descriptor,currentPass}=state??{}
  if(!encoder||!descriptor||!currentPass||context.sampleCount>1)throw Error('No single-sampled pass is being drawn')
  currentPass.end()
  try{
    work(encoder,context)
    const guests=resting.get(context)
    if(guests){
      resting.delete(context)
      for(const guest of guests.values())guest(encoder,context)
    }
    if(between){
      backend.device.queue.submit([encoder.finish()])
      state.encoder=backend.device.createCommandEncoder({label:encoder.label})
      between()
    }
  }finally{
    const {depthStencilAttachment:depth,timestampWrites:times,colorAttachments}=descriptor
    state.currentPass=state.encoder.beginRenderPass({...descriptor,
      colorAttachments:colorAttachments.map(c=>({...c,loadOp:'load'})),
      ...(depth&&{depthStencilAttachment:{...depth,...(depth.depthLoadOp&&{depthLoadOp:'load'}),...(depth.stencilLoadOp&&{stencilLoadOp:'load'})}}),
      // The time of the pass still counts from its first beginning.
      ...(times&&{timestampWrites:{querySet:times.querySet,endOfPassWriteIndex:times.endOfPassWriteIndex}})})
    // A new pass has no pipeline, bindings, viewport or stencil value yet.
    backend._resetRenderContextData(state)
    if(context.viewport)backend.updateViewport(context)
    if(context.scissor)backend.updateScissor(context)
  }
}

// More draws for one object, straight after Three's own and with all that it
// has bound for it (r187, WebGPUBackend._draw). Call expectDraw from the
// object's onBeforeRender and drawMore from its onAfterRender. Three leaves a
// draw out while its pipeline is not ready, and then these stay out as well.
// draws: five numbers each, how many indices, how many instances, the first
// index, what is added to every index, and the first instance.
const drawing=renderer=>{
  const context=renderer._currentRenderContext
  return context?renderer.backend.get(context):null
}
export function expectDraw(renderer){
  const state=drawing(renderer),pass=state?.currentPass
  if(!pass||!state.currentSets)return
  state.currentSets.index=null
  // A geometry with nothing of its own to draw is still bound by an empty
  // draw, which browsers warn of. It stays out.
  if(!Object.hasOwn(pass,'drawIndexed')){
    const {drawIndexed}=pass
    pass.drawIndexed=function(count,...rest){if(count)drawIndexed.call(this,count,...rest)}
  }
}
export function drawMore(renderer,object,draws){
  const state=drawing(renderer),{index}=object.geometry
  if(!index||state?.currentSets?.index!==index||!state.currentPass)return 0
  const pass=state.currentPass,{info}=renderer
  for(let i=0;i<draws.length;i+=5){
    pass.drawIndexed(draws[i],draws[i+1],draws[i+2],draws[i+3],draws[i+4])
    info.update(object,draws[i],draws[i+1])
  }
  return draws.length/5
}

// A place in the order of what is drawn: `work` is called as the onBeforeRender of
// a mesh is, when a pass comes to it, and nothing is drawn there. (quick-draws.js
// knows it. Without that Three makes a small shader for it, once, and would say in the
// console that it has no corners if it had none.)
let nowhere=null
export function placeInOrder(renderOrder,work){
  nowhere??={geometry:new BufferGeometry().setAttribute('position',new BufferAttribute(new Float32Array(3),3)),material:new MeshBasicNodeMaterial()}
  const place=new Mesh(nowhere.geometry,nowhere.material)
  return Object.assign(place,{count:0,isPlaceInOrder:true,renderOrder,frustumCulled:false,onBeforeRender:work,raycast(){}})
}

// Draw some things a second time in the same pass, each with other numbers than the
// first time. Nothing about them is asked again: they have just been drawn, so all
// they need is there, and it only has to be bound once more. Three takes some ten
// microseconds for a draw, this one or two.
//   const again=drawsAgain(renderer,wants)   // before the first of them
//   again(indirect,at)                       // later in the pass, also after pausePass
// wants(object): is it one of them. at(object): where its numbers are in `indirect`, in
// bytes. What Three has left out, for its shader is not ready, stays out here too.
// Without numbers it only ends.
export function drawsAgain(renderer,wants){
  const {backend,_currentRenderContext:context}=renderer,own=Object.hasOwn(backend,'draw'),{draw}=backend,made=[]
  const heard=backend.draw=function(what,info){
    if(what.context===context&&wants(what.object))made.push(what)
    return draw.call(this,what,info)
  }
  return (indirect,at)=>{
    // (Whoever has come between since goes on hearing of all draws.)
    if(backend.draw===heard){if(own)backend.draw=draw;else delete backend.draw}
    if(indirect)for(const what of made){
      const {geometry}=what,{indirect:was,indirectOffset}=geometry
      Object.assign(geometry,{indirect,indirectOffset:at(what.object)})
      try{draw.call(backend,what,renderer.info)}finally{Object.assign(geometry,{indirect:was,indirectOffset})}
    }
    made.length=0
  }
}

// Three advances frame-scoped nodes on its animation tick. Two manual
// submissions in the same tick would otherwise reuse the first pass,
// including any shadows it rendered. Leave fresh ticks untouched.
// Three's compileAsync moves the number on as well, for its own use, and
// `info` does not hear of it: two pictures would have the same number there.
const submitted=new WeakMap()

// Animation ticks can pass without a world draw, for example while
// waiting for a queue slot or an offline readback. Outside world
// submissions retain Three's normal consecutive-frame convention.
export function previousNodeFrameId(frame){
  const draws=submitted.get(frame)
  return draws&&draws.current===frame.frameId?draws.previous:frame.frameId-1
}

export function beginNodeFrame(renderer,clock){
  const frame=renderer._nodes?.nodeFrame
  if(!frame?.update)return
  // r187 starts this clock synchronously on the first render or
  // compute. Do it before recording the id or supplying fixed time.
  // Otherwise the first two manual renders can share one node frame.
  animationContext(renderer)?.start?.()
  let draws=submitted.get(frame)
  if(!draws){
    draws={current:frame.frameId-1,previous:null}
    submitted.set(frame,draws)
  }
  if(draws.current===frame.frameId||renderer.info.frame!==frame.frameId){
    if(renderer.info.autoReset)renderer.info.reset()
    frame.update()
    renderer.info.frame=frame.frameId
  }
  draws.previous=draws.current
  draws.current=frame.frameId
  if(clock){
    // Shader time belongs to this draw too. Keep the browser's frame
    // id for resources, and put its clock back for other users.
    const {time,deltaTime}=frame
    frame.time=clock.time
    frame.deltaTime=clock.delta
    return ()=>{frame.time=time;frame.deltaTime=deltaTime}
  }
}

// The renderer is initialized before the frame. Three r187 takes both
// the workgroup count and the final partial group's bounds check from
// node.count. Its explicit dispatch argument is only for computeKernel.
// Restore caller-owned nodes even if pipeline creation fails.
const capacities=new WeakMap()
export function computeCapacity(node){
  return capacities.get(node)??node?.count
}

export function computeCount(renderer,node,count){
  const previous=node.count
  const capacity=computeCapacity(node)
  const size=count??capacity
  if(size===previous)return renderer.compute(node)
  // onInit may register another pass for this node while submitting.
  const nested=capacities.has(node)
  capacities.set(node,capacity)
  try{
    node.count=size
    return renderer.compute(node)
  }finally{
    node.count=previous
    if(!nested)capacities.delete(node)
  }
}

// r187 normally attaches extra outputs in NodeMaterial.setup. A custom
// fragmentNode takes a different branch that only writes colour. Complete
// that branch after fog and premultiplication, before the builder compiles
// the fragment stack. Limit this to our passes and their own builders.
const fragmentLayouts=new WeakMap()
export function fragmentLayout(pass,complete,target){
  fragmentLayouts.set(pass,{complete,target})
  return pass
}

function customFragments(renderer){
  const debug=renderer.debug
  if(!debug)return
  const previous=debug.onNodeBuilderCreated
  function created(builder,object){
    previous?.(builder,object)
    const pass=renderer.getMRT(),layout=fragmentLayouts.get(pass)
    if(!layout||!object?.material?.fragmentNode)return
    const {complete,target}=layout
    // Nested draws such as PMREM keep the outer MRT set in r187.
    // Only extend a fragment when the active target actually has
    // one of the extra named attachments. A cube face is colour only.
    const textures=renderer.getRenderTarget()?.textures
    if(target?renderer.getRenderTarget()!==target:
      !textures||textures.length<2||!textures.some(t=>t.name!=='output'&&pass.has(t.name)))return
    const add=builder.addFlow
    builder.addFlow=function(stage,stack){
      if(stage==='fragment'&&stack.outputNode&&this.material.fragmentNode)
        stack.outputNode=complete(stack.outputNode,this.material)
      return add.call(this,stage,stack)
    }
  }
  debug.onNodeBuilderCreated=created
  return ()=>{
    if(debug.onNodeBuilderCreated===created)debug.onNodeBuilderCreated=previous
  }
}

// The same material can render to several output layouts on one device.
// Include the actual graph so a rebuilt pass binds its own projection
// uniforms. Other renderers keep their own keys.
const attachments=new WeakMap()
export function separateAttachments(renderer){
  const nodes=renderer._nodes
  if(!nodes?.getCacheKey)return
  if(!attachments.has(nodes)){
    const original=nodes.getCacheKey
    function key(...args){
      const base=original.apply(this,args),pass=renderer.getMRT()
      return pass?base+Math.imul(pass.id+1,0x9e3779b1):base
    }
    nodes.getCacheKey=key
    attachments.set(nodes,{key,original,users:0,restore:customFragments(renderer)})
  }
  const hook=attachments.get(nodes)
  hook.users++
  let active=true
  return ()=>{
    if(!active)return
    active=false
    if(--hook.users===0){
      if(nodes.getCacheKey===hook.key)nodes.getCacheKey=hook.original
      hook.restore?.()
      attachments.delete(nodes)
    }
  }
}

// Three allocates and registers the real storage, including mip levels.
// A caller will populate it in slices before publishing the texture.
// Keep the adapter change synchronous and scoped to this texture only.
export function reserveTexture(renderer,texture){
  const backend=renderer.backend,generate=backend.generateMipmaps
  const ready=texture.source.dataReady
  texture.source.dataReady=false
  backend.generateMipmaps=function(other,...args){
    if(other!==texture)return generate.call(this,other,...args)
  }
  try{
    renderer.initTexture(texture)
    return backend.get(texture).texture
  }finally{
    backend.generateMipmaps=generate
    texture.source.dataReady=ready
  }
}
