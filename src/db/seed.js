import { hashPassword } from '../utils/password.js';

/**
 * El sistema empieza de cero: si no hay empleados se crean estos tres usuarios;
 * pedidos y etiquetas se crean desde la app.
 * En producción las contraseñas iniciales son obligatorias (SEED_ADMIN_PASSWORD / SEED_OPERADOR_PASSWORD).
 */
export async function seedIfEmpty(db, { adminPassword, operadorPassword, exigirPasswords = false } = {}) {
  if ((await db.empleados.count()) > 0) return;

  if (exigirPasswords && (!adminPassword || !operadorPassword)) {
    throw new Error('Base de datos vacía: define SEED_ADMIN_PASSWORD y SEED_OPERADOR_PASSWORD para crear los usuarios iniciales.');
  }
  const admin = adminPassword || 'admin123';
  const operador = operadorPassword || 'oper123';

  await db.empleados.insertMany([
    { numero: '1000', nombre: 'Admin', apellido: 'BIC', turno: 'Matutino', rol: 'Administrador', passwordHash: await hashPassword(admin) },
    { numero: '1001', nombre: 'Alejandro', apellido: 'Briseño', turno: 'Matutino', rol: 'Operador', passwordHash: await hashPassword(operador) },
    { numero: '1002', nombre: 'María', apellido: 'López', turno: 'Vespertino', rol: 'Operador', passwordHash: await hashPassword(operador) },
  ]);
}
