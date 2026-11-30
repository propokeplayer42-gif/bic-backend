import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { HttpError } from '../utils/errors.js';
import { signToken } from '../utils/jwt.js';

// Freno contra fuerza bruta: máximo 10 intentos FALLIDOS por minuto por IP.
// Los inicios de sesión correctos no cuentan, así un turno completo puede entrar a la vez.
const VENTANA_MS = 60_000;
const MAX_FALLOS = 10;
const fallos = new Map(); // ip -> { n, desde }

function bloqueado(ip) {
  const r = fallos.get(ip);
  if (r && Date.now() - r.desde > VENTANA_MS) fallos.delete(ip);
  return (fallos.get(ip)?.n ?? 0) >= MAX_FALLOS;
}

function registrarFallo(ip) {
  const r = fallos.get(ip);
  if (r) r.n++;
  else fallos.set(ip, { n: 1, desde: Date.now() });
}

// Limpieza periódica para que el mapa no crezca sin límite.
setInterval(() => {
  const ahora = Date.now();
  for (const [ip, r] of fallos) if (ahora - r.desde > VENTANA_MS) fallos.delete(ip);
}, VENTANA_MS).unref();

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
