import { HttpError } from '../utils/errors.js';
import { hashPassword, verifyPassword } from '../utils/password.js';

export const TURNOS = ['Matutino', 'Vespertino', 'Nocturno'];
export const ROLES = ['Operador', 'Administrador'];

/** Nunca se expone el hash de la contraseña. */
const publicUser = ({ passwordHash, ...resto }) => resto; // eslint-disable-line no-unused-vars

/** RF-01, RF-16, RNF-05 */
export function createEmpleadosService(store) {
  const buscar = (numero) => {
    const e = store.data.empleados.find((x) => x.numero === numero);
    if (!e) throw new HttpError(404, 'Empleado no encontrado');
    return e;
  };

  const limpiar = (v) => String(v ?? '').trim();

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

  const adminsRestantes = (excluir) =>
    store.data.empleados.filter((e) => e.rol === 'Administrador' && e.numero !== excluir).length;

  return {
    list: () => store.data.empleados.map(publicUser).sort((a, b) => a.numero.localeCompare(b.numero, 'es', { numeric: true })),

    /** Empleado vigente (sin hash) o null; lo usa la autenticación en cada petición. */
    vigente(numero) {
      const e = store.data.empleados.find((x) => x.numero === numero);
      return e ? publicUser(e) : null;
    },

    /** Devuelve el empleado (sin hash) si las credenciales son correctas, o null. */
    verificarCredenciales(numero, password) {
      const e = store.data.empleados.find((x) => x.numero === limpiar(numero));
      if (!e || typeof password !== 'string' || !verifyPassword(password, e.passwordHash)) return null;
      return publicUser(e);
    },

    create(body) {
      const d = {
        numero: limpiar(body?.numero),
        nombre: limpiar(body?.nombre),
        apellido: limpiar(body?.apellido),
        turno: body?.turno,
        rol: body?.rol,
      };
      validar(d);
      if (typeof body?.password !== 'string' || body.password.length < 6) throw new HttpError(400, 'La contraseña debe tener al menos 6 caracteres.');
      if (store.data.empleados.some((e) => e.numero === d.numero)) throw new HttpError(409, 'Ya existe un empleado con ese número.');

      const nuevo = { ...d, passwordHash: hashPassword(body.password) };
      store.data.empleados.push(nuevo);
      store.save();
      return publicUser(nuevo);
    },

    update(numero, body) {
      const e = buscar(numero);
      const d = {
        nombre: limpiar(body?.nombre ?? e.nombre),
        apellido: limpiar(body?.apellido ?? e.apellido),
        turno: body?.turno ?? e.turno,
        rol: body?.rol ?? e.rol,
      };
      validar(d, { parcial: true });
      if (e.rol === 'Administrador' && d.rol !== 'Administrador' && adminsRestantes(numero) === 0) {
        throw new HttpError(409, 'Debe existir al menos un administrador.');
      }
      if (body?.password) {
        if (typeof body.password !== 'string' || body.password.length < 6) throw new HttpError(400, 'La contraseña debe tener al menos 6 caracteres.');
        e.passwordHash = hashPassword(body.password);
      }
      Object.assign(e, d);
      store.save();
      return publicUser(e);
    },

    remove(numero, actor) {
      const e = buscar(numero);
      if (e.numero === actor.numero) throw new HttpError(409, 'No puedes eliminar tu propio usuario.');
      if (e.rol === 'Administrador' && adminsRestantes(numero) === 0) throw new HttpError(409, 'Debe existir al menos un administrador.');
      store.data.empleados = store.data.empleados.filter((x) => x.numero !== numero);
      store.save();
    },
  };
}
