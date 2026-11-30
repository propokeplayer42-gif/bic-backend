import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { HttpError } from '../utils/errors.js';
import { signToken } from '../utils/jwt.js';
import { bloqueado, registrarFallo } from '../middleware/loginLimiter.js';

export default function authRoutes(store, { empleados }) {
  const r = Router();

  // RF-01: inicio de sesión con número de empleado y contraseña -> JWT
  r.post('/login', (req, res, next) => {
    if (bloqueado(req.ip)) return next(new HttpError(429, 'Demasiados intentos. Espera un minuto.'));
    const user = empleados.verificarCredenciales(req.body?.numero, req.body?.password);
    if (!user) {
      registrarFallo(req.ip);
      return next(new HttpError(401, 'Número de empleado o contraseña incorrectos'));
    }
    res.json({ token: signToken(user), user });
  });

  r.get('/me', authenticate(store), (req, res) => res.json({ user: req.user }));

  return r;
}
