import path from 'node:path';

const rel = (p) => path.resolve(process.cwd(), p);
const SECRETO_DEV = 'secreto-solo-para-desarrollo';

export const config = {
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT) || 4000,
  jwtSecret: process.env.JWT_SECRET || SECRETO_DEV,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()),
  /** Detrás de Nginx/Cloudflare: número de proxies de confianza, para que req.ip sea la IP real del cliente. */
  trustProxy: Number(process.env.TRUST_PROXY) || 0,
  /** Base de datos externa. Sin MONGODB_URI se usa un archivo local (solo desarrollo). */
  mongoUri: process.env.MONGODB_URI || '',
  mongoDb: process.env.MONGODB_DB || 'bic',
  dbFile: rel(process.env.DB_FILE || './data/db.json'),
  /** Contraseñas de los usuarios iniciales; en producción son obligatorias si la base está vacía. */
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD || '',
  seedOperadorPassword: process.env.SEED_OPERADOR_PASSWORD || '',
  /** Un operador solo puede eliminar etiquetas propias generadas dentro de esta ventana (su turno). */
  horasTurno: 12,
};

/** En producción no se arranca con valores de desarrollo: falla pronto y con un mensaje claro. */
export function validarProduccion(c = config) {
  if (!c.isProd) {
    if (c.jwtSecret === SECRETO_DEV) console.warn('⚠  JWT_SECRET no está definido; usando un secreto de desarrollo.');
    return;
  }
  const faltas = [];
  if (!c.mongoUri) faltas.push('MONGODB_URI (en producción los datos van en una base externa)');
  if (c.jwtSecret === SECRETO_DEV || c.jwtSecret.startsWith('cambia-este') || c.jwtSecret.length < 24) {
    faltas.push('JWT_SECRET (mínimo 24 caracteres y distinto del de ejemplo; genera uno con: openssl rand -hex 32)');
  }
  if (c.corsOrigin.some((o) => o.includes('localhost'))) faltas.push('CORS_ORIGIN (apunta al subdominio del frontend, no a localhost)');
  if (faltas.length) throw new Error(`Configuración de producción incompleta. Define: ${faltas.join('; ')}.`);
}
