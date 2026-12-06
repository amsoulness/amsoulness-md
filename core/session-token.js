const { gzipSync, gunzipSync, brotliCompressSync, brotliDecompressSync, constants } = require('node:zlib');
const { createHash } = require('node:crypto');
const imported = new Map();
const LIMIT = 2 * 1024 * 1024;

function encodeSession(fileMap) {
  const raw = JSON.stringify({ format: 'aslns-session-v1', files: fileMap });
  if (Buffer.byteLength(raw) > LIMIT) throw new Error('Session is too large');
  const legacy = 'ASLNS~v1_' + gzipSync(raw, { level: 9 }).toString('base64url');
  const compact = 'ASLNS~v2_' + brotliCompressSync(JSON.stringify(fileMap), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT },
  }).toString('base64url');
  // Retain every key byte; never enlarge incompressible sessions.
  return compact.length < legacy.length ? compact : legacy;
}

function decodeSession(token) {
  if (typeof token !== 'string') throw new Error('Invalid Amsoulness session');
  const body = token.replace(/^ASLNS~/, '');
  if (!/^v[12]_[A-Za-z0-9_-]+$/.test(body) || body.length > LIMIT) throw new Error('Invalid Amsoulness session');
  const bytes = Buffer.from(body.slice(3), 'base64url');
  const data = body.startsWith('v2_')
    ? { format: 'aslns-session-v1', files: JSON.parse(brotliDecompressSync(bytes, { maxOutputLength: LIMIT }).toString()) }
    : JSON.parse(gunzipSync(bytes, { maxOutputLength: LIMIT }).toString());
  if (!data || data.format !== 'aslns-session-v1' || !data.files || typeof data.files['creds.json'] !== 'string') throw new Error('Invalid session data');
  const creds = JSON.parse(data.files['creds.json']);
  if (!creds.me?.id) throw new Error('Session has no linked account');
  for (const [name, value] of Object.entries(data.files)) {
    // Key identifiers can contain base64 slashes. These names are never used as
    // filesystem paths; retain them exactly for the bot's in-memory/SQL store.
    if ((name !== 'creds.json' && !/^[a-z][a-z0-9-]*-.+\.json$/i.test(name)) || name.includes('\\') || name.includes('\0') || typeof value !== 'string') throw new Error('Invalid session key');
  }
  return data.files;
}

function parseSessions(raw) {
  imported.clear();
  return String(raw || '').split(',').map(s => s.trim()).filter(Boolean).map(token => {
    if (token.startsWith('ASLNS~')) {
      const files = decodeSession(token);
      const id = 'aslns-' + createHash('sha256').update(token).digest('hex').slice(0, 32);
      imported.set(id, files);
      return id;
    }
    const parts = token.split('~');
    if (parts.length !== 2 || !parts[1].trim()) throw new Error('SESSION must contain a valid ASLNS or upstream session string');
    return parts[1].trim();
  });
}

module.exports = { encodeSession, decodeSession, parseSessions, importedSession: id => imported.get(id) };
