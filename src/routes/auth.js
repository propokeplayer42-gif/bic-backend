import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { HttpError } from '../utils/errors.js';
import { signToken } from '../utils/jwt.js';

// Freno simple contra fuerza bruta: máximo 10 intentos por minuto por IP.
const intentos = new Map();
function limitar(req, res, next) {
  const ahora = Date.now();
  const r = intentos.get(req.ip);
  if (!r || ahora - r.desde > 60_000) {
    intentos.set(req.ip, { n: 1, desde: ahora });
    return next();
  }
  if (++r.n > 10) return next(new HttpError(429, 'Demasiados intentos. Espera un minuto.'));
  next();
}

export default function authRoutes(store, { empleados }) {
  const r = Router();

  // RF-01: inicio de sesión con número de empleado y contraseña -> JWT
  r.post('/login', limitar, (req, res, next) => {
    const user = empleados.verificarCredenciales(req.body?.numero, req.body?.password);
    if (!user) return next(new HttpError(401, 'Número de empleado o contraseña incorrectos'));
    res.json({ token: signToken(user), user });
  });

  r.get('/me', authenticate(store), (req, res) => res.json({ user: req.user }));

  return r;
}
