'use strict';
/**
 * Pengirim Web Push tanpa pustaka luar: enkripsi isi "aes128gcm" (RFC 8291/8188) dan otorisasi VAPID (RFC 8292).
 * Memakai WebCrypto, sehingga berjalan sama di Edge Function (Deno) dan Node.
 *
 * Kunci VAPID: publik = titik P-256 mentah (65 byte, base64url), privat = komponen "d" JWK (base64url).
 */
const nodeCrypto = require('node:crypto');

const subtle = () => (globalThis.crypto && globalThis.crypto.subtle) || nodeCrypto.webcrypto.subtle;
const randomBytes = (n) => new Uint8Array(nodeCrypto.randomBytes(n));
const enc = new TextEncoder();
const b64u = (buf) => Buffer.from(buf).toString('base64url');
const unb64u = (s) => new Uint8Array(Buffer.from(String(s || ''), 'base64url'));
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

async function hmac(key, data) {
  const k = await subtle().importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await subtle().sign('HMAC', k, data));
}

const VAPID = { publicKey: '', privateKey: '', subject: '', signKey: null };
function configure(c) {
  VAPID.publicKey = String(c.publicKey || '').trim();
  VAPID.privateKey = String(c.privateKey || '').trim();
  VAPID.subject = String(c.subject || '').trim();
  VAPID.signKey = null;
}
const enabled = () => !!(VAPID.publicKey && VAPID.privateKey && VAPID.subject);

async function signingKey() {
  if (!VAPID.signKey) {
    const pub = unb64u(VAPID.publicKey);
    if (pub.length !== 65 || pub[0] !== 4) throw new Error('VAPID_PUBLIC_KEY tidak valid.');
    VAPID.signKey = await subtle().importKey('jwk', {
      kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33)), d: VAPID.privateKey, ext: true
    }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  }
  return VAPID.signKey;
}

/** Header Authorization VAPID untuk layanan push tujuan (aud = origin endpoint). */
async function vapidHeader(endpoint) {
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({
    aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: VAPID.subject
  })));
  // WebCrypto memberi tanda tangan ECDSA dalam bentuk r||s, persis format JWS ES256.
  const sig = await subtle().sign({ name: 'ECDSA', hash: 'SHA-256' }, await signingKey(), enc.encode(head + '.' + claims));
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${VAPID.publicKey}`;
}

/** Mengenkripsi isi untuk satu langganan (RFC 8291), satu record aes128gcm. */
async function encrypt(p256dh, authSecret, plaintext) {
  const uaPublic = unb64u(p256dh), auth = unb64u(authSecret);
  if (uaPublic.length !== 65 || auth.length < 16) throw new Error('Kunci langganan tidak valid.');
  const local = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await subtle().exportKey('raw', local.publicKey));
  const uaKey = await subtle().importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await subtle().deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));

  const prkKey = await hmac(auth, ecdh);
  const ikm = await hmac(prkKey, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic, new Uint8Array([1])));
  const salt = randomBytes(16);
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);

  const key = await subtle().importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const record = concat(enc.encode(plaintext), new Uint8Array([2])); // 0x02 = record terakhir
  const cipher = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: nonce }, key, record));

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);
}

/**
 * Mengirim satu notifikasi. sub: { endpoint, p256dh, auth }. Hasil: { ok, gone, status }.
 * gone = langganan sudah tidak berlaku (404/410) dan sebaiknya dihapus.
 */
async function send(sub, payload, opts = {}) {
  if (!enabled()) return { ok: false, gone: false, status: 0 };
  const body = await encrypt(sub.p256dh, sub.auth, JSON.stringify(payload));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs || 8000);
  try {
    const r = await fetch(sub.endpoint, {
      method: 'POST', body, signal: ctrl.signal,
      headers: {
        Authorization: await vapidHeader(sub.endpoint),
        'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
        TTL: String(opts.ttl || 86400), Urgency: opts.urgency || 'normal'
      }
    });
    await r.arrayBuffer().catch(() => null);
    return { ok: r.status >= 200 && r.status < 300, gone: r.status === 404 || r.status === 410, status: r.status };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { configure, enabled, send, encrypt, vapidHeader, publicKey: () => VAPID.publicKey };
