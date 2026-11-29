import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/** RNF-05: las contraseñas se guardan cifradas (scrypt con sal aleatoria), nunca en texto plano. */
export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  const [alg, salt, hash] = String(stored).split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const esperado = Buffer.from(hash, 'hex');
  const calculado = scryptSync(password, salt, esperado.length);
  return timingSafeEqual(esperado, calculado);
}
