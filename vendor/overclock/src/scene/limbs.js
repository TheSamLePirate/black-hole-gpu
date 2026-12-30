// Bones that lie one behind the other in memory.
//
// Three keeps a bone in about twenty pieces: four small objects for its place, its
// turn (twice, as four numbers and as three angles) and its size, two for its
// matrices, two lists for what is in those, and most of the numbers are objects
// too. A crowd has fifty thousand bones, all of them are other ones in every frame,
// and to fetch those pieces takes ten times as long as everything that is worked
// out with them.
//
// Here all numbers of a bone stand in one row, and the rows of a character one
// behind the other. The objects that Three and a game know stay, but they hold
// nothing: `bone.position.x` reads and writes the row. So it does not matter who
// changes a bone and by which way, nobody has to be told, and what goes through all
// bones of a scene (roll-call.js) or of an animation (mixers.js) need not touch an
// object.
//
// A bone gets its row when it is made, before anybody can have taken hold of what
// would be replaced. One that was made before that began stays as Three made it, and
// everything goes on with it as it did.
//
//   limbs(on)          from now on every new bone is one of these, or none is
//   limbOf(bone)       its row: the rows it stands in, and at which number it
//                      begins. Null for a bone as Three makes it, and for one that
//                      somebody has given a vector or a matrix of his own
//   worldOf(bone)      where its matrix in the world is, for whoever only reads it:
//                      the numbers, and at which it begins
//   composed(rows,at,to)  the matrix that place, turn and size make, as
//                      Matrix4.compose works it out, in sixteen numbers
//
// What stands in a row:
//   0   place   3  turn   7  size
//   10  FRESH   not 0: something of that was written since its matrix was made. 2: by an
//               animation, which has it brought up to date (matrixWorldNeedsUpdate)
//   11  TURNED  not 0: the turn was written, and nobody has asked for the angles since
//   12  STATE   what is out of the ordinary with it:
//               HELD   somebody has had its matrix in the world, and may write there
//               OWN    somebody has had its own matrix, which is kept in a list since
//               GIVEN  somebody has given one of them another list
//               OFF    its matrices are not made by themselves (matrixAutoUpdate,
//                      matrixWorldAutoUpdate), or by a method of the game's, or it
//                      has a pivot
//               NEEDS  matrixWorldNeedsUpdate
//               CAME   what is in the row is not from the last roll call: for that it
//                      has moved, whatever comes out
//               ASKED  somebody has asked for one of its matrices a short time ago.
//                      (What nobody asks for any more, and nobody has a hold of, need not
//                      be kept: roll-call.js looks for that from time to time, letGo)
//   13  TOUCH   only in the first row of those that are in memory together, see `touches`
//   16  WORLD   its matrix in the world
//
// The angles are worked out when they are read. Its own matrix is not there at all
// until somebody asks for it: it is what place, turn and size make of it. (So whoever
// writes one of those and asks for the matrix for the very first time, without having
// it brought up to date, gets the new one and not the one before.)
import * as T from "../../three/build/three.webgpu.js"

export const LIMB=32,FRESH=10,TURNED=11,STATE=12,TOUCH=13,WORLD=16
export const HELD=1,OWN=2,GIVEN=4,OFF=8,NEEDS=16,CAME=32,ASKED=64
// So many are in memory together, for as long as somebody still knows one of them.
export const TOGETHER=64
// How often a matrix in the world has been given out, or written by others than a roll
// call. The first row of its block has the number of the last time (TOUCH).
export const touches={n:0}

export function composed(d,w,to){
  const x=d[w+3],y=d[w+4],z=d[w+5],h=d[w+6],sx=d[w+7],sy=d[w+8],sz=d[w+9]
  const x2=x+x,y2=y+y,z2=z+z,xx=x*x2,xy=x*y2,xz=x*z2,yy=y*y2,yz=y*z2,zz=z*z2,wx=h*x2,wy=h*y2,wz=h*z2
  to[0]=(1-(yy+zz))*sx;to[1]=(xy+wz)*sx;to[2]=(xz-wy)*sx;to[3]=0
  to[4]=(xy-wz)*sy;to[5]=(1-(xx+zz))*sy;to[6]=(yz+wx)*sy;to[7]=0
  to[8]=(xz+wy)*sz;to[9]=(yz-wx)*sz;to[10]=(1-(xx+yy))*sz;to[11]=0
  to[12]=d[w];to[13]=d[w+1];to[14]=d[w+2];to[15]=1
  return to
}

// One of Three's without what it would keep itself.
const like=({prototype})=>{function Like(){}Like.prototype=prototype;return Like}
// A copy of it is an ordinary one, and written down it looks like one.
const isLike=(Mine,Kind)=>Object.defineProperty(Mine.prototype,'constructor',{value:Kind,writable:true,configurable:true})

class Place extends like(T.Vector3){
  #d;#w
  constructor(d,w){super();this.#d=d;this.#w=w}
  get x(){return this.#d[this.#w]}
  set x(v){const d=this.#d,w=this.#w;d[w]=v;if(d[w+FRESH]===0)d[w+FRESH]=1}
  get y(){return this.#d[this.#w+1]}
  set y(v){const d=this.#d,w=this.#w;d[w+1]=v;if(d[w+FRESH]===0)d[w+FRESH]=1}
  get z(){return this.#d[this.#w+2]}
  set z(v){const d=this.#d,w=this.#w;d[w+2]=v;if(d[w+FRESH]===0)d[w+FRESH]=1}
  toJSON(){return {x:this.x,y:this.y,z:this.z}}
  static row(o){return #d in o?{rows:o.#d,at:o.#w}:null}
  static of(o,d,w){return #d in o&&o.#d===d&&o.#w===w}
}
isLike(Place,T.Vector3)
class Size extends like(T.Vector3){
  #d;#w
  constructor(d,w){super();this.#d=d;this.#w=w}
  get x(){return this.#d[this.#w+7]}
  set x(v){const d=this.#d,w=this.#w;d[w+7]=v;if(d[w+FRESH]===0)d[w+FRESH]=1}
  get y(){return this.#d[this.#w+8]}
  set y(v){const d=this.#d,w=this.#w;d[w+8]=v;if(d[w+FRESH]===0)d[w+FRESH]=1}
  get z(){return this.#d[this.#w+9]}
  set z(v){const d=this.#d,w=this.#w;d[w+9]=v;if(d[w+FRESH]===0)d[w+FRESH]=1}
  toJSON(){return {x:this.x,y:this.y,z:this.z}}
  static row(o){return #d in o?{rows:o.#d,at:o.#w}:null}
  static of(o,d,w){return #d in o&&o.#d===d&&o.#w===w}
}
isLike(Size,T.Vector3)
class Turn extends like(T.Quaternion){
  #d;#w
  constructor(d,w){super();this.#d=d;this.#w=w}
  get isQuaternion(){return true}
  get _x(){return this.#d[this.#w+3]}
  set _x(v){const d=this.#d,w=this.#w;d[w+3]=v;if(d[w+FRESH]===0)d[w+FRESH]=1}
  get _y(){return this.#d[this.#w+4]}
  set _y(v){const d=this.#d,w=this.#w;d[w+4]=v;if(d[w+FRESH]===0)d[w+FRESH]=1}
  get _z(){return this.#d[this.#w+5]}
  set _z(v){const d=this.#d,w=this.#w;d[w+5]=v;if(d[w+FRESH]===0)d[w+FRESH]=1}
  get _w(){return this.#d[this.#w+6]}
  set _w(v){const d=this.#d,w=this.#w;d[w+6]=v;if(d[w+FRESH]===0)d[w+FRESH]=1}
  // (Three works out the angles here, for every bone and every step of an animation.)
  _onChangeCallback(){this.#d[this.#w+TURNED]=1}
  static row(o){return #d in o?{rows:o.#d,at:o.#w}:null}
  static of(o,d,w){return #d in o&&o.#d===d&&o.#w===w}
}
isLike(Turn,T.Quaternion)

const turn=new T.Quaternion(),angles=new T.Euler()
class Angles extends like(T.Euler){
  #d;#w;#turn;#x=0;#y=0;#z=0;#order=T.Euler.DEFAULT_ORDER
  constructor(d,w,turn){super();this.#d=d;this.#w=w;this.#turn=turn}
  // What they are since the turn was written. (In the order they had then.)
  #read(){
    const d=this.#d,w=this.#w
    d[w+TURNED]=0
    turn.set(d[w+3],d[w+4],d[w+5],d[w+6])
    angles.setFromQuaternion(turn,this.#order,false)
    this.#x=angles._x;this.#y=angles._y;this.#z=angles._z
  }
  get isEuler(){return true}
  get _x(){if(this.#d[this.#w+TURNED]!==0)this.#read();return this.#x}
  set _x(v){if(this.#d[this.#w+TURNED]!==0)this.#read();this.#x=v}
  get _y(){if(this.#d[this.#w+TURNED]!==0)this.#read();return this.#y}
  set _y(v){if(this.#d[this.#w+TURNED]!==0)this.#read();this.#y=v}
  get _z(){if(this.#d[this.#w+TURNED]!==0)this.#read();return this.#z}
  set _z(v){if(this.#d[this.#w+TURNED]!==0)this.#read();this.#z=v}
  get _order(){return this.#order}
  set _order(v){if(this.#d[this.#w+TURNED]!==0)this.#read();this.#order=v}
  _onChangeCallback(){this.#turn.setFromEuler(this,false)}
}
isLike(Angles,T.Euler)

// Its own matrix. The list is made when somebody asks for it, and is then kept as Three
// keeps it, for as long as somebody may still have it.
const some=new Array(16)
class Own extends like(T.Matrix4){
  #d;#w;#list=null;#loose=null
  constructor(d,w){super();this.#d=d;this.#w=w}
  get elements(){
    const d=this.#d,w=this.#w,is=d[w+STATE]
    if(this.#list===null){
      this.#list=this.#loose?.deref()??composed(d,w,new T.Matrix4().elements)
      this.#loose=null
    }
    d[w+STATE]=is|OWN|ASKED
    return this.#list
  }
  set elements(list){this.#list=list;this.#d[this.#w+STATE]|=OWN|GIVEN}
  // What Three does to it for every bone and every picture, without asking for it:
  // brings it up to date,
  compose(place,turn,size){
    const d=this.#d,w=this.#w
    if((d[w+STATE]&GIVEN)!==0||!Place.of(place,d,w)||!Turn.of(turn,d,w)||!Size.of(size,d,w))return super.compose(place,turn,size)
    if((d[w+STATE]&OWN)!==0)composed(d,w,Own.numbers(this))
    return this
  }
  // and makes it that of another. (A copy of a character is given the matrices of the
  // first one.)
  copy(m){
    if((this.#d[this.#w+STATE]&OWN)===0){
      const read=Own.numbers(m),theirs=read===some?some.slice():read,mine=composed(this.#d,this.#w,some)
      let same=true
      for(let i=0;i<16;i++)if(mine[i]!==theirs[i]){same=false;break}
      if(same)return this
    }
    return super.copy(m)
  }
  // The sixteen numbers of a matrix for whoever only reads them now.
  static numbers(m){return #d in m?m.#list??m.#loose?.deref()??composed(m.#d,m.#w,some):m.elements}
  static loosen(m){
    if(m.#list!==null){m.#loose=new WeakRef(m.#list);m.#list=null}
    else if(m.#loose?.deref()===undefined){m.#loose=null;return true}
    return false
  }
  static row(o){return #d in o?{rows:o.#d,at:o.#w}:null}
}
isLike(Own,T.Matrix4)
// Its matrix in the world: a window on the row.
let from=null,at=0
class World extends like(T.Matrix4){
  #d;#w;#list=null;#loose=null
  constructor(d,w){super();this.#d=d;this.#w=w}
  get elements(){
    const d=this.#d,s=this.#w+STATE,is=d[s]
    d[s]=(is&HELD)===0?is|HELD|ASKED|CAME:is|ASKED
    d[TOUCH]=++touches.n
    if(this.#list===null){
      this.#list=this.#loose?.deref()??d.subarray(this.#w+WORLD,this.#w+LIMB)
      this.#loose=null
    }
    return this.#list
  }
  set elements(list){const d=this.#d;this.#list=list;d[this.#w+STATE]|=HELD|GIVEN;d[TOUCH]=++touches.n}
  // What Three does to it, without asking for it.
  multiplyMatrices(a,b){
    const d=this.#d,w=this.#w
    if((d[w+STATE]&GIVEN)!==0)return super.multiplyMatrices(a,b)
    World.see(b)
    const e=from,i=at,b0=e[i],b1=e[i+1],b2=e[i+2],b3=e[i+3],b4=e[i+4],b5=e[i+5],b6=e[i+6],b7=e[i+7],b8=e[i+8],b9=e[i+9],b10=e[i+10],b11=e[i+11],b12=e[i+12],b13=e[i+13],b14=e[i+14],b15=e[i+15]
    World.see(a)
    const f=from,j=at,a0=f[j],a1=f[j+1],a2=f[j+2],a3=f[j+3],a4=f[j+4],a5=f[j+5],a6=f[j+6],a7=f[j+7],a8=f[j+8],a9=f[j+9],a10=f[j+10],a11=f[j+11],a12=f[j+12],a13=f[j+13],a14=f[j+14],a15=f[j+15]
    return this.#take(
      a0*b0+a4*b1+a8*b2+a12*b3,a1*b0+a5*b1+a9*b2+a13*b3,a2*b0+a6*b1+a10*b2+a14*b3,a3*b0+a7*b1+a11*b2+a15*b3,
      a0*b4+a4*b5+a8*b6+a12*b7,a1*b4+a5*b5+a9*b6+a13*b7,a2*b4+a6*b5+a10*b6+a14*b7,a3*b4+a7*b5+a11*b6+a15*b7,
      a0*b8+a4*b9+a8*b10+a12*b11,a1*b8+a5*b9+a9*b10+a13*b11,a2*b8+a6*b9+a10*b10+a14*b11,a3*b8+a7*b9+a11*b10+a15*b11,
      a0*b12+a4*b13+a8*b14+a12*b15,a1*b12+a5*b13+a9*b14+a13*b15,a2*b12+a6*b13+a10*b14+a14*b15,a3*b12+a7*b13+a11*b14+a15*b15)
  }
  copy(m){
    if((this.#d[this.#w+STATE]&GIVEN)!==0)return super.copy(m)
    World.see(m)
    const e=from,i=at
    return this.#take(e[i],e[i+1],e[i+2],e[i+3],e[i+4],e[i+5],e[i+6],e[i+7],e[i+8],e[i+9],e[i+10],e[i+11],e[i+12],e[i+13],e[i+14],e[i+15])
  }
  #take(b0,b1,b2,b3,b4,b5,b6,b7,b8,b9,b10,b11,b12,b13,b14,b15){
    const d=this.#d,i=this.#w+WORLD
    if(d[i]!==b0||d[i+1]!==b1||d[i+2]!==b2||d[i+3]!==b3||d[i+4]!==b4||d[i+5]!==b5||d[i+6]!==b6||d[i+7]!==b7
      ||d[i+8]!==b8||d[i+9]!==b9||d[i+10]!==b10||d[i+11]!==b11||d[i+12]!==b12||d[i+13]!==b13||d[i+14]!==b14||d[i+15]!==b15){
      d[this.#w+STATE]|=CAME
      d[TOUCH]=++touches.n
    }
    d[i]=b0;d[i+1]=b1;d[i+2]=b2;d[i+3]=b3;d[i+4]=b4;d[i+5]=b5;d[i+6]=b6;d[i+7]=b7
    d[i+8]=b8;d[i+9]=b9;d[i+10]=b10;d[i+11]=b11;d[i+12]=b12;d[i+13]=b13;d[i+14]=b14;d[i+15]=b15
    return this
  }
  // From here on `from` has the sixteen numbers of a matrix, beginning at `at`, for
  // whoever only reads them now.
  static see(m){
    if(#d in m&&(m.#d[m.#w+STATE]&GIVEN)===0){from=m.#d;at=m.#w+WORLD}
    else{from=Own.numbers(m);at=0}
  }
  static loosen(m){
    if(m.#list!==null){m.#loose=new WeakRef(m.#list);m.#list=null}
    else if(m.#loose?.deref()===undefined){m.#loose=null;return true}
    return false
  }
  static row(o){return #d in o?{rows:o.#d,at:o.#w}:null}
}
isLike(World,T.Matrix4)

// Skeleton.update, for what Three draws itself.
const unmoved=new T.Matrix4()
function pose(){
  const {bones,boneInverses,boneMatrices:to,boneTexture}=this
  for(let i=0,o=0;i<bones.length;i++,o+=16){
    World.see(bones[i]?bones[i].matrixWorld:unmoved)
    const f=from,j=at,a0=f[j],a1=f[j+1],a2=f[j+2],a3=f[j+3],a4=f[j+4],a5=f[j+5],a6=f[j+6],a7=f[j+7],a8=f[j+8],a9=f[j+9],a10=f[j+10],a11=f[j+11],a12=f[j+12],a13=f[j+13],a14=f[j+14],a15=f[j+15]
    const e=boneInverses[i].elements
    for(let c=0;c<16;c+=4){
      const b0=e[c],b1=e[c+1],b2=e[c+2],b3=e[c+3]
      to[o+c]=a0*b0+a4*b1+a8*b2+a12*b3
      to[o+c+1]=a1*b0+a5*b1+a9*b2+a13*b3
      to[o+c+2]=a2*b0+a6*b1+a10*b2+a14*b3
      to[o+c+3]=a3*b0+a7*b1+a11*b2+a15*b3
    }
  }
  if(boneTexture!==null)boneTexture.needsUpdate=true
}

// What a bone itself has to know: its row, and what tells that it is to do something
// of its own. Whoever switches that says so in the row, for nobody looks at the bone.
class Itself{constructor(bone){return bone}}
class Limb extends Itself{
  #d;#w;#auto;#world;#pivot;#ways=false
  constructor(bone,d,w){
    super(bone)
    this.#d=d;this.#w=w
    this.#auto=bone.matrixAutoUpdate;this.#world=bone.matrixWorldAutoUpdate;this.#pivot=bone.pivot
    Object.defineProperty(bone,'matrixAutoUpdate',Limb.#autos)
    Object.defineProperty(bone,'matrixWorldAutoUpdate',Limb.#worlds)
    Object.defineProperty(bone,'pivot',Limb.#pivots)
    Object.defineProperty(bone,'matrixWorldNeedsUpdate',Limb.#needs)
    this.#say()
  }
  #say(){
    const d=this.#d,s=this.#w+STATE
    if(this.#auto===true&&this.#world===true&&(this.#pivot??null)===null&&!this.#ways)d[s]&=~OFF
    // (Its own matrix is what it was last made of, whatever is written from now on.)
    else{d[s]|=OFF;this.matrix.elements}
  }
  static #autos={configurable:true,enumerable:true,get(){return this.#auto},set(v){this.#auto=v;this.#say()}}
  static #worlds={configurable:true,enumerable:true,get(){return this.#world},set(v){this.#world=v;this.#say()}}
  static #pivots={configurable:true,enumerable:true,get(){return this.#pivot},set(v){this.#pivot=v;this.#say()}}
  static #needs={configurable:true,enumerable:true,get(){const d=this.#d,w=this.#w;return (d[w+STATE]&NEEDS)!==0||d[w+FRESH]===2},
    set(v){
      const d=this.#d,w=this.#w
      if(v)d[w+STATE]|=NEEDS
      else{d[w+STATE]&=~NEEDS;if(d[w+FRESH]===2)d[w+FRESH]=1}
    }}
  // A method of the game's in the place of one of Three's.
  static ways(bone){if(#d in bone){bone.#ways=true;bone.#say()}}
  static row(bone){return #d in bone?{rows:bone.#d,at:bone.#w}:null}
}

let rows=null,used=TOGETHER,many=0
const numbers=new WeakMap()
function limb(bone){
  if(used===TOGETHER){rows=new Float64Array(TOGETHER*LIMB);used=0;numbers.set(rows,many++)}
  const d=rows,w=LIMB*used++,turn=new Turn(d,w)
  d[w+6]=d[w+7]=d[w+8]=d[w+9]=1
  d[w+16]=d[w+21]=d[w+26]=d[w+31]=1
  Object.defineProperty(bone,'position',{value:new Place(d,w)})
  Object.defineProperty(bone,'rotation',{value:new Angles(d,w,turn)})
  Object.defineProperty(bone,'quaternion',{value:turn})
  Object.defineProperty(bone,'scale',{value:new Size(d,w)})
  bone.matrix=new Own(d,w)
  bone.matrixWorld=new World(d,w)
  new Limb(bone,d,w)
}

// The constructor of a bone says as its first own word that it is one.
const own=(o,name,value)=>Object.defineProperty(o,name,{value,writable:true,enumerable:true,configurable:true})
export function limbs(on=true){
  const {prototype}=T.Bone
  if(!on)delete prototype.isBone
  else Object.defineProperty(prototype,'isBone',{configurable:true,get(){return true},set(value){own(this,'isBone',value);limb(this)}})
  if(on)for(const name of ['updateMatrix','updateMatrixWorld'])
    Object.defineProperty(prototype,name,{configurable:true,get(){return T.Object3D.prototype[name]},set(way){own(this,name,way);Limb.ways(this)}})
  // (What is in rows already has to be read there from then on in any case.)
  if(on)T.Skeleton.prototype.update=pose
}

// (Somebody may have put another thing in the place of one of them.)
export function limbOf(bone){
  const row=Limb.row(bone)
  if(row===null)return null
  const {rows,at}=row,same=of=>of!==null&&of.rows===rows&&of.at===at
  return (rows[at+STATE]&GIVEN)===0&&same(World.row(bone.matrixWorld))&&same(Own.row(bone.matrix))
    &&same(Place.row(bone.position))&&same(Turn.row(bone.quaternion))&&same(Size.row(bone.scale))?row:null
}
// The number of a row among all that there have been. Those of a character that is made in
// one go follow on each other.
export const rowNumber=({rows,at})=>numbers.get(rows)*TOGETHER+at/LIMB
// The list in which its own matrix is kept since somebody asked for it.
export const keptOf=matrix=>Own.numbers(matrix)
// Nobody has asked for the matrices of this bone for a while. If nobody has a hold of
// their lists either, they need not be kept any more. Returns what it is now (STATE).
export function letGo(bone,is){
  if((is&HELD)!==0&&World.loosen(bone.matrixWorld))is&=~HELD
  if((is&OWN)!==0&&Own.loosen(bone.matrix))is&=~OWN
  return is
}
export function worldOf(bone){
  const row=limbOf(bone)
  return row?{rows:row.rows,at:row.at+WORLD}:{rows:bone.matrixWorld.elements,at:0}
}
// What an animation writes to: the row it is in, and which of its numbers it is from. Null
// for what stands in none.
export function rowOf(value){
  const place=Place.row(value)
  if(place)return {...place,kind:0}
  const turn=Turn.row(value)
  if(turn)return {...turn,kind:3}
  const size=Size.row(value)
  return size&&{...size,kind:7}
}
