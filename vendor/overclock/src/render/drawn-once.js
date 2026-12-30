import {CubeRenderTarget,PMREMGenerator,RTTNode,ShadowNode} from "../../three/build/three.webgpu.js"

// A covered visit asks for the shaders of a picture and draws nothing
// (prepare.js). Some pictures three makes only once, when they are first
// needed, and then keeps: of a flat sky the cube behind everything and the
// environment that lights it. If they are not drawn in that visit they stay
// black for good. So they are, with shaders made at once: nothing else of the
// picture needs those.
// A shadow or a graph's picture that is only made anew when somebody asks for
// it has nothing to show yet either. It is asked for once more afterwards.
const makers=[[PMREMGenerator,'_fromTexture'],[CubeRenderTarget,'fromEquirectangularTexture']]
const asked=[[ShadowNode,node=>node.shadow],[RTTNode,node=>node,'textureNeedsUpdate']]

// During `visit` the backend leaves out all draws. `drawn` puts its own ways
// back for as long as a function runs.
export function keepDrawnOnce(drawn,visit){
  const undo=[],again=[]
  const replace=(kind,name,make)=>{
    const {prototype}=kind,was=prototype[name],own=Object.hasOwn(prototype,name)
    if(!was)throw Error('Three no longer has '+kind.name+'.'+name)
    prototype[name]=make(was)
    undo.push(()=>{if(own)prototype[name]=was;else delete prototype[name]})
  }
  for(const [kind,name] of makers)replace(kind,name,was=>function(...a){return drawn(()=>was.apply(this,a))})
  for(const [kind,of,flag='needsUpdate'] of asked)replace(kind,'updateBefore',was=>function(frame){
    const what=of(this)
    if(!what.autoUpdate&&what[flag])again.push(()=>{what[flag]=true})
    return was.call(this,frame)
  })
  try{return visit()}finally{
    for(const back of undo.reverse())back()
    for(const ask of again)ask()
  }
}
