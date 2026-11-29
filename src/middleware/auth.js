import { HttpError } from '../utils/errors.js';
import { verifyToken } from '../utils/jwt.js';
import { publicUser } from '../services/empleados.js';

/** RNF-02: solo usuarios autenticados. Valida el JWT y carga al empleado vigente (si lo borran, pierde acceso). */
export const authenticate = (store) => (req, res, next) => {
  const [tipo, token] = (req.headers.authorization || '').split(' ');
  if (tipo !== 'Bearer' || !token) return next(new HttpError(401, 'No autenticado'));

  try {
    const payload = verifyToken(token);
    const emp = store.data.empleados.find((e) => e.numero === payload.sub);
    if (!emp) throw new Error('empleado inexistente');
    req.user = publicUser(emp);
    next();
  } catch {
    next(new HttpError(401, 'Sesión inválida o expirada'));
  }
};

/** Cada rol ve y usa únicamente sus módulos. */
export const requireRole =
  (...roles) =>
  (req, res, next) =>
    roles.includes(req.user.rol) ? next() : next(new HttpError(403, 'No tienes permiso para esta acción'));
