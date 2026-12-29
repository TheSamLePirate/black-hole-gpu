// Who is in a scene, where each of them stands, and what has moved since the
// last picture.
//
// Three goes through all of a scene for every picture, once to multiply the
// matrices of everything and once more to find what is to be drawn. Most of a
// scene stands still, and most of what is in one with characters are bones, of
// which nothing is drawn. Each object lies somewhere else in main memory in a
// dozen pieces, and to fetch those is what takes the time.
//
// Here the scene is kept in a few long rows of numbers, one behind the other:
// what each matrix was made of, the matrix, and who hangs on whom. `call()`
// stands in for `scene.updateMatrixWorld()` and leaves every object as that
// would. It looks at each once, works out and writes only what is not what it
// was, and knows then what has moved and what there is to draw, so that nobody
// has to go through the scene again to find that out.
//
//   attend(scene)   from now on this scene is brought up to date so, until
//                   everyone who asked for that has called dispose(). Returns its
//                   roll call, or null for a scene with a way of its own
//   rollOf(scene)   its roll call, or null
//
//   call(force)     in place of scene.updateMatrixWorld(force)
//   turn            how many calls there have been
//   at(object)      its row, or -1
//   list            who each row belongs to. It can go to another later
//   stores, ats     where its matrix in the world is: in stores[row], from the number
//                   ats[row] on
//   moved           for each row the call in which that last became another one
//   drawn(each)     what of the scene Three has to look at for a picture, in the
//                   order in which it would come to it. each(object,whole):
//                   whole, if what hangs below is for Three to look through too.
//                   It returns true to be told nothing of what hangs below
//   edition         another number whenever one of the bones has another row
//   after(o,done)   from now on done(held) is called in every call as soon as all that
//                   is below this object is where it is now. What is worked out from
//                   those matrices is best worked out then, while they are still in the
//                   processor's own memory. held: the rows of the bones among them of
//                   which somebody may have the list, and write into it, or null.
//                   Returns what ends that
//   within(o,rows)  are all of these below it, or it itself?
//   watch()         a Set that everything is put into from now on that can be drawn
//                   and has come, gone, moved, or is not what it was: visible with
//                   all it hangs on, in a group that Three draws as a whole, its
//                   shape, material, shadows, order, layers and what is told when
//                   it is drawn. Whoever asked for it empties it, and gives it
//                   back with unwatch(set)
//
// What has a rule of its own for its matrices (a camera, a helper, a class of
// the game's) is asked to do it itself, with all that hangs on it.
//
// Who hangs on whom is known from what Three tells when something is added or
// removed. A list of children that somebody changes by hand is found by its
// length, or within sixteen calls if that stays the same, and so is a matrix
// that somebody writes although it is made from a place, a turn and a size.
//
// Bones that stand in rows of their own (limbs.js) are not touched here: a character is
// nearly all bones, and what is in their rows is all that counts. The row also says when
// one of them is not to be made by itself any more; from then on it is looked at as
// everything else is. What a row cannot know (a list of children changed by hand, another
// vector in the place of its own) is found at once if something that can be drawn hangs on
// it, and within sixty-four calls if not.
import * as T from "../../three/build/three.webgpu.js"
import {limbOf,keptOf,letGo,FRESH,STATE,HELD,OWN,GIVEN,OFF,CAME,ASKED,WORLD as ITS} from './limbs.js'

const {updateMatrixWorld:usual,updateMatrix:plain}=T.Object3D.prototype,{updateMatrixWorld:skinned}=T.SkinnedMesh.prototype
// LEFT: Three left its matrix as it was although something about it was new.
const AUTO=1,WORLD=2,PIVOT=4,LEFT=64,NEW=128
// What it looks like, in one number.
const {onBeforeRender,onAfterRender,onBeforeShadow,onAfterShadow}=T.Object3D.prototype
const lookOf=o=>(o.castShadow?1:0)|(o.receiveShadow?2:0)|(o.renderOrder!==0?4:0)|(o.layers.mask!==1?8:0)|(o.count===0?16:o.count>1?32:0)|(o.occlusionTest?64:0)
  |(o.onBeforeRender!==onBeforeRender?128:0)|(o.onAfterRender!==onAfterRender?256:0)|(o.onBeforeShadow!==onBeforeShadow?512:0)|(o.onAfterShadow!==onAfterShadow?1024:0)
const DRAWS=1,WHOLE=2,GROUP=4,SKIN=8
const kindOf=o=>(o.isMesh||o.isLine||o.isPoints||o.isSprite||o.isLight?DRAWS:0)|(o.isLOD||o.isBundleGroup||o.isClippingGroup?WHOLE:o.isGroup?GROUP:0)|(o.isSkinnedMesh?SKIN:0)
const SLICES=16,LIMB_SLICES=64

// heard(parent,child,added): told of every object that is added to another or
// taken from it, anywhere, at once.
const listeners=new Set()
let listening=false
export function onKin(heard){
  if(!listening){
    listening=true
    const {dispatchEvent}=T.Object3D.prototype
    T.Object3D.prototype.dispatchEvent=function(event){
      const added=event.type==='childadded'
      if(added||event.type==='childremoved')for(const heard of listeners)heard(this,event.child,added)
      return dispatchEvent.call(this,event)
    }
  }
  listeners.add(heard)
  return ()=>listeners.delete(heard)
}

const rolls=new WeakMap()
export const rollOf=scene=>rolls.get(scene)??null
export function attend(scene){
  const known=rolls.get(scene)
  if(known){known.users++;return known}
  if(scene.updateMatrixWorld!==usual)return null
  const roll=rollCall(scene),{dispose}=roll,call=force=>roll.call(force)
  Object.defineProperty(scene,'updateMatrixWorld',{configurable:true,writable:true,value:call})
  rolls.set(scene,roll)
  roll.users=1
  roll.dispose=()=>{
    if(--roll.users)return
    dispose()
    rolls.delete(scene)
    if(scene.updateMatrixWorld===call)delete scene.updateMatrixWorld
  }
  return roll
}

export function rollCall(scene){
  let room=0,used=0,turn=0,count=0,few=0,late=true,edition=0
  // By row. A row that is given back is used again.
  // limb: it is a bone in a row of its own. bears: something hangs on it that can be
  // drawn, however far below.
  let from,world,moved,state,kind,forced,seen,look,up,first,next,many,ats,limb,bears
  // In the order of the tree: the row at each place and where what is below it
  // ends, and the same for those on the way to something that can be drawn. And at
  // which place each row is.
  let order,end,some,past,placed
  // Who is to be told when what is below something is done, in the order in which that
  // comes, and how many have been told in this call. inHand: the rows of the bones so far
  // bone of which somebody may have the matrix.
  const waiting=new Set()
  let ends=[],told=0,inHand=[]
  const list=[],places=[],turns=[],sizes=[],own=[],ours=[],paints=[],shapes=[],stores=[],watchers=[],spare=[],skins=[],rows=new Map(),changed=new Set()
  function grow(){
    room=Math.max(64,room*2)
    const more=(Kind,old,each=1)=>{const now=new Kind(room*each);if(old)now.set(old);return now}
    const was=world
    from=more(Float64Array,from,16);world=more(Float64Array,world,16);moved=more(Float64Array,moved)
    for(let r=0;r<stores.length;r++)if(stores[r]===was)stores[r]=world
    state=more(Uint8Array,state);kind=more(Uint8Array,kind);forced=more(Uint8Array,forced)
    seen=more(Uint8Array,seen);look=more(Uint16Array,look)
    up=more(Int32Array,up);first=more(Int32Array,first);next=more(Int32Array,next);many=more(Int32Array,many)
    ats=more(Int32Array,ats);limb=more(Uint8Array,limb);bears=more(Uint8Array,bears)
    order=more(Int32Array,order);end=more(Int32Array,end);some=more(Int32Array,some);past=more(Int32Array,past);placed=more(Int32Array,placed)
  }
  function enter(o,parent){
    const r=spare.length?spare.pop():used++
    if(r>=room)grow()
    list[r]=o;places[r]=o.position;turns[r]=o.quaternion;sizes[r]=o.scale;own[r]=o.matrix
    up[r]=parent;first[r]=next[r]=-1;many[r]=0;moved[r]=turn
    kind[r]=kindOf(o);state[r]=NEW;seen[r]=look[r]=bears[r]=0;paints[r]=shapes[r]=null
    world.fill(NaN,r*16,r*16+16)
    const row=limbRow(o)
    if(row){
      raise(r,o,row)
      row.rows[row.at+STATE]|=CAME
    }else{
      limb[r]=0
      ours[r]=o.matrix.elements
      stores[r]=world;ats[r]=r*16
    }
    rows.set(o,r)
    if(o.isBone)edition++
    if(kind[r]&DRAWS)stir(o)
    if(o.children.length)meet(r)
    return r
  }
  // A bone with a row of its own, and nothing out of the ordinary with it. (One may be
  // of a class of the game's.)
  function limbRow(o){
    if(o.isBone!==true||o.updateMatrixWorld!==usual||o.updateMatrix!==plain)return null
    const row=limbOf(o)
    return row!==null&&(row.rows[row.at+STATE]&OFF)===0?row:null
  }
  // From now on that row is all that is looked at,
  function raise(r,o,{rows,at}){
    limb[r]=forced[r]=1
    edition++
    ours[r]=o.matrixWorld
    stores[r]=rows;ats[r]=at+ITS
    rows[at+FRESH]=1
  }
  // or the bone itself again. (What the last call left is there or, if somebody could
  // write there since, in `world`. If that is not known, it has moved.)
  function lower(r,o){
    const d=stores[r],at=ats[r],w=r*16,is=d[at-ITS+STATE]
    if((is&CAME)!==0)world.fill(NaN,w,w+16)
    else if((is&HELD)===0)for(let i=0;i<16;i++)world[w+i]=d[at+i]
    d[at-ITS+STATE]=is&~CAME
    limb[r]=0
    edition++
    places[r]=o.position;turns[r]=o.quaternion;sizes[r]=o.scale;own[r]=o.matrix
    ours[r]=o.matrix.elements
    stores[r]=world;ats[r]=w
    state[r]=NEW
  }
  function stir(o){for(const set of watchers)set.add(o)}
  function leave(r){
    if(kind[r]&DRAWS)stir(list[r])
    for(let c=first[r];c>=0;){const after=next[c];leave(c);c=after}
    if(list[r].isBone)edition++
    if(rows.get(list[r])===r)rows.delete(list[r])
    list[r]=places[r]=turns[r]=sizes[r]=own[r]=ours[r]=paints[r]=shapes[r]=stores[r]=null
    spare.push(r)
  }
  // Its children are those it has now. Of those that stay all is known.
  function meet(r){
    const {children}=list[r],before=new Map()
    for(let c=first[r];c>=0;c=next[c])before.set(list[c],c)
    let last=-1
    for(const o of children){
      const known=before.get(o),c=known??enter(o,r)
      before.delete(o)
      if(last<0)first[r]=c;else next[last]=c
      last=c
    }
    if(last<0)first[r]=-1;else next[last]=-1
    many[r]=children.length
    for(const c of before.values())leave(c)
    late=true
  }
  const met=(r,children)=>{
    let c=first[r]
    for(let i=0;i<children.length;i++,c=next[c])if(c<0||list[c]!==children[i])return false
    return c<0
  }
  function arrange(){
    late=false
    count=few=skins.length=0
    let more=false
    const down=r=>{
      const at=count++
      order[at]=r;placed[r]=at
      if(kind[r]&SKIN)skins.push(r)
      for(let c=first[r];c>=0;c=next[c])down(c)
      end[at]=count
    }
    const sift=at=>{
      const mine=few++,r=order[at]
      some[mine]=r
      let any=(kind[r]&(DRAWS|WHOLE))!==0
      for(let c=at+1;c<end[at];c=end[c])if(sift(c))any=true
      if(!any)bears[r]=0
      else if(bears[r]===0&&limb[r]!==0){bears[r]=2;more=true}
      if(any)past[mine]=few
      else few=mine
      return any
    }
    down(0)
    sift(0)
    // Nobody has looked whether these are visible while nothing hung on them.
    if(more)for(let k=0;k<few;k++){
      const r=some[k]
      if(bears[r]===2){bears[r]=1;regard(r,list[r],up[r])}
    }
    appoint()
  }
  function appoint(){
    ends=[];told=0
    if(!waiting.size)return
    for(const one of waiting){
      const r=rows.get(one.object)
      if(r!==undefined){one.from=placed[r];one.to=end[one.from];ends.push(one)}
    }
    ends.sort((a,b)=>a.to-b.to)
    // (In the middle of a call, if somebody has changed the order past Three.)
    if(inHand.length>1)inHand.sort((a,b)=>placed[a]-placed[b])
  }
  // Everything before this place is done.
  function tell(k){
    while(told<ends.length&&ends[told].to<=k){
      const one=ends[told++]
      if(one.turn===turn)continue
      one.turn=turn
      let i=inHand.length
      while(i>0&&placed[inHand[i-1]]>=one.from)i--
      one.done(i<inHand.length?inHand.slice(i):null)
    }
  }
  // What Three has told since the last time.
  function settle(){
    if(changed.size){
      for(const o of changed){const r=rows.get(o);if(r!==undefined)meet(r)}
      changed.clear()
    }
    if(late)arrange()
  }
  const forget=onKin(parent=>{if(rows.has(parent))changed.add(parent)})

  // Is it what it was, for whoever draws it?
  function regard(r,o,p){
    const sees=(o.visible&&(p<0||(seen[p]&1)===1)?1:0)|(p>=0&&(seen[p]&2)!==0||(kind[r]&WHOLE)!==0||(kind[r]&GROUP)!==0&&o.renderOrder!==0?2:0)
    let other=sees!==seen[r]
    seen[r]=sees
    if(!(kind[r]&DRAWS))return
    const now=lookOf(o)
    if(now!==look[r]){look[r]=now;other=true}
    if(o.material!==paints[r]){paints[r]=o.material;other=true}
    if(o.geometry!==shapes[r]){shapes[r]=o.geometry;other=true}
    if(other||moved[r]===turn)stir(o)
  }
  // Somebody else has made it: is it where it was?
  function read(r,e){
    const w=r*16
    if(e[0]===world[w]&&e[1]===world[w+1]&&e[2]===world[w+2]&&e[3]===world[w+3]&&e[4]===world[w+4]&&e[5]===world[w+5]&&e[6]===world[w+6]&&e[7]===world[w+7]
      &&e[8]===world[w+8]&&e[9]===world[w+9]&&e[10]===world[w+10]&&e[11]===world[w+11]&&e[12]===world[w+12]&&e[13]===world[w+13]&&e[14]===world[w+14]&&e[15]===world[w+15])return false
    for(let i=0;i<16;i++)world[w+i]=e[i]
    moved[r]=turn
    return true
  }
  // It does it itself, for all that hangs on it. Returns the place after that.
  function aside(k,force){
    const r=order[k],o=list[r]
    if(k)o.updateMatrixWorld(force);else usual.call(o,force)
    for(let j=k;j<end[k];j++){
      const r=order[j],o=list[r]
      if(limb[r]!==0)lower(r,o)
      state[r]=NEW
      if(!met(r,o.children))changed.add(o)
      read(r,o.matrixWorld.elements)
      regard(r,o,up[r])
    }
    if(!changed.size)return end[k]
    settle()
    k=order.indexOf(r)
    for(let j=k;j<end[k];j++){
      const r=order[j],o=list[r]
      read(r,o.matrixWorld.elements)
      regard(r,o,up[r])
    }
    return end[k]
  }
  // The bones that stand in rows, from this place on. Returns the place of the first
  // that does not.
  function limbs(k){
    const now=turn,slice=now%LIMB_SLICES,order_=order,limb_=limb,up_=up,ats_=ats,bears_=bears,moved_=moved,world_=world
    for(;k<count;k++){
      const r=order_[k]
      if(limb_[r]===0)break
      const p=up_[r],d=stores[r],at=ats_[r],w=at-ITS
      let is=d[w+STATE]
      if((is&(OFF|GIVEN))!==0){lower(r,list[r]);break}
      const bearing=bears_[r]!==0,closely=r%LIMB_SLICES===slice
      if(bearing||closely){
        const o=list[r],{children}=o
        if(o.parent!==list[p]||o.matrixWorld!==ours[r]||o.matrix!==own[r]||o.position!==places[r]||o.quaternion!==turns[r]||o.scale!==sizes[r]){lower(r,o);break}
        if(closely&&(o.updateMatrixWorld!==usual||o.updateMatrix!==plain)){lower(r,o);break}
        if(children.length!==many[r]||closely&&!met(r,children)){meet(r);arrange();return limbs(k)}
        // (A list that nobody has asked for since the last time.)
        if(closely&&(is&(HELD|OWN))!==0)d[w+STATE]=is=(is&ASKED)!==0?is&~ASKED:letGo(o,is)
      }
      if(moved_[p]===now||d[w+FRESH]!==0||is!==0){
        // Matrix4.compose
        const x=d[w+3],y=d[w+4],z=d[w+5],h=d[w+6],sx=d[w+7],sy=d[w+8],sz=d[w+9]
        const x2=x+x,y2=y+y,z2=z+z,xx=x*x2,xy=x*y2,xz=x*z2,yy=y*y2,yz=y*z2,zz=z*z2,wx=h*x2,wy=h*y2,wz=h*z2
        const a0=(1-(yy+zz))*sx,a1=(xy+wz)*sx,a2=(xz-wy)*sx,a4=(xy-wz)*sy,a5=(1-(xx+zz))*sy,a6=(yz+wx)*sy,a8=(xz+wy)*sz,a9=(yz-wx)*sz,a10=(1-(xx+yy))*sz
        const a12=d[w],a13=d[w+1],a14=d[w+2]
        // Matrix4.multiplyMatrices
        const m=stores[p],t=ats_[p],m0=m[t],m1=m[t+1],m2=m[t+2],m3=m[t+3],m4=m[t+4],m5=m[t+5],m6=m[t+6],m7=m[t+7],m8=m[t+8],m9=m[t+9],m10=m[t+10],m11=m[t+11],m12=m[t+12],m13=m[t+13],m14=m[t+14],m15=m[t+15]
        let b0=m0*a0+m4*a1+m8*a2,b1=m1*a0+m5*a1+m9*a2,b2=m2*a0+m6*a1+m10*a2,b3=0
        let b4=m0*a4+m4*a5+m8*a6,b5=m1*a4+m5*a5+m9*a6,b6=m2*a4+m6*a5+m10*a6,b7=0
        let b8=m0*a8+m4*a9+m8*a10,b9=m1*a8+m5*a9+m9*a10,b10=m2*a8+m6*a9+m10*a10,b11=0
        let b12=m0*a12+m4*a13+m8*a14+m12,b13=m1*a12+m5*a13+m9*a14+m13,b14=m2*a12+m6*a13+m10*a14+m14,b15=1
        if(m3!==0||m7!==0||m11!==0||m15!==1){
          b0+=m12*0;b1+=m13*0;b2+=m14*0;b3=m3*a0+m7*a1+m11*a2+m15*0
          b4+=m12*0;b5+=m13*0;b6+=m14*0;b7=m3*a4+m7*a5+m11*a6+m15*0
          b8+=m12*0;b9+=m13*0;b10+=m14*0;b11=m3*a8+m7*a9+m11*a10+m15*0
          b15=m3*a12+m7*a13+m11*a14+m15
        }
        // What the last call left stands there, unless somebody could write there since.
        // (When somebody asks for it for the first time it counts as moved once.)
        const held=(is&HELD)!==0,f=held?world_:d,v=held?r*16:at
        if((is&CAME)!==0||f[v]!==b0||f[v+1]!==b1||f[v+2]!==b2||f[v+3]!==b3||f[v+4]!==b4||f[v+5]!==b5||f[v+6]!==b6||f[v+7]!==b7
          ||f[v+8]!==b8||f[v+9]!==b9||f[v+10]!==b10||f[v+11]!==b11||f[v+12]!==b12||f[v+13]!==b13||f[v+14]!==b14||f[v+15]!==b15){
          moved_[r]=now
          f[v]=b0;f[v+1]=b1;f[v+2]=b2;f[v+3]=b3;f[v+4]=b4;f[v+5]=b5;f[v+6]=b6;f[v+7]=b7
          f[v+8]=b8;f[v+9]=b9;f[v+10]=b10;f[v+11]=b11;f[v+12]=b12;f[v+13]=b13;f[v+14]=b14;f[v+15]=b15
        }
        d[w+FRESH]=0
        if(is!==0){
          d[w+STATE]=is&(HELD|OWN|ASKED)
          if(held){
            inHand.push(r)
            d[at]=b0;d[at+1]=b1;d[at+2]=b2;d[at+3]=b3;d[at+4]=b4;d[at+5]=b5;d[at+6]=b6;d[at+7]=b7
            d[at+8]=b8;d[at+9]=b9;d[at+10]=b10;d[at+11]=b11;d[at+12]=b12;d[at+13]=b13;d[at+14]=b14;d[at+15]=b15
          }
          if((is&OWN)!==0){
            const l=keptOf(own[r])
            l[0]=a0;l[1]=a1;l[2]=a2;l[3]=0;l[4]=a4;l[5]=a5;l[6]=a6;l[7]=0;l[8]=a8;l[9]=a9;l[10]=a10;l[11]=0;l[12]=a12;l[13]=a13;l[14]=a14;l[15]=1
          }
        }
      }
      if(bearing)regard(r,list[r],p)
    }
    return k
  }
  function call(always=false){
    turn++
    settle()
    told=0;inHand.length=0
    const slice=turn%SLICES
    for(let k=0;k<count;){
      if(limb[order[k]]!==0){
        k=limbs(k)
        if(told<ends.length)tell(k)
        if(k>=count)break
      }
      const r=order[k],o=list[r],p=up[r],w=r*16,method=o.updateMatrixWorld
      let force=p<0?always:forced[p]===1
      if(k>0&&method!==usual&&method!==skinned||o.updateMatrix!==plain||o.parent!==(p<0?null:list[p])){
        k=aside(k,force)
        continue
      }
      const {children}=o,closely=r%SLICES===slice
      if(children.length!==many[r]||closely&&!met(r,children)){meet(r);arrange()}
      if(closely){
        // Is there nothing out of the ordinary with it any more?
        const row=limbRow(o)
        if(row){raise(r,o,row);continue}
      }
      k++
      stands:{
        const auto=o.matrixAutoUpdate,pivot=o.pivot??null,is=(auto?AUTO:0)|(o.matrixWorldAutoUpdate===true?WORLD:0)|(pivot===null?0:PIVOT)
        const came=p>=0&&moved[p]===turn,left=(state[r]&LEFT)!==0
        let fresh=(state[r]&~LEFT)!==is,a0=0,a1=0,a2=0,a3=0,a4=0,a5=0,a6=0,a7=0,a8=0,a9=0,a10=0,a11=0,a12=0,a13=0,a14=0,a15=1
        if(o.matrixWorldNeedsUpdate){o.matrixWorldNeedsUpdate=false;force=true}
        if(o.matrix!==own[r]||closely&&ours[r]!==o.matrix.elements){own[r]=o.matrix;ours[r]=o.matrix.elements;fresh=true}
        if(auto){
          force=true
          const v=places[r],q=turns[r],s=sizes[r],px=v.x,py=v.y,pz=v.z,x=q._x,y=q._y,z=q._z,h=q._w,sx=s.x,sy=s.y,sz=s.z
          if(fresh||from[w]!==px||from[w+1]!==py||from[w+2]!==pz||from[w+3]!==x||from[w+4]!==y||from[w+5]!==z||from[w+6]!==h||from[w+7]!==sx||from[w+8]!==sy||from[w+9]!==sz
            ||pivot!==null&&(from[w+10]!==pivot.x||from[w+11]!==pivot.y||from[w+12]!==pivot.z)){
            fresh=true
            from[w]=px;from[w+1]=py;from[w+2]=pz;from[w+3]=x;from[w+4]=y;from[w+5]=z;from[w+6]=h;from[w+7]=sx;from[w+8]=sy;from[w+9]=sz
          }
          if(fresh||left||came||closely){
            // Matrix4.compose, and what Object3D.updateMatrix does about a pivot.
            const x2=x+x,y2=y+y,z2=z+z,xx=x*x2,xy=x*y2,xz=x*z2,yy=y*y2,yz=y*z2,zz=z*z2,wx=h*x2,wy=h*y2,wz=h*z2
            a0=(1-(yy+zz))*sx;a1=(xy+wz)*sx;a2=(xz-wy)*sx
            a4=(xy-wz)*sy;a5=(1-(xx+zz))*sy;a6=(yz+wx)*sy
            a8=(xz+wy)*sz;a9=(yz-wx)*sz;a10=(1-(xx+yy))*sz
            a12=px;a13=py;a14=pz
            if(pivot!==null){
              const vx=pivot.x,vy=pivot.y,vz=pivot.z
              from[w+10]=vx;from[w+11]=vy;from[w+12]=vz
              a12+=vx-a0*vx-a4*vy-a8*vz;a13+=vy-a1*vx-a5*vy-a9*vz;a14+=vz-a2*vx-a6*vy-a10*vz
            }
            if(fresh||closely){
              const m=ours[r]
              m[0]=a0;m[1]=a1;m[2]=a2;m[3]=0;m[4]=a4;m[5]=a5;m[6]=a6;m[7]=0;m[8]=a8;m[9]=a9;m[10]=a10;m[11]=0;m[12]=a12;m[13]=a13;m[14]=a14;m[15]=1
            }
          }
        }else{
          const m=ours[r]
          for(let i=0;i<16;i++)if(from[w+i]!==m[i]){from[w+i]=m[i];fresh=true}
          a0=from[w];a1=from[w+1];a2=from[w+2];a3=from[w+3];a4=from[w+4];a5=from[w+5];a6=from[w+6];a7=from[w+7]
          a8=from[w+8];a9=from[w+9];a10=from[w+10];a11=from[w+11];a12=from[w+12];a13=from[w+13];a14=from[w+14];a15=from[w+15]
        }
        forced[r]=force?1:0
        const e=o.matrixWorld.elements
        if(!force||!(is&WORLD)){
          const other=read(r,e)
          state[r]=is|(other||fresh||left||came?LEFT:0)
          break stands
        }
        state[r]=is
        if(!fresh&&!left&&!came){
          // Three would write once more what stands there.
          if(e[0]!==world[w]||e[1]!==world[w+1]||e[2]!==world[w+2]||e[3]!==world[w+3]||e[4]!==world[w+4]||e[5]!==world[w+5]||e[6]!==world[w+6]||e[7]!==world[w+7]
            ||e[8]!==world[w+8]||e[9]!==world[w+9]||e[10]!==world[w+10]||e[11]!==world[w+11]||e[12]!==world[w+12]||e[13]!==world[w+13]||e[14]!==world[w+14]||e[15]!==world[w+15])
            for(let i=0;i<16;i++)e[i]=world[w+i]
          break stands
        }
        let b0=a0,b1=a1,b2=a2,b3=a3,b4=a4,b5=a5,b6=a6,b7=a7,b8=a8,b9=a9,b10=a10,b11=a11,b12=a12,b13=a13,b14=a14,b15=a15
        if(p>=0){
          // Matrix4.multiplyMatrices. Nearly all have 0, 0, 0, 1 as their last row.
          const m=stores[p],t=ats[p],m0=m[t],m1=m[t+1],m2=m[t+2],m3=m[t+3],m4=m[t+4],m5=m[t+5],m6=m[t+6],m7=m[t+7],m8=m[t+8],m9=m[t+9],m10=m[t+10],m11=m[t+11],m12=m[t+12],m13=m[t+13],m14=m[t+14],m15=m[t+15]
          if(auto&&m3===0&&m7===0&&m11===0&&m15===1){
            b0=m0*a0+m4*a1+m8*a2;b1=m1*a0+m5*a1+m9*a2;b2=m2*a0+m6*a1+m10*a2
            b4=m0*a4+m4*a5+m8*a6;b5=m1*a4+m5*a5+m9*a6;b6=m2*a4+m6*a5+m10*a6
            b8=m0*a8+m4*a9+m8*a10;b9=m1*a8+m5*a9+m9*a10;b10=m2*a8+m6*a9+m10*a10
            b12=m0*a12+m4*a13+m8*a14+m12;b13=m1*a12+m5*a13+m9*a14+m13;b14=m2*a12+m6*a13+m10*a14+m14
          }else{
            b0=m0*a0+m4*a1+m8*a2+m12*a3;b4=m0*a4+m4*a5+m8*a6+m12*a7;b8=m0*a8+m4*a9+m8*a10+m12*a11;b12=m0*a12+m4*a13+m8*a14+m12*a15
            b1=m1*a0+m5*a1+m9*a2+m13*a3;b5=m1*a4+m5*a5+m9*a6+m13*a7;b9=m1*a8+m5*a9+m9*a10+m13*a11;b13=m1*a12+m5*a13+m9*a14+m13*a15
            b2=m2*a0+m6*a1+m10*a2+m14*a3;b6=m2*a4+m6*a5+m10*a6+m14*a7;b10=m2*a8+m6*a9+m10*a10+m14*a11;b14=m2*a12+m6*a13+m10*a14+m14*a15
            b3=m3*a0+m7*a1+m11*a2+m15*a3;b7=m3*a4+m7*a5+m11*a6+m15*a7;b11=m3*a8+m7*a9+m11*a10+m15*a11;b15=m3*a12+m7*a13+m11*a14+m15*a15
          }
        }
        if(world[w]!==b0||world[w+1]!==b1||world[w+2]!==b2||world[w+3]!==b3||world[w+4]!==b4||world[w+5]!==b5||world[w+6]!==b6||world[w+7]!==b7
          ||world[w+8]!==b8||world[w+9]!==b9||world[w+10]!==b10||world[w+11]!==b11||world[w+12]!==b12||world[w+13]!==b13||world[w+14]!==b14||world[w+15]!==b15){
          moved[r]=turn
          world[w]=b0;world[w+1]=b1;world[w+2]=b2;world[w+3]=b3;world[w+4]=b4;world[w+5]=b5;world[w+6]=b6;world[w+7]=b7
          world[w+8]=b8;world[w+9]=b9;world[w+10]=b10;world[w+11]=b11;world[w+12]=b12;world[w+13]=b13;world[w+14]=b14;world[w+15]=b15
        }
        e[0]=b0;e[1]=b1;e[2]=b2;e[3]=b3;e[4]=b4;e[5]=b5;e[6]=b6;e[7]=b7;e[8]=b8;e[9]=b9;e[10]=b10;e[11]=b11;e[12]=b12;e[13]=b13;e[14]=b14;e[15]=b15
      }
      regard(r,o,p)
    }
    tell(count)
    for(const r of skins){
      // What SkinnedMesh.updateMatrixWorld does after that.
      const o=list[r]
      if(o.updateMatrixWorld!==skinned)continue
      if(o.bindMode===T.AttachedBindMode)o.bindMatrixInverse.copy(o.matrixWorld).invert()
      else if(o.bindMode===T.DetachedBindMode)o.bindMatrixInverse.copy(o.bindMatrix).invert()
    }
  }
  function drawn(each){
    settle()
    for(let k=0;k<few;){
      const r=some[k],o=list[r],is=kind[r]
      if(o.visible===false)k=past[k]
      else if(is&WHOLE||is&GROUP&&o.renderOrder!==0){each(o,true);k=past[k]}
      else k=is&DRAWS&&each(o,false)===true?past[k]:k+1
    }
  }
  grow()
  enter(scene,-1)
  return {
    list,stores,get ats(){return ats},get turn(){return turn},get moved(){return moved},get size(){return rows.size},
    at:o=>rows.get(o)??-1,call,drawn,get edition(){return edition},
    after(object,done){
      const one={object,done,from:0,to:0,turn:-1}
      waiting.add(one);late=true
      return ()=>{if(waiting.delete(one))late=true}
    },
    within(object,of){
      const r=rows.get(object)
      if(r===undefined)return false
      const from=placed[r],to=end[from]
      for(let i=0;i<of.length;i++)if(placed[of[i]]<from||placed[of[i]]>=to)return false
      return true
    },
    watch(){const set=new Set();for(const r of rows.values())if(kind[r]&DRAWS)set.add(list[r]);watchers.push(set);return set},
    unwatch(set){const i=watchers.indexOf(set);if(i>=0)watchers.splice(i,1)},
    dispose(){forget()}
  }
}
