/**
 * 관리자 세션·비밀번호 암호화 헬퍼 (Edge 런타임, WebCrypto 전용)
 * - 비밀번호: PBKDF2-SHA256 해시 (`pbkdf2$반복수$salt$hash`)
 * - 세션 쿠키: `userId.만료시각.HMAC서명` — 서명 키에 저장된 비밀번호 해시가 들어가므로
 *   비밀번호를 바꾸면 기존 세션이 모두 무효화된다.
 */

const encoder = new TextEncoder();
const PBKDF2_ITERATIONS = 100_000; // Cloudflare Workers 상한
const HASH_PREFIX = 'pbkdf2';

export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

function toBase64Url(bytes: Uint8Array) {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string) {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

export function timingSafeEqual(a: string, b: string) {
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  let diff = left.length ^ right.length;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ (right[i] ?? 0);
  return diff === 0;
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256);
  return new Uint8Array(bits);
}

export function isHashedPassword(stored: string) {
  return stored.startsWith(`${HASH_PREFIX}$`);
}

export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `${HASH_PREFIX}$${PBKDF2_ITERATIONS}$${toBase64Url(salt)}$${toBase64Url(hash)}`;
}

/** 해시된 값과 레거시 평문 저장값을 모두 검증한다 (평문은 로그인 성공 시 해시로 교체). */
export async function verifyPassword(password: string, stored: string) {
  if (!isHashedPassword(stored)) return timingSafeEqual(password, stored);

  const [, iterations, salt, hash] = stored.split('$');
  if (!iterations || !salt || !hash) return false;
  try {
    const derived = await pbkdf2(password, fromBase64Url(salt), Number(iterations));
    return timingSafeEqual(toBase64Url(derived), hash);
  } catch {
    return false;
  }
}

async function sign(payload: string, keyMaterial: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(keyMaterial),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return toBase64Url(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(payload))));
}

export async function createSessionToken(userId: string, passwordHash: string, secret: string) {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS;
  const payload = `${userId}.${expiresAt}`;
  return `${payload}.${await sign(payload, `${secret}:${passwordHash}`)}`;
}

/** 토큰을 분해하고 만료를 확인한다 (서명 검증은 verifySessionToken). */
export function parseSessionToken(token: string) {
  const sigAt = token.lastIndexOf('.');
  const expAt = token.lastIndexOf('.', sigAt - 1);
  if (sigAt <= 0 || expAt <= 0) return null;

  const userId = token.slice(0, expAt);
  const expiresAt = Number(token.slice(expAt + 1, sigAt));
  if (!userId || !Number.isFinite(expiresAt) || expiresAt * 1000 < Date.now()) return null;

  return { userId, payload: token.slice(0, sigAt), signature: token.slice(sigAt + 1) };
}

export async function verifySessionToken(
  parsed: NonNullable<ReturnType<typeof parseSessionToken>>,
  passwordHash: string,
  secret: string,
) {
  return timingSafeEqual(await sign(parsed.payload, `${secret}:${passwordHash}`), parsed.signature);
}
