// Freno contra fuerza bruta: máximo 10 intentos FALLIDOS por minuto por IP.
// Los inicios de sesión correctos no cuentan, así un turno completo puede entrar a la vez.
const VENTANA_MS = 60_000;
const MAX_FALLOS = 10;
const fallos = new Map(); // ip -> { n, desde }

export function bloqueado(ip) {
  const r = fallos.get(ip);
  if (r && Date.now() - r.desde > VENTANA_MS) fallos.delete(ip);
  return (fallos.get(ip)?.n ?? 0) >= MAX_FALLOS;
}

export function registrarFallo(ip) {
  const r = fallos.get(ip);
  if (r) r.n++;
  else fallos.set(ip, { n: 1, desde: Date.now() });
}

// Limpieza periódica para que el mapa no crezca sin límite.
setInterval(() => {
  const ahora = Date.now();
  for (const [ip, r] of fallos) if (ahora - r.desde > VENTANA_MS) fallos.delete(ip);
}, VENTANA_MS).unref();
