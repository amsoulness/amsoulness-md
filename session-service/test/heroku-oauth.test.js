const test=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {createHash}=require('node:crypto');
const {createHerokuOAuth}=require('../heroku-oauth');
const origin='https://aslns.online', verifier='browser-verifier-abcdefghijklmnopqrstuvwxyz';
const challenge=createHash('sha256').update(verifier).digest('base64url');
async function fixture(t,{enabled=true,fail=false}={}) {
 let now=100000, calls=0;
 const oauth=createHerokuOAuth({clock:()=>now,config:enabled?{HEROKU_OAUTH_CLIENT_ID:'client',HEROKU_OAUTH_CLIENT_SECRET:'private-client-secret',HEROKU_OAUTH_CALLBACK_URL:'https://backend.example/api/cloud/heroku/oauth/callback'}:{},fetchImpl:async()=>{calls++;return{ok:!fail,json:async()=>({access_token:'provider-private-token-123456789',refresh_token:'never-retained',expires_in:28800})}}});
 const server=http.createServer((req,res)=>{const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};void oauth.handle(req,res,send)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>{oauth.close();server.closeAllConnections();server.close()});
 const base=`http://127.0.0.1:${server.address().port}/api/cloud/heroku/oauth`;
 const start=async()=>{const r=await fetch(base+'/start?'+new URLSearchParams({origin,challenge}),{redirect:'manual'});return{state:new URL(r.headers.get('location')).searchParams.get('state'),cookie:r.headers.get('set-cookie').split(';')[0]}};
 const callback=async(s,extra='code=auth-code')=>fetch(base+'/callback?state='+s.state+'&'+extra,{headers:{cookie:s.cookie},redirect:'manual'});
 const redeem=async(ticket,v=verifier,o=origin)=>fetch(base+'/ticket',{method:'POST',headers:{Origin:o},body:JSON.stringify({ticket,verifier:v})});
 return{base,start,callback,redeem,oauth,calls:()=>calls,advance:ms=>now+=ms};
}
test('disabled configuration does not expose a broken connect flow',async t=>{const f=await fixture(t,{enabled:false});assert.deepEqual(await(await fetch(f.base+'/config')).json(),{available:false});assert.equal((await fetch(f.base+'/start')).status,503)});
test('OAuth requires browser cookie and proof; tickets and connections are single-use',async t=>{
 const f=await fixture(t), s=await f.start();
 assert.equal((await f.callback({...s,cookie:''})).status,400);assert.equal(f.calls(),0);
 const r=await f.callback(s);assert.equal(r.status,303);const location=r.headers.get('location');assert.ok(!location.includes('provider-private'));assert.ok(!location.includes('client-secret'));
 const ticket=new URLSearchParams(new URL(location).hash.slice(1)).get('heroku_ticket');
 assert.equal((await f.redeem(ticket,'wrong')).status,400);assert.equal((await f.redeem(ticket,verifier,'https://evil.example')).status,400);
 const result=await(await f.redeem(ticket)).json();assert.ok(result.id);assert.ok(!JSON.stringify(result).includes('provider-private'));
 assert.equal((await f.redeem(ticket)).status,400);assert.equal((await f.callback(s)).status,400);assert.equal(f.calls(),1);
 assert.throws(()=>f.oauth.consume(result.id,'https://evil.example'));assert.equal(f.oauth.consume(result.id,origin),'provider-private-token-123456789');assert.throws(()=>f.oauth.consume(result.id,origin));
});
test('expiry and denial do not exchange tokens',async t=>{const f=await fixture(t),s=await f.start();f.advance(600001);assert.equal((await f.callback(s)).status,400);const next=await f.start();const r=await f.callback(next,'error=access_denied');assert.match(r.headers.get('location'),/heroku_error=denied/);assert.equal(f.calls(),0)});
test('exchange failures and untrusted origins do not leak provider details',async t=>{const f=await fixture(t,{fail:true});assert.equal((await fetch(f.base+'/start?'+new URLSearchParams({origin:'https://evil.example',challenge}))).status,400);const r=await f.callback(await f.start());assert.equal(r.headers.get('location'),origin+'/session/deploy/heroku#heroku_error=exchange')});
test('ticket expires after one minute',async t=>{const f=await fixture(t);const r=await f.callback(await f.start());const ticket=new URLSearchParams(new URL(r.headers.get('location')).hash.slice(1)).get('heroku_ticket');f.advance(60001);assert.equal((await f.redeem(ticket)).status,400)});
