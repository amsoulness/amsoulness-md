const { randomBytes, createHash } = require('node:crypto');
const nonce = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('base64url');
const PREFIX = '/api/cloud/heroku/oauth';

// Short-lived, process-local capabilities. No provider tokens enter URLs or the browser.
function createHerokuOAuth({ fetchImpl = fetch, clock = Date.now, config = process.env } = {}) {
  const states = new Map(), tickets = new Map(), connections = new Map(), limits = new Map();
  const origins = new Set((config.ALLOWED_ORIGINS || 'https://aslns.online,https://www.aslns.online').split(',').map(x => x.trim()));
  const enabled = () => Boolean(config.HEROKU_OAUTH_CLIENT_ID && config.HEROKU_OAUTH_CLIENT_SECRET && /^https:\/\//.test(config.HEROKU_OAUTH_CALLBACK_URL || ''));
  const sweep = setInterval(() => { for (const map of [states,tickets,connections,limits]) for (const [key,r] of map) if (r.expiresAt < clock()) map.delete(key); },10000); sweep.unref();
  function consume(id, origin) {
    const r = connections.get(id);
    if (!r || r.expiresAt < clock() || r.origin !== origin) throw new Error('Heroku connection expired. Connect again.');
    connections.delete(id);
    return r.token;
  }
  async function handle(req,res,send) {
    const url = new URL(req.url, 'https://localhost');
    if (!url.pathname.startsWith(PREFIX)) return false;
    const redirect = location => { res.writeHead(303, { Location:location }); res.end(); };
    try {
      if (url.pathname === PREFIX+'/config' && req.method === 'GET') { send(200,{available:enabled()}); return true; }
      if (!enabled()) { send(503,{error:'Heroku sign-in is not configured yet. Use manual credentials.'}); return true; }
      if (url.pathname === PREFIX+'/start' && req.method === 'GET') {
        const origin = url.searchParams.get('origin'), challenge = url.searchParams.get('challenge');
        if (!origins.has(origin) || !/^[A-Za-z0-9_-]{43}$/.test(challenge || '')) throw new Error('Invalid connection request.');
        const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0];
        let bucket = limits.get(ip);
        if (!bucket || bucket.expiresAt < clock()) { if(limits.size>=10000) throw new Error('Please try again shortly.'); limits.set(ip,bucket={count:0,expiresAt:clock()+600000}); }
        if (++bucket.count > 10 || states.size+tickets.size+connections.size >= 100) throw new Error('Please try again shortly.');
        const state = nonce(), browser = nonce();
        states.set(state,{origin,challenge,browser,expiresAt:clock()+10*60000});
        res.setHeader('Set-Cookie',`aslns_heroku_state=${browser}; HttpOnly; Secure; SameSite=Lax; Path=${PREFIX}; Max-Age=600`);
        const target = new URL('https://id.heroku.com/oauth/authorize');
        target.search = new URLSearchParams({client_id:config.HEROKU_OAUTH_CLIENT_ID,response_type:'code',scope:'global',state}).toString();
        redirect(target.href); return true;
      }
      if (url.pathname === PREFIX+'/callback' && req.method === 'GET') {
        const state = url.searchParams.get('state'), r = states.get(state);
        const cookie = String(req.headers.cookie || '').split(';').map(x=>x.trim()).find(x=>x.startsWith('aslns_heroku_state='))?.slice('aslns_heroku_state='.length);
        if (!r || r.expiresAt < clock() || cookie !== r.browser) throw new Error('This sign-in expired. Return to ASLNS and connect again.');
        states.delete(state);
        res.setHeader('Set-Cookie',`aslns_heroku_state=; HttpOnly; Secure; SameSite=Lax; Path=${PREFIX}; Max-Age=0`);
        const back = r.origin+'/session/deploy/heroku';
        if (url.searchParams.has('error')) { redirect(back+'#heroku_error=denied'); return true; }
        const code=url.searchParams.get('code');
        if (!code || code.length>2048) throw new Error('Heroku did not return a valid code.');
        try {
          const response = await fetchImpl('https://id.heroku.com/oauth/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',code,client_secret:config.HEROKU_OAUTH_CLIENT_SECRET}).toString()});
          if (!response.ok) throw new Error();
          const data=await response.json();
          if(typeof data.access_token!=='string' || data.access_token.length<20 || !(Number(data.expires_in)>60)) throw new Error();
          const ticket=nonce();
          tickets.set(ticket,{origin:r.origin,challenge:r.challenge,token:data.access_token,expiresAt:clock()+60000,tokenExpiresAt:clock()+Math.min(Number(data.expires_in)*1000,15*60000)});
          // Refresh tokens are intentionally discarded; ASLNS does not retain ongoing account access.
          redirect(back+'#heroku_ticket='+ticket);
        } catch { redirect(back+'#heroku_error=exchange'); }
        return true;
      }
      if (url.pathname === PREFIX+'/ticket' && req.method === 'POST') {
        let raw=''; for await(const chunk of req){raw+=chunk;if(raw.length>2048) throw new Error('Invalid request.');}
        const data=JSON.parse(raw), r=tickets.get(data.ticket);
        if (!r || r.expiresAt<clock() || r.origin!==req.headers.origin || typeof data.verifier!=='string' || data.verifier.length>128 || digest(data.verifier)!==r.challenge) throw new Error('Connection expired or belongs to another browser. Connect again.');
        tickets.delete(data.ticket);
        const id=nonce();connections.set(id,{token:r.token,origin:r.origin,expiresAt:r.tokenExpiresAt});
        send(200,{id,expiresAt:r.tokenExpiresAt});return true;
      }
      if (url.pathname === PREFIX+'/connection' && req.method === 'DELETE') {
        const id=String(req.headers.authorization || '').replace(/^Bearer /,'');
        const r=connections.get(id);if(r && r.origin===req.headers.origin) connections.delete(id);
        send(200,{ok:true});return true;
      }
      send(404,{error:'Not found'});return true;
    } catch { send(400,{error:'Heroku connection could not be completed. Return to ASLNS and connect again.'});return true; }
  }
  return {handle,consume,close(){clearInterval(sweep);for(const map of [states,tickets,connections,limits])map.clear();}};
}
module.exports={createHerokuOAuth};
