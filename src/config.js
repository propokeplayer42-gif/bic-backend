import path from 'node:path';

const rel = (p) => path.resolve(process.cwd(), p);

export const config = {
  port: Number(process.env.PORT) || 4000,
  jwtSecret: process.env.JWT_SECRET || 'secreto-solo-para-desarrollo',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()),
  dbFile: rel(process.env.DB_FILE || './data/db.json'),
  /** Un operador solo puede eliminar etiquetas propias generadas dentro de esta ventana (su turno). */
  horasTurno: 12,
};
