// What moves through the water. The game goes on moving its things; the water
// follows them:
//
//   water.follow(boat)                        any Object3D, as big as its meshes
//   water.follow(player,{size:[.5,1.8,.35],feet:true})
//   water.follow({position,yaw},{size:[1.2,.4,.8]})     or anything with a position
//   water.unfollow(boat)
//   water.splash({at:[x,z],speed:6,size:.4})  a splash without a thing
//
// What is in the water pushes it aside and drags it along, so it has a wake
// and foam where it ploughs; what falls in splashes by how fast and how big
// it is; feet that wade stir and throw drops; what comes out drips. All of
// this is only to be looked at. Every player's machine makes it from where
// the things are, which a game sends around anyway, so nothing more is sent.
//
// size: metres along, up and across. solid 0..1: how much of its box is
// really in the way of the water (a hull .8, a person .35). feet: it walks.
import {Box3,Matrix4,Vector3} from "../../three/build/three.webgpu.js"
import {MAX_BODIES,MAX_IMPULSES} from './flow-wgsl.js'

const G=9.81
// Faster than this the water is not dragged along.
const FASTEST=6
// A thing that moved farther than this in a frame was put there.
const jumped=(moved,seconds)=>moved>2+60*seconds

// The box of an object in its own axes, without the scale and turn it has
// in the world: {size: [x, y, z], centre: [x, y, z]}.
export function boxOf(object){
  object.updateWorldMatrix(true,true)
  const box=new Box3(),part=new Box3(),into=new Matrix4(),inverse=new Matrix4().copy(object.matrixWorld).invert()
  object.traverse(o=>{
    if(!o.geometry||o.isPoints||o.isLine)return
    if(!o.geometry.boundingBox)o.geometry.computeBoundingBox()
    into.multiplyMatrices(inverse,o.matrixWorld)
    box.union(part.copy(o.geometry.boundingBox).applyMatrix4(into))
  })
  if(box.isEmpty())throw RangeError('Water: nothing to measure on this object; give its size')
  const size=box.getSize(new Vector3()),centre=box.getCenter(new Vector3())
  return {size:size.toArray(),centre:centre.toArray()}
}

// Where a box is: middle, how far it reaches up and down, which way its
// longer side points and how long and wide it is there.
export function placeOf(m,out={}){
  const o=m.object,[sx,sy,sz]=m.size
  if(o.matrixWorld){
    // Water runs before the renderer updates the scene.
    o.updateWorldMatrix?.(true,false)
    const e=o.matrixWorld.elements,[cx,cy,cz]=m.centre
    out.x=e[0]*cx+e[4]*cy+e[8]*cz+e[12];out.y=e[1]*cx+e[5]*cy+e[9]*cz+e[13];out.z=e[2]*cx+e[6]*cy+e[10]*cz+e[14]
    // Half of each side as it lies in the world.
    const half=[[0,sx],[4,sy],[8,sz]].map(([k,s])=>[e[k]*s/2,e[k+1]*s/2,e[k+2]*s/2])
    const up=half.reduce((s,v)=>s+Math.abs(v[1]),0),flat=half.map(v=>Math.hypot(v[0],v[2]))
    const long=flat[0]>=flat[1]&&flat[0]>=flat[2]?0:flat[2]>=flat[1]?2:1,[ax,,az]=half[long],n=flat[long]||1
    out.cos=ax/n;out.sin=az/n;out.up=up
    out.long=half.reduce((s,v)=>s+Math.abs(v[0]*ax/n+v[2]*az/n),0);out.wide=half.reduce((s,v)=>s+Math.abs(-v[0]*az/n+v[2]*ax/n),0)
  }else{
    const p=o.position??o,yaw=o.yaw??0
    out.x=p.x??p[0];out.y=(p.y??p[1])+(m.centre?.[1]??0);out.z=p.z??p[2]
    out.cos=Math.cos(yaw);out.sin=Math.sin(yaw);out.up=sy/2;out.long=sx/2;out.wide=sz/2
  }
  return out
}

// What a splash is made of. speed: metres a second it hits with; size: metres
// from its middle to its edge; way: [x, z], metres a second it goes sideways;
// deep: the water there. Returns {push, sheet, crown, jet, swell, after}: a
// push on the water, the sheet that stands up (crowns.js) and the drops around
// it at once, and drops and a push that come `after` seconds later, when the
// hollow closes.
export function splashOf({x,y,z,speed,size,deep=1,way=[0,0]}){
  const v=Math.min(speed,16),r=Math.min(Math.max(size,.02),4),lively=Math.min(v*v/(2*G),6)
  // Shallow water has less to give and no room for a hollow.
  const room=Math.min(deep/(.8*r+.02),1),white=Math.min(Math.max((v-1.2)/3.5,0),1)
  const many=Math.min(1024,(80+2600*Math.min(r,1.2)**1.2)*Math.min(v/4,1.8)*(.45+.55*room))
  const side=Math.hypot(...way),lean=side>.1?way.map(c=>c/side*Math.min(.75*side/(v+.5),.8)):[0,0],rim=.62*v+.35
  return {
    push:{x,z,radius:1.15*r+.05,lift:-Math.min(.55*lively,.9*r+.04)*room,spread:.42*v*Math.min(r/.25,1),foam:white*Math.min(r/.12,1.3)},
    sheet:v>1.5?{x,y,z,radius:.95*r+.01,speed:rim,lean,thick:(.05+.05*room)*r+.0012,white:.5*Math.min(Math.max((v*Math.sqrt(r)-1.8)/4,0),1)}:null,
    crown:v>.7?{x,y,z,radius:r,speed:1.12*rim,direction:[.5*lean[0],1,.5*lean[1]],spread:.42,amount:many,size:.03+.1*Math.min(r,1),torn:.08+.1*white,drop:.0021+.0035*Math.min(r,1)}:null,
    jet:v>1.8&&room>.6?{x,y,z,radius:.3*r,speed:Math.min(.62*v+.6,9),direction:[0,1,0],spread:.1,amount:.3*many,size:.025+.09*Math.min(r,.8),torn:.25,drop:.0024+.004*Math.min(r,1)}:null,
    swell:v>1.8&&room>.6?{x,z,radius:.5*r+.05,lift:Math.min(.22*lively,.5*r),spread:0,foam:.4*white}:null,
    after:.16+.38*Math.sqrt(r)
  }
}

// at(x, z, time): {level, depth, flow} or null (water.at). push, toss: ways
// to a push on the water and to drops in the air. now: the water clock,
// which keeps running even while there is nothing here to update.
export function waterMovers({at,push,toss,sheet=()=>{},now}){
  const list=new Map(),later=[]
  let clock=0,dice=1
  const roll=()=>(dice=Math.imul(dice,16807)>>>0||1)/4294967296

  function follow(object,{size=null,solid=null,foam=1,feet=false,drips=true}={}){
    const box=size?{size:[...size],centre:[0,0,0]}:boxOf(object)
    if(box.size.some(v=>!(v>=0))||!box.size.some(v=>v>0))throw RangeError('Water: size is [along, up, across] in metres')
    list.set(object,{object,...box,solid:solid??(feet?.3:.75),foam,feet,drips,at:{},fall:0,wet:0,gone:0,walked:0,side:1,armed:true,fresh:true,grown:0,vx:0,vz:0})
    return ()=>list.delete(object)
  }

  function splash({at:place,speed=4,size=.3,way=[0,0]},time=now?.()??clock){
    const [x,z]=place.length>2?[place[0],place[2]]:place,w=at(x,z,time)
    if(!w)return false
    const s=splashOf({x,y:w.level,z,speed,size,deep:w.depth??9,way})
    push(s.push)
    if(s.sheet)sheet(s.sheet)
    if(s.crown)toss(s.crown)
    if(s.jet)later.push({time:time+s.after,jet:s.jet,push:s.swell})
    return true
  }

  // One frame. Returns the bodies for the solver, the most important first.
  function update(time,seconds,eye=null,reach=Infinity){
    clock=time
    for(let k=later.length-1;k>=0;k--)if(time>=later[k].time){
      toss(later[k].jet);if(later[k].push)push(later[k].push)
      later.splice(k,1)
    }
    const bodies=[]
    for(const m of list.values()){
      const p=m.at,x0=p.x,y0=p.y,z0=p.z
      placeOf(m,p)
      if(seconds<=0&&!m.fresh)continue
      if(eye&&Math.hypot(p.x-eye[0],p.z-eye[1])-p.long>reach){m.fresh=true;continue}
      const w=at(p.x,p.z,time),level=w?w.level:null,bottom=p.y-p.up,top=p.y+p.up
      if(m.fresh||jumped(Math.hypot(p.x-x0,p.y-y0,p.z-z0),seconds)){
        // (Put into the water, not fallen in: it makes room for itself slowly.)
        m.fresh=false;m.vx=m.vz=m.fall=m.wet=m.grown=0;m.armed=level===null||bottom>level;m.level=level;m.bottom=bottom;continue
      }
      // Its speed: as told, or how far it came. Smoothed over a few frames, for
      // things that are moved by a clock of their own.
      const given=m.object.velocity,ease=1-Math.exp(-seconds/.06)
      const vx=given?given.x??given[0]:(p.x-x0)/seconds,vz=given?given.z??given[2]:(p.z-z0)/seconds,vy=(p.y-y0)/seconds
      m.vx+=(vx-m.vx)*ease;m.vz+=(vz-m.vz)*ease
      const speed=Math.hypot(m.vx,m.vz),was=m.fall
      m.fall=vy
      const inside=level!==null&&bottom<level&&w.depth!==0,under=inside?Math.min((level-bottom)/Math.max(top-bottom,1e-3),1):0
      // Fallen in: once, until it has been well out again.
      if(inside&&m.armed){
        const rising=Math.min(Math.max((level-(m.level??level))/seconds,-3),3),down=rising-Math.min(vy,was)
        if(down>.6)splash({at:[p.x,p.z],speed:down,size:Math.sqrt(p.long*p.wide),way:[m.vx,m.vz]},time)
        m.armed=false;m.grown=1
      }else if(!inside&&(level===null||bottom>level+.1+.1*(top-bottom)))m.armed=true
      m.level=level;m.bottom=bottom

      if(inside){
        m.wet=1;m.gone=0;m.grown=Math.min(1,m.grown+seconds/1.5)
        const slow=Math.min(1,FASTEST/Math.max(speed,1e-3)),flow=w.flow??[0,0],against=Math.hypot(m.vx-flow[0],m.vz-flow[1])
        // (Who runs does not push through the water: he comes down in it, step
        // by step, and is out of it in between. Who stands in a stream does.)
        const solid=m.solid*m.grown*m.grown/(m.feet?1+(speed/1.3)**3:1)
        bodies.push({x:p.x,z:p.z,bottom,top,vx:m.vx*slow,vz:m.vz*slow,length:p.long,width:p.wide,heading:Math.atan2(p.sin,p.cos),solid,foam:m.foam*(m.feet?.12:1),feet:m.feet,
          weight:(p.long*p.wide+.05)*(.4+against)*under/(4+(eye?Math.hypot(p.x-eye[0],p.z-eye[1]):0))})
        const deep=w.depth??9
        if(m.feet&&bottom<level-deep+.25&&deep>.012){
          // One foot after the other, by the way it went.
          m.walked+=speed*seconds
          const stride=.42+.2*speed
          if(m.walked>=stride){
            m.walked%=stride;m.side=-m.side
            const dx=m.vx/speed,dz=m.vz/speed,x=p.x+dx*.22-dz*.09*m.side,z=p.z+dz*.22+dx*.09*m.side,thin=Math.exp(-deep/.32),foot=.6+1.1*speed
            push({x,z,radius:.1+.05*Math.min(speed,3),lift:-Math.min(.05,.35*deep),pushX:dx*.16*speed*thin,pushZ:dz*.16*speed*thin,spread:.13*Math.min(speed,1.6),foam:Math.min(Math.max(speed-1.2,0)*.3,.7)})
            // Walking, a few drops; running, the water stands up around the leg.
            const n=(10+90*Math.max(speed-.4,0)+45*Math.max(speed-1.4,0)**2)*(.12+.88*thin),up=Math.min(.78*foot+.3,4.2)
            if(n>3)toss({x,y:level,z,radius:.08,speed:up,direction:[dx*.5,1,dz*.5],spread:.6,amount:n,size:.016+.014*Math.min(speed,3),torn:.12,drop:.002})
            if(speed>1.7&&thin>.2)sheet({x,y:level,z,radius:.075,speed:.85*up*(.4+.6*thin),lean:[.62*dx,.62*dz],thick:Math.min(.008,.05*deep),white:.25,emit:.05})
          }
        }
      }else if(m.wet>0&&m.drips){
        // It drips for a while.
        m.gone+=seconds;m.wet=Math.exp(-m.gone/1.6)
        if(m.wet<.03)m.wet=0
        else if(level!==null&&bottom<level+3){
          const n=m.wet*seconds*Math.min(60,10+90*p.long*p.wide)
          for(let k=Math.floor(n+roll());k>0;k--){
            const a=(roll()*2-1)*p.long*.8,b=(roll()*2-1)*p.wide*.8,x=p.x+p.cos*a-p.sin*b,z=p.z+p.sin*a+p.cos*b
            toss({x,y:bottom+.02,z,radius:.01,speed:.15,direction:[0,-1,0],spread:.2,amount:1,size:.004})
            push({x,z,radius:.025,lift:-.012,spread:0,foam:0})
          }
        }
      }
    }
    bodies.sort((a,b)=>b.weight-a.weight)
    if(bodies.length>MAX_BODIES)bodies.length=MAX_BODIES
    return bodies
  }
  return {follow,unfollow:object=>list.delete(object),splash,update,get busy(){return list.size+later.length>0},clear(){list.clear();later.length=0},most:{bodies:MAX_BODIES,pushes:MAX_IMPULSES}}
}
