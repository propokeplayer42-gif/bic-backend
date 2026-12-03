import { Router } from 'express';
import { bloqueado, registrarFallo } from '../middleware/loginLimiter.js';
import { ah } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/errors.js';
import { signToken } from '../utils/jwt.js';

export default function authRoutes({ empleados }, auth) {
  const r = Router();

  // RF-01: inicio de sesión con número de empleado y contraseña -> JWT
  r.post(
    '/login',
    ah(async (req, res) => {
      if (bloqueado(req.ip)) throw new HttpError(429, 'Demasiados intentos. Espera un minuto.');
      const user = await empleados.verificarCredenciales(req.body?.numero, req.body?.password);
      if (!user) {
        registrarFallo(req.ip);
        throw new HttpError(401, 'Número de empleado o contraseña incorrectos');
      }
      res.json({ token: signToken(user), user });
    })
  );

  r.get('/me', auth, (req, res) => res.json({ user: req.user }));

  return r;
}
