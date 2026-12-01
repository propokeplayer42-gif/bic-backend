import path from 'node:path';

const rel = (p) => path.resolve(process.cwd(), p);

export const config = {
  port: Number(process.env.PORT) || 4000,
  jwtSecret: process.env.JWT_SECRET || 'secreto-solo-para-desarrollo',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()),
  /** Detrás de Nginx/Cloudflare: número de proxies de confianza, para que req.ip sea la IP real del cliente. */
  trustProxy: Number(process.env.TRUST_PROXY) || 0,
  dbFile: rel(process.env.DB_FILE || './data/db.json'),
  /** Un operador solo puede eliminar etiquetas propias generadas dentro de esta ventana (su turno). */
  horasTurno: 12,
};
