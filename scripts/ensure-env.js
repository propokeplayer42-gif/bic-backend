// Crea .env a partir de .env.example si todavía no existe (se ejecuta solo antes de `npm run dev` / `npm start`).
import fs from 'node:fs';

if (!fs.existsSync('.env')) {
  fs.copyFileSync('.env.example', '.env');
  console.log('Se creó .env a partir de .env.example (cambia JWT_SECRET antes de publicar).');
}
