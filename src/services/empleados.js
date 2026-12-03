import { HttpError } from '../utils/errors.js';
import { hashPassword, verifyPassword } from '../utils/password.js';

export const TURNOS = ['Matutino', 'Vespertino', 'Nocturno'];
export const ROLES = ['Operador', 'Administrador'];

const publicUser = ({ passwordHash, ...resto }) => resto; // eslint-disable-line no-unused-vars

/** RF-01, RF-16, RNF-05 */
export function createEmpleadosService(db, lock) {
  // Todo valor que llega del cliente se convierte a texto antes de usarlo como filtro (evita inyección de operadores).
  const limpiar = (v) => String(v ?? '').trim();

  const buscar = async (numero) => {
    const e = await db.empleados.findOne({ numero: limpiar(numero) });
    if (!e) throw new HttpError(404, 'Empleado no encontrado');
    return e;
  };

  const validar = (d, { parcial = false } = {}) => {
    const falla = (m) => {
      throw new HttpError(400, m);
    };
    if (!parcial && !/^[A-Za-z0-9_-]{1,20}$/.test(d.numero)) falla('El número de empleado debe tener de 1 a 20 caracteres (letras, números, - o _).');
    if (!d.nombre) falla('El nombre es obligatorio.');
    if (!d.apellido) falla('El apellido es obligatorio.');
    if (!TURNOS.includes(d.turno)) falla('Turno inválido.');
    if (!ROLES.includes(d.rol)) falla('Rol inválido.');
  };

  const validarPassword = (p) => {
    if (typeof p !== 'string' || p.length < 6) throw new HttpError(400, 'La contraseña debe tener al menos 6 caracteres.');
  };

  const esElUltimoAdmin = async (e) => e.rol === 'Administrador' && (await db.empleados.count({ rol: 'Administrador' })) <= 1;

  return {
    async list() {
      const todos = await db.empleados.find();
      return todos.map(publicUser).sort((a, b) => a.numero.localeCompare(b.numero, 'es', { numeric: true }));
    },

    async vigente(numero) {
      const e = await db.empleados.findOne({ numero: limpiar(numero) });
      return e ? publicUser(e) : null;
    },

    async verificarCredenciales(numero, password) {
      const e = await db.empleados.findOne({ numero: limpiar(numero) });
      if (!e || typeof password !== 'string' || !(await verifyPassword(password, e.passwordHash))) return null;
      return publicUser(e);
    },

    create: (body) =>
      lock.run(async () => {
        const d = {
          numero: limpiar(body?.numero),
          nombre: limpiar(body?.nombre),
          apellido: limpiar(body?.apellido),
          turno: body?.turno,
          rol: body?.rol,
        };
        validar(d);
        validarPassword(body?.password);
        if (await db.empleados.findOne({ numero: d.numero })) throw new HttpError(409, 'Ya existe un empleado con ese número.');

        const nuevo = { ...d, passwordHash: await hashPassword(body.password) };
        await db.empleados.insertOne(nuevo);
        return publicUser(nuevo);
      }),

    update: (numero, body) =>
      lock.run(async () => {
        const e = await buscar(numero);
        const cambios = {
          nombre: limpiar(body?.nombre ?? e.nombre),
          apellido: limpiar(body?.apellido ?? e.apellido),
          turno: body?.turno ?? e.turno,
          rol: body?.rol ?? e.rol,
        };
        validar(cambios, { parcial: true });
        if (cambios.rol !== 'Administrador' && (await esElUltimoAdmin(e))) {
          throw new HttpError(409, 'Debe existir al menos un administrador.');
        }
        if (body?.password) {
          validarPassword(body.password);
          cambios.passwordHash = await hashPassword(body.password);
        }
        await db.empleados.updateOne({ numero: e.numero }, cambios);
        return publicUser({ ...e, ...cambios });
      }),

    remove: (numero, actor) =>
      lock.run(async () => {
        const e = await buscar(numero);
        if (e.numero === actor.numero) throw new HttpError(409, 'No puedes eliminar tu propio usuario.');
        if (await esElUltimoAdmin(e)) throw new HttpError(409, 'Debe existir al menos un administrador.');
        await db.empleados.deleteOne({ numero: e.numero });
      }),
  };
}
