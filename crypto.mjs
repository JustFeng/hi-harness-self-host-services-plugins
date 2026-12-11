import { CompactEncrypt, compactDecrypt, generateKeyPair, importJWK, exportJWK } from 'jose';

const algorithm = 'ECDH-ES';
const encryption = 'A256GCM';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const encoding = 'application/jose';
export const purposes = Object.freeze({
  request: 'hh-web-access-request-v1',
  response: 'hh-web-access-response-v1',
  syncRequest: 'hh-web-access-sync-request-v1',
  syncResponse: 'hh-web-access-sync-response-v1',
});

export async function newIdentity() {
  const { privateKey, publicKey } = await generateKeyPair(algorithm, { crv: 'P-256' });
  return { privateKey, publicJwk: await exportJWK(publicKey) };
}

export function publicKey(jwk) {
  if (
    jwk?.kty !== 'EC' ||
    jwk.crv !== 'P-256' ||
    !/^[A-Za-z0-9_-]{43}$/.test(jwk.x ?? '') ||
    !/^[A-Za-z0-9_-]{43}$/.test(jwk.y ?? '') ||
    Object.hasOwn(jwk, 'd')
  )
    throw new Error('Invalid transport key');
  return importJWK({ kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, algorithm);
}

export function encrypt(key, purpose, payload) {
  return new CompactEncrypt(encoder.encode(JSON.stringify(payload)))
    .setProtectedHeader({ alg: algorithm, enc: encryption, typ: purpose })
    .encrypt(key);
}

export async function decrypt(key, purpose, payload) {
  const { plaintext, protectedHeader } = await compactDecrypt(payload, key, {
    keyManagementAlgorithms: [algorithm],
    contentEncryptionAlgorithms: [encryption],
  });
  if (protectedHeader.typ !== purpose) throw new Error('Invalid transport purpose');
  return JSON.parse(decoder.decode(plaintext));
}
