/**
 * Pure Web Crypto Web Push implementation (zero npm dependencies) for Cloudflare Workers & Node 22+.
 * Implements:
 * - RFC 8292: VAPID (ES256 P-256 JWT Authorization header)
 * - RFC 8291 + RFC 8188: aes128gcm encrypted content-coding
 * - RFC 8030: Generic Event Delivery Using HTTP Push (Apple APNs / FCM / Autopush compatible)
 */

const textEncoder = new TextEncoder();

export function bytesToBase64Url(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlToBytes(str) {
  const clean = String(str || "").trim().replace(/-/g, "+").replace(/_/g, "/");
  const pad = clean.length % 4 === 0 ? "" : "=".repeat(4 - (clean.length % 4));
  const binary = atob(clean + pad);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function concatBytes(...chunks) {
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

async function hmacSha256(keyBytes, dataBytes) {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, dataBytes));
}

async function hkdfExtractAndExpand(salt, ikm, info, length) {
  const prk = await hmacSha256(salt, ikm);
  const okm = await hmacSha256(prk, concatBytes(info, new Uint8Array([0x01])));
  return okm.slice(0, length);
}

/**
 * Generates a fresh ECDSA P-256 VAPID key pair in standard base64url raw format:
 * - publicKey: 65-byte uncompressed point (0x04 || X || Y)
 * - privateKey: 32-byte private scalar d
 */
export async function generateVapidKeys() {
  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  const pubRaw = new Uint8Array(await crypto.subtle.exportKey("raw", keyPair.publicKey));
  const privJwk = await crypto.subtle.exportKey("jwk", keyPair.privateKey);
  return {
    publicKey: bytesToBase64Url(pubRaw),
    privateKey: privJwk.d
  };
}

/**
 * Imports standard base64url VAPID publicKey (65 bytes) + privateKey (32 bytes scalar d) as ECDSA signing key.
 */
async function importVapidPrivateKey(publicKeyB64, privateKeyB64) {
  const pubBytes = base64UrlToBytes(publicKeyB64);
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error("VAPID_PUBLIC_KEY inválida (se esperan 65 bytes P-256 sin comprimir).");
  }
  const jwk = {
    kty: "EC",
    crv: "P-256",
    x: bytesToBase64Url(pubBytes.slice(1, 33)),
    y: bytesToBase64Url(pubBytes.slice(33, 65)),
    d: String(privateKeyB64 || "").trim(),
    ext: true
  };
  return crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );
}

/**
 * Creates RFC 8292 VAPID Authorization header (`vapid t=..., k=...`) for a given push endpoint.
 */
export async function createVapidAuthHeader(endpoint, { publicKey, privateKey, subject }) {
  const origin = new URL(endpoint).origin;
  const headerB64 = bytesToBase64Url(textEncoder.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600; // 12h (Apple APNs requires <= 24h)
  const payloadB64 = bytesToBase64Url(
    textEncoder.encode(
      JSON.stringify({
        aud: origin,
        exp,
        sub: subject || "mailto:octavio@centro-de-mando.app"
      })
    )
  );
  const signingInput = `${headerB64}.${payloadB64}`;
  const signingKey = await importVapidPrivateKey(publicKey, privateKey);
  const sigBuf = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    signingKey,
    textEncoder.encode(signingInput)
  );
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuf));
  return `vapid t=${signingInput}.${sigB64}, k=${publicKey}`;
}

/**
 * Encrypts a UTF-8 plaintext payload using RFC 8291 + RFC 8188 (`aes128gcm`).
 * Optional `testOverrides` (`salt`, `asKeyPair`) allow deterministic verification against RFC 8291 test vectors.
 */
export async function encryptWebPushPayload(subscription, plaintextString, testOverrides = null) {
  const uaPublicBytes = base64UrlToBytes(subscription.keys.p256dh);
  const authSecret = base64UrlToBytes(subscription.keys.auth);

  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error("Clave p256dh de suscripción inválida.");
  }
  if (authSecret.length !== 16) {
    throw new Error("Clave auth de suscripción inválida.");
  }

  const salt = testOverrides?.salt || crypto.getRandomValues(new Uint8Array(16));
  const asKeyPair = testOverrides?.asKeyPair || await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );
  const asPublicBytes = new Uint8Array(await crypto.subtle.exportKey("raw", asKeyPair.publicKey));

  const uaPublicKey = await crypto.subtle.importKey(
    "raw",
    uaPublicBytes,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );

  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: uaPublicKey }, asKeyPair.privateKey, 256)
  );

  // RFC 8291 Section 3.3: IKM = HKDF(salt=auth_secret, IKM=ecdh_secret, info="WebPush: info\0" || ua_pub || as_pub, L=32)
  const keyInfo = concatBytes(textEncoder.encode("WebPush: info\0"), uaPublicBytes, asPublicBytes);
  const ikm = await hkdfExtractAndExpand(authSecret, ecdhSecret, keyInfo, 32);

  // RFC 8291 Section 3.4: CEK (16 bytes) and NONCE (12 bytes)
  const cekBytes = await hkdfExtractAndExpand(salt, ikm, textEncoder.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonceBytes = await hkdfExtractAndExpand(salt, ikm, textEncoder.encode("Content-Encoding: nonce\0"), 12);

  const cekKey = await crypto.subtle.importKey("raw", cekBytes, { name: "AES-GCM" }, false, ["encrypt"]);
  const plaintextBytes = textEncoder.encode(String(plaintextString || ""));
  const paddedRecord = concatBytes(plaintextBytes, new Uint8Array([0x02])); // RFC 8188 final record delimiter

  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonceBytes, tagLength: 128 }, cekKey, paddedRecord)
  );

  // RFC 8188 header: salt(16) || rs(4 big-endian = 4096) || idlen(1 = 65) || keyid(65) || ciphertext
  const rsBytes = new Uint8Array(4);
  new DataView(rsBytes.buffer).setUint32(0, 4096, false);
  const idlenBytes = new Uint8Array([asPublicBytes.length]);

  return concatBytes(salt, rsBytes, idlenBytes, asPublicBytes, ciphertext);
}

/**
 * Sends a single encrypted Web Push message to a push subscription (APNs, FCM, Autopush).
 */
export async function sendWebPush(subscription, payloadObj, vapidConfig, ttlSeconds = 86400) {
  const body = await encryptWebPushPayload(subscription, JSON.stringify(payloadObj));
  const authHeader = await createVapidAuthHeader(subscription.endpoint, vapidConfig);

  const res = await fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(Math.max(60, Number(ttlSeconds) || 86400)),
      Urgency: "high"
    },
    body
  });

  const errorBody = res.ok ? "" : await res.text().catch(() => "");
  return {
    ok: res.ok,
    status: res.status,
    expired: res.status === 404 || res.status === 410,
    error: errorBody ? errorBody.slice(0, 240) : ""
  };
}
