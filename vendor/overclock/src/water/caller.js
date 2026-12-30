// A function out of a longer WGSL text as a node:
//
//   const call = caller(wgsl(text)), read = call('water_read')
//   read({p, foot, …})                its parameters by name, in any order
//
// What parameters it has is read from the text itself. A second list of them
// beside the call would fall out of step with it one day, and then the shader
// does not compile and there is no water.
import {wgslFn} from "../../three/build/three.tsl.js"

export const caller=code=>{
  const text=code.code.replace(/\/\/.*$/gm,'')
  return name=>{
    const found=new RegExp(`\\bfn\\s+${name}\\s*\\(([^)]*)\\)\\s*->\\s*([^{]+?)\\s*\\{`).exec(text)
    if(!found)throw Error(`There is no function ${name} in this WGSL`)
    const names=[...found[1].matchAll(/(\w+)\s*:/g)].map(m=>m[1])
    const node=wgslFn(`fn ${name}_(${found[1]}) -> ${found[2]} { return ${name}(${names.join(', ')}); }`,[code])
    return Object.assign(given=>{
      const missing=names.filter(n=>given[n]===undefined)
      if(missing.length)throw Error(`${name} is called without ${missing.join(', ')}`)
      return node(given)
    },{names})
  }
}
