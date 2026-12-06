const { test } = require('node:test');
const assert = require('node:assert/strict');
const { gzipSync, brotliCompressSync } = require('node:zlib');
const { encodeSession, decodeSession, parseSessions, importedSession } = require('../core/session-token');
const fixture = { 'creds.json': JSON.stringify({ me: { id: '0000000000@s.whatsapp.net' }, noiseKey: { type: 'Buffer', data: 'dGVzdA==' } }), 'test-key.json': '{"test":true}', 'app-state-sync-key-base64/key=.json': '{"test":true}' };

test('portable session round-trips and imports under a short database id', () => {
  const token = encodeSession(fixture);
  assert.match(token, /^ASLNS~v[12]_/);
  assert.deepEqual(decodeSession(token), fixture);
  const [id, legacy] = parseSessions(`${token},RGNK~legacy-test`);
  assert.equal(id.length, 38); assert.equal(legacy, 'legacy-test');
  assert.deepEqual(importedSession(id), fixture);
});
test('malformed and unlinked sessions are rejected', () => {
  assert.throws(() => decodeSession('ASLNS~not-a-session'));
  assert.throws(() => decodeSession(encodeSession({ 'creds.json': '{}' })));
  assert.throws(() => parseSessions('placeholder'));
});
test('compressed oversized payloads and invalid key paths are rejected', () => {
  assert.throws(() => decodeSession('ASLNS~v1_' + gzipSync('x'.repeat(3 * 1024 * 1024)).toString('base64url')));
  assert.throws(() => decodeSession(encodeSession({ ...fixture, '../outside.json': '{}' })));
});

test('original v1 session codes stay compatible', () => {
  const old = 'ASLNS~v1_' + gzipSync(JSON.stringify({format:'aslns-session-v1',files:fixture})).toString('base64url');
  assert.deepEqual(decodeSession(old), fixture);
});
test('compact sessions preserve all key data and are shorter', () => {
  const files={...fixture};
  for(let i=0;i<100;i++) files[`pre-key-${i}.json`]=JSON.stringify({public:{type:'Buffer',data:Buffer.alloc(32,i).toString('base64')},private:{type:'Buffer',data:Buffer.alloc(32,100+i).toString('base64')}});
  const old = 'ASLNS~v1_' + gzipSync(JSON.stringify({format:'aslns-session-v1',files})).toString('base64url');
  const compact=encodeSession(files);
  assert.ok(compact.length<old.length);assert.deepEqual(decodeSession(compact),files);
});
test('v2 decompression is bounded and malformed payloads are rejected',()=>{
  assert.throws(()=>decodeSession('ASLNS~v2_'+brotliCompressSync('x'.repeat(3*1024*1024)).toString('base64url')));
  for(const value of ['null','[]','{}']) assert.throws(()=>decodeSession('ASLNS~v2_'+brotliCompressSync(value).toString('base64url')));
});
