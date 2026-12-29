// Bends the waves of a sea on its ground beside the page (sea-ground.js).
import {seaMap} from './sea.js'
import {packMap} from './sea-ground.js'

onmessage=({data:{state,grid,outer}})=>{
  try{
    const map=seaMap({state,...grid,outer});map.packed=packMap(map);map.shallow=null
    postMessage(map,[map.lag,map.gain,map.surf,map.sill,map.worn,map.tall,map.loose,map.open,map.lee,map.packed.more,map.packed.surf].map(v=>v.buffer))
  }catch(error){postMessage({error:String(error?.stack??error)})}
}
