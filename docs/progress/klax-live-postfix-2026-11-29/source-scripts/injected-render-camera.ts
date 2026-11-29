const tabs=await(await fetch('http://127.0.0.1:9608/json')).json();const t=tabs.find((t:any)=>t.type==='page'&&t.url.includes('http'));
const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
ws.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression:`(()=>{const a=globalThis.__klaxSamples;a.push=function(row){if(row.camera)row.camera.renderFrame=structuredClone(__bh.renderer.lastCam);return Array.prototype.push.call(this,row)};return {at:Date.now(),frameAvailable:!!__bh.renderer.lastCam,keys:Object.keys(__bh.renderer.lastCam??{})}})()`,returnByValue:true}}));
await new Promise(r=>ws.onmessage=e=>{console.log(e.data);r(null)});ws.close();
