import { b64u, encryptPayload, unb64u, vapidAuth } from './webpush';
import { cleanReminders, cleanSub, due, upsert } from './worker';

const enc = new TextEncoder();
const subtle = crypto.subtle;

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, bytes: number) {
  const key = await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

/** Déchiffre comme le ferait le navigateur (RFC 8291), indépendamment du code testé. */
async function decrypt(body: Uint8Array<ArrayBuffer>, ua: CryptoKeyPair, auth: Uint8Array<ArrayBuffer>): Promise<string> {
  const salt = body.slice(0, 16);
  const idlen = body[20];
  const asPublic = body.slice(21, 21 + idlen);
  const cipher = body.slice(21 + idlen);
  const uaPublic = new Uint8Array(await subtle.exportKey('raw', ua.publicKey));
  const asKey = await subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: asKey }, ua.privateKey, 256));
  const info = new Uint8Array([...enc.encode('WebPush: info\0'), ...uaPublic, ...asPublic]);
  const ikm = await hkdf(auth, ecdh, info, 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, cipher));
  expect(plain[plain.length - 1]).toBe(2);
  return new TextDecoder().decode(plain.slice(0, -1));
}

describe('web push', () => {
  it('chiffre un message que le navigateur sait relire', async () => {
    const ua = (await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const sub = {
      endpoint: 'https://web.push.apple.com/abc',
      keys: { p256dh: b64u(new Uint8Array(await subtle.exportKey('raw', ua.publicKey))), auth: b64u(auth) },
    };
    const msg = JSON.stringify({ title: 'Dhuhr', body: 'Maintenant · 13:02 éàç' });
    const body = await encryptPayload(sub, msg);
    expect(body.length).toBeLessThan(4096);
    expect(await decrypt(body, ua, auth)).toBe(msg);
  });

  it('signe un jeton VAPID vérifiable', async () => {
    const kp = (await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const publicKey = b64u(new Uint8Array(await subtle.exportKey('raw', kp.publicKey)));
    const privateJwk = await subtle.exportKey('jwk', kp.privateKey);
    const h = await vapidAuth('https://web.push.apple.com/x/y', { publicKey, privateJwk, subject: 'https://example.org' }, 0);
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h)!;
    expect(m[4]).toBe(publicKey);
    expect(JSON.parse(new TextDecoder().decode(unb64u(m[2])))).toEqual({ aud: 'https://web.push.apple.com', exp: 43200, sub: 'https://example.org' });
    const ok = await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, kp.publicKey, unb64u(m[3]), enc.encode(`${m[1]}.${m[2]}`));
    expect(ok).toBe(true);
  });
});

describe('serveur', () => {
  const keys = { p256dh: 'a', auth: 'b' };

  it("n'accepte que les vrais services push", () => {
    expect(cleanSub({ endpoint: 'https://web.push.apple.com/x', keys })).not.toBeNull();
    expect(cleanSub({ endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys })).not.toBeNull();
    expect(cleanSub({ endpoint: 'https://evil.com/web.push.apple.com', keys })).toBeNull();
    expect(cleanSub({ endpoint: 'https://evilfcm.googleapis.com.evil.com/x', keys })).toBeNull();
    expect(cleanSub({ endpoint: 'http://web.push.apple.com/x', keys })).toBeNull();
    expect(cleanSub({ endpoint: 'https://web.push.apple.com/x' })).toBeNull();
  });

  it('garde les rappels futurs valides, triés', () => {
    const r = cleanReminders(
      [
        { at: 300, title: 'B', body: '' },
        { at: 100, title: 'passé', body: '' },
        { at: 200, title: 'A', body: 'x' },
        { at: 400, title: '', body: '' },
      ],
      150,
    );
    expect(r?.map((x) => x.title)).toEqual(['A', 'B']);
    expect(cleanReminders('x', 0)).toBeNull();
  });

  it('envoie chaque rappel une seule fois, à sa minute', () => {
    const t = 1_000_000_020_000 - (1_000_000_020_000 % 60_000);
    const list = [{ at: t, title: 'pile', body: '' }, { at: t - 60_000, title: 'minute avant', body: '' }, { at: t + 1, title: 'après', body: '' }];
    expect(due(list, t).map((r) => r.title)).toEqual(['pile']);
    expect(due(list, t - 60_000).map((r) => r.title)).toEqual(['minute avant']);
  });

  it('remplace un appareil et oublie le plus ancien au-delà de 20', () => {
    let s = {};
    for (let i = 0; i < 21; i++) s = upsert(s, { endpoint: `e${i}`, keys }, [], i);
    expect(Object.keys(s)).toHaveLength(20);
    expect(s).not.toHaveProperty('e0');
    s = upsert(s, { endpoint: 'e5', keys }, [{ at: 1, title: 't', body: '' }], 99);
    expect(Object.keys(s)).toHaveLength(20);
  });
});
