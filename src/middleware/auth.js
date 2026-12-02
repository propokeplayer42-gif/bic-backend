import { ah } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/errors.js';
import { verifyToken } from '../utils/jwt.js';

/** RNF-02: solo usuarios autenticados. Valida el JWT y carga al empleado vigente (si lo borran, pierde acceso). */
export const authenticate = (empleados) =>
  ah(async (req, res, next) => {
    const [tipo, token] = (req.headers.authorization || '').split(' ');
    if (tipo !== 'Bearer' || !token) return next(new HttpError(401, 'No autenticado'));

    let user = null;
    try {
      user = await empleados.vigente(verifyToken(token).sub);
    } catch {
      // token mal formado, con otra firma o expirado
    }
    if (!user) return next(new HttpError(401, 'Sesión inválida o expirada'));
    req.user = user;
    next();
  });

/** Cada rol ve y usa únicamente sus módulos. */
export const requireRole =
  (...roles) =>
  (req, res, next) =>
    roles.includes(req.user.rol) ? next() : next(new HttpError(403, 'No tienes permiso para esta acción'));
