const {test}=require('node:test');const assert=require('node:assert/strict');
const {mergeJSON,eligible,branded}=require('../scripts/sync-upstream.cjs');

test('source attribution is retained without allowing new runtime stock branding',()=>{
 const {brandingCount}=require('../scripts/sync-upstream.cjs');
 const header='// Copyright (C) 2021-2026 Sourav K (souravkl11)\n//\n// Part of Raganork-MD, free software under version 3 of the GNU General Public\n// License with additional terms. See the LICENSE and NOTICE files.\n';
 assert.equal(brandingCount(header),0);
 assert.equal(branded(header),header);
 assert.equal(brandingCount(header+'const title = "Raganork";'),1);
 assert.equal(brandingCount(header+'const url = "https://raganork.site";'),1);
});
test('automatic sync retains custom identity and combines nonoverlapping upstream settings',()=>{assert.deepEqual(mergeJSON({name:'original',v:1},{name:'Amsoulness',v:1},{name:'original',v:2}),{name:'Amsoulness',v:2});});
test('conflicting custom settings stop automatic sync',()=>{assert.throws(()=>mergeJSON({v:1},{v:2},{v:3}),/Manual review/);});
test('upstream deletions preserve custom keys and delete unchanged keys',()=>{assert.deepEqual(mergeJSON({a:1,b:2},{a:1,b:3,c:4},{}),{b:3,c:4});});
test('LICENSE, notices, docs, automation and custom deployment code stay outside the sync scope',()=>{for(const name of ['LICENSE','NOTICE','readme.md','.github/workflows/upstream-sync.yml','session-service/server.js','plugins/LICENSE'])assert.equal(eligible(name),false,name);assert.equal(eligible('core/pipeline/dispatcher.js'),true);assert.equal(eligible('plugins/pdf.js'),true);});
test('new updater URLs and startup announcements use Amsoulness',()=>{assert.equal(branded('Raganork started! https://github.com/souravkl11/raganork-md.git'),'Amsoulness started! https://github.com/amsoulness/amsoulness-md.git');});

test('Amsoulness releases advance independently of upstream numbering',()=>{const {nextVersion}=require('../scripts/sync-upstream.cjs');assert.equal(nextVersion('8.0.0'),'8.0.1');assert.equal(nextVersion('8.0.9'),'8.0.10');assert.throws(()=>nextVersion('bad'),/valid release/);});
