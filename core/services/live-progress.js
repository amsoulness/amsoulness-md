const {card}=require('../presentation');
const labels={working:'⚙️ Working on your request',searching:'🔎 Searching for a match',downloading:'📥 Downloading source media',processing:'🎨 Processing your file',uploading:'📤 Sending to WhatsApp',done:'✅ Delivery confirmed',returned:'↳ Command returned',error:'⚠️ Could not finish'};
function createProgress(message,{clock=Date.now,setTimer=setTimeout,clearTimer=clearTimeout,setTicker=setInterval,clearTicker=clearInterval}={}){
 let key=null,stage='working',detail='',closed=false,hasOutput=false,explicit=false,revision=0,started=false;
 let chain=Promise.resolve(),delay=null,ticker=null;const began=clock(),trail=[];
 const render=()=>card('LIVE STATUS',`*CURRENT STEP ✦*\n${labels[stage]||labels.working}${detail?'\n'+detail:''}${trail.length?'\n\n*TASK TRAIL 🧭*\n'+trail.map(name=>'◇ '+labels[name]).join('\n'):''}\n\n⏱️ *Elapsed* · ${Math.max(0,Math.floor((clock()-began)/1000))}s\n${closed?'':'_One task. One live card. Updates appear here._'}`.trim(),'AMSOULNESS · LIVE TASK');
 const write=(force=false)=>{
  const version=++revision;
  chain=chain.then(async()=>{
   if(version<revision&&!force)return;
   if(!explicit&&hasOutput&&!key)return;
   try{
    const text=render();
    if(key)await message.client.sendMessage(message.jid,{text,edit:key},{aslnsProgress:true});
    else {const sent=await message.client.sendMessage(message.jid,{text},{quoted:message.data,aslnsProgress:true});key=sent?.key||null;}

   }catch{/* Progress transport must never cancel the actual task. */}
  });return chain;
 };
 const stop=()=>{closed=true;if(delay)clearTimer(delay);if(ticker)clearTicker(ticker);delay=null;ticker=null;};
 const api={
  start(){if(started)return api;started=true;delay=setTimer(()=>{if(!closed&&(!hasOutput||key))void write();},3000);delay?.unref?.();ticker=setTicker(()=>{if(!closed&&key)void write();},15000);ticker?.unref?.();return api;},
  output(){hasOutput=true;},
  observe(payload,result){
   if(closed||explicit)return;
   hasOutput=true;
   const raw=typeof payload?.text==='string'?payload.text:'';
   const plain=raw.replace(/^[\s*_`\p{Extended_Pictographic}\uFE0F]+/u,'');
   const match=/^(searching|fetching|downloading|processing|converting|rendering|uploading|sending|working)(?:\s|[.…:])/i.exec(plain);
   const ongoing=match&&!/failed|error|could not|cannot|unable/i.test(plain);
   if(payload?.edit&&key&&payload.edit.id===key.id&&!ongoing){key=null;return;}
   if(ongoing&&(result?.key||payload.edit)){
    key=payload.edit||result.key;
    const word=match[1].toLowerCase();
    stage=['searching','fetching'].includes(word)?'searching':['uploading','sending'].includes(word)?'uploading':['processing','converting','rendering'].includes(word)?'processing':word==='downloading'?'downloading':'working';
    detail=plain.replace(/[\r\n]+/g,' ').slice(0,160);
   }
  },
  adopt(status){if(status?.key)key=status.key;return api;},
  async stage(name,text=''){if(closed)return;explicit=true;stage=Object.hasOwn(labels,name)?name:'working';if(!trail.includes(stage))trail.push(stage);detail=String(text).replace(/[\r\n]+/g,' ').slice(0,160);return write(true);},
  async finish(text){if(closed)return chain;stop();await chain;if(!key)return chain;stage=text?'done':'returned';detail=text||'See the command response in this chat for the result.';return write(true);},
  async fail(text='The task stopped. Check the bot response for details.'){if(closed)return chain;stop();await chain;if(!key)return chain;stage='error';detail=String(text).slice(0,250);return write(true);},
  async dispose(){stop();await chain;},
 };
 return api;
}
function ensureProgress(message){return message.progress||(message.progress=createProgress(message).start());}
async function withLiveProgress(message,run){
 const progress=ensureProgress(message).start();
 try{const result=await run();await progress.finish();return result;}catch(error){await progress.fail();throw error;}finally{await progress.dispose();}
}
module.exports={createProgress,ensureProgress,withLiveProgress};
