// The ground one sees gives way where a breach goes through it (floods.js), so
// that the water runs through a gap and not through a hill.
//
//   water.land(mesh)      a mesh of the ground, or an Object3D with some in it
//
// Ground that is handed to createWater as meshes does this by itself. Only
// breaches: what a wall looks like is the game's affair. Vertices are moved, no
// new ones are made, so a gap comes out as fine as the mesh is; and a landscape
// that a game draws from a height map of its own has to be lowered there by the
// game: `water.dug((box, change) => ...)` is called a few times a second while
// a breach is made or filled, with the corners [x0, z0, x1, z1] of what changed
// and change(x, z, y): how high the ground stands now that stood at y before.
// The light of a world hears of it in this way (render/world.js).
import {Matrix4,Vector3,Box3} from "../../three/build/three.webgpu.js"
import {shaped,boxOf} from './flood-sim.js'

// Slopes are looked at over so many metres; vertices closer in the list than
// this go to the graphics card in one piece.
const NEAR=.12,APART=24
// Seconds between two calls to those who listen.
const TELL=.25

export function landMeshes(floods){
  const meshes=new Map(),v=new Vector3(),n=new Vector3(),box=new Box3(),ears=new Set()
  let stamp='',told='',next=-Infinity,boxes=new Map()

  // What a breach can move of a mesh, and how it stood before.
  function gather(q,e){
    const {mesh}=q,g=mesh.geometry,p=g.attributes.position,normal=g.attributes.normal,[x0,z0,x1,z1]=boxOf(e)
    q.done.add(e.id)
    if(!q.bounds){g.boundingBox??g.computeBoundingBox();q.bounds=g.boundingBox.clone()}
    box.copy(q.bounds).applyMatrix4(mesh.matrixWorld)
    if(box.min.x>x1||box.max.x<x0||box.min.z>z1||box.max.z<z0)return
    for(let i=0;i<p.count;i++){
      if(q.moved.has(i))continue
      v.fromBufferAttribute(p,i);const a=[v.x,v.y,v.z];v.applyMatrix4(mesh.matrixWorld)
      if(!(v.x>x0&&v.x<x1&&v.z>z0&&v.z<z1))continue
      if(normal)n.fromBufferAttribute(normal,i).transformDirection(q.turn)
      else n.set(0,1,0)
      // (A face that stands upright keeps the way it looks.)
      q.moved.set(i,{a,x:v.x,y:v.y,z:v.z,sx:n.y>.05?-n.x/n.y:null,sz:n.y>.05?-n.z/n.y:null})
    }
  }
  function dig(mesh,q,shapes){
    mesh.updateWorldMatrix(true,false)
    const g=mesh.geometry,p=g.attributes.position,normal=g.attributes.normal,back=new Matrix4().copy(mesh.matrixWorld).invert()
    q.turn=back.clone().transpose()
    for(const {e} of shapes)if(!q.done.has(e.id))gather(q,e)
    if(!q.moved.size)return
    const at=height(shapes)
    const up=new Vector3(...back.elements.slice(4,7)),turn=mesh.matrixWorld.clone().transpose()
    const runs=[];let last=-Infinity
    for(const i of [...q.moved.keys()].sort((a,b)=>a-b)){
      const o=q.moved.get(i),y=at(o.y,o.x,o.z),d=y-o.y
      p.setXYZ(i,o.a[0]+up.x*d,o.a[1]+up.y*d,o.a[2]+up.z*d)
      if(normal&&o.sx!==null){
        const e=NEAR,sx=(at(o.y+o.sx*e,o.x+e,o.z)-at(o.y-o.sx*e,o.x-e,o.z))/(2*e),sz=(at(o.y+o.sz*e,o.x,o.z+e)-at(o.y-o.sz*e,o.x,o.z-e))/(2*e)
        n.set(-sx,1,-sz).transformDirection(turn);normal.setXYZ(i,n.x,n.y,n.z)
      }
      if(i-last>APART)runs.push([i,i]);else runs.at(-1)[1]=i
      last=i
    }
    for(const a of normal?[p,normal]:[p]){
      const buffer=a.isInterleavedBufferAttribute?a.data:a,size=a.isInterleavedBufferAttribute?a.data.stride:a.itemSize
      for(const [from,to] of runs)buffer.addUpdateRange(from*size,(to-from+1)*size)
      buffer.needsUpdate=true
    }
  }
  const height=shapes=>(y,x,z)=>{const y0=y;for(const {e,done} of shapes)y=shaped(e,y,x,z,done,y0);return y}
  function tell(now,shapes,time){
    if(now===told||time<next&&time>next-2*TELL)return
    const at=height(shapes),is=new Map(shapes.map(({e})=>[e.id,boxOf(e)]))
    for(const b of new Map([...boxes,...is]).values())for(const hear of ears)hear(b,(x,z,y)=>at(y,x,z))
    told=now;boxes=is;next=time+TELL
  }
  return {
    get count(){return meshes.size},
    // hear(box, change): whoever has a picture of the ground of his own.
    dug(hear){ears.add(hear);told='';return ()=>ears.delete(hear)},
    add(o){
      o.traverse(m=>{if(m.isMesh&&!m.isInstancedMesh&&!m.isSkinnedMesh&&m.geometry?.attributes.position&&!meshes.has(m))meshes.set(m,{mesh:m,moved:new Map(),done:new Set(),bounds:null,turn:null})})
      stamp=''
    },
    remove(o){o.traverse(m=>meshes.delete(m))},
    // Each frame; costs nothing while no breach is being made or filled.
    update(time){
      if(!meshes.size&&!ears.size)return false
      const shapes=floods.shapes(time,true).filter(({e})=>e.type==='breach'),now=shapes.map(({e,done})=>e.id+':'+done.toFixed(4)).join()
      if(ears.size)tell(now,shapes,time)
      if(now===stamp)return false
      stamp=now
      for(const [m,q] of meshes)dig(m,q,shapes)
      return true
    }
  }
}
