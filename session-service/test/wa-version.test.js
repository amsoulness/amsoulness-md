const test=require('node:test');
const assert=require('node:assert/strict');
const {createVersionResolver}=require('../wa-version');
test('current version lookup is shared and expires',async()=>{
 let now=0,calls=0;const resolve=createVersionResolver({clock:()=>now});
 const wa={fetchLatestWaWebVersion:async()=>{calls++;return{version:[2,3000,123456],isLatest:true}}};
 await Promise.all([resolve(wa),resolve(wa)]);assert.equal(calls,1);
 await resolve(wa);assert.equal(calls,1);now=300001;await resolve(wa);assert.equal(calls,2);
});
test('obsolete fallback and malformed versions are rejected; failed lookups can retry',async()=>{
 const resolve=createVersionResolver();
 for(const result of [{version:[2,3000,1],isLatest:false},{version:[2,3],isLatest:true},{version:[2,3,'4'],isLatest:true}]) await assert.rejects(resolve({fetchLatestWaWebVersion:async()=>result}));
 assert.deepEqual(await resolve({fetchLatestWaWebVersion:async()=>({version:[2,3000,55],isLatest:true})}),[2,3000,55]);
});
