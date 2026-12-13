import { createECDH } from 'node:crypto';

export function isValidVapidSubject(value: string) {
  if (!value || value.length > 2048) return false;
  if (value.startsWith('mailto:')) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.slice(7));
  if (!value.startsWith('https://')) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function isValidVapidKeyPair(publicKey: string, privateKey: string) {
  if (!/^[A-Za-z0-9_-]{80,100}$/.test(publicKey) || !/^[A-Za-z0-9_-]{40,60}$/.test(privateKey)) return false;
  try {
    const publicBytes = Buffer.from(publicKey, 'base64url');
    const privateBytes = Buffer.from(privateKey, 'base64url');
    if (publicBytes.length !== 65 || publicBytes[0] !== 4 || privateBytes.length !== 32) return false;
    const key = createECDH('prime256v1');
    key.setPrivateKey(privateBytes);
    return key.getPublicKey(undefined, 'uncompressed').equals(publicBytes);
  } catch {
    return false;
  }
}
