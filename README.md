# BIC · Backend

API REST del **Sistema BIC (control de etiquetas)**. Node.js 20.6+ y Express; autenticación con **JWT**,
contraseñas cifradas con **scrypt**. Los datos van en **MongoDB Atlas** (base externa) en producción y en un
archivo JSON local (`data/db.json`) cuando se desarrolla sin configurar MongoDB.

El frontend está en el repositorio **bic-frontend**.

## Enlaces de la entrega

| Qué | Enlace |
| --- | --- |
| API publicada (backend) | https://cepecito-be.jorgeup.fun/api/health |
| App publicada (frontend) | https://cepecito-fe.jorgeup.fun |
| Repositorio del backend | https://github.com/propokeplayer42-gif/bic-backend |
| Repositorio del frontend | https://github.com/propokeplayer42-gif/bic-frontend |

**Para publicarlo en AWS (EC2 + Docker + Cloudflare) sigue la guía [DEPLOY.md](DEPLOY.md).**

![Arquitectura del Sistema BIC](docs/arquitectura.png)

> El diagrama muestra el desarrollo local con archivo JSON. En producción la base de datos es MongoDB Atlas, fuera de la VM (ver `DEPLOY.md`).

## Cómo correrlo (tutorial)

Requisitos: **Node.js 20.6 o superior** (`node --version`) y VS Code.

```bash
git clone <URL-de-este-repositorio> bic-backend
cd bic-backend
npm install
npm run dev        # http://localhost:4000  (con recarga automática)
```

Comprueba que responde: abre http://localhost:4000/api/health → `{"ok":true}`.

Al primer arranque se crean solos el archivo `.env` (copia de `.env.example`) y la base de datos `data/db.json`.
Para **empezar de cero**, detén el servidor y borra la carpeta `data/`.

### Usuarios iniciales

Al arrancar con la base vacía se crean tres usuarios: el administrador `1000` y los operadores `1001` y `1002`.
Las credenciales están en el archivo `.env` (`SEED_ADMIN_PASSWORD` y `SEED_OPERADOR_PASSWORD`).

### Pruebas

```bash
npm test           # 32 pruebas: reglas de negocio, peticiones simultáneas, base de datos y configuración (node:test)
```

### Probar la API a mano

```bash
curl -X POST http://localhost:4000/api/auth/login \
  -H "Content-Type: application/json" -d '{"numero":"1000","password":"<tu-contraseña>"}'
# copia el "token" y úsalo:
curl http://localhost:4000/api/pedidos -H "Authorization: Bearer <token>"
```

## Configuración (`.env`)

| Variable | Para qué | Por defecto |
| --- | --- | --- |
| `PORT` | Puerto de la API | 4000 |
| `JWT_SECRET` | Firma de los tokens. **Cámbialo antes de publicar** | (de desarrollo) |
| `JWT_EXPIRES_IN` | Vigencia del token | 8h |
| `CORS_ORIGIN` | Origen del frontend permitido (en producción, uno solo con `https://`) | http://localhost:5173 |
| `TRUST_PROXY` | Proxies delante de la API (Nginx, Cloudflare) para leer la IP real | 0 |
| `MONGODB_URI` | Cadena de conexión de MongoDB Atlas. **Obligatoria en producción** | (vacía: usa archivo) |
| `MONGODB_DB` | Nombre de la base en MongoDB | bic |
| `DB_FILE` | Archivo de la base local (solo sin `MONGODB_URI`) | ./data/db.json |
| `SEED_ADMIN_PASSWORD` / `SEED_OPERADOR_PASSWORD` | Claves de los usuarios iniciales; **obligatorias en producción** si la base está vacía | (de desarrollo) |
| `NODE_ENV` | Con `production` se exigen `MONGODB_URI`, un `JWT_SECRET` real y `CORS_ORIGIN` sin localhost | (vacío) |

## Estructura

```
src/
├── server.js        arranque
├── app.js           Express, CORS y rutas
├── config.js        variables de entorno
├── db/              mongoDb.js (producción) · memoryDb.js (archivo JSON, desarrollo y pruebas)
│                    schema.js (índices únicos) · seed.js (usuarios iniciales)
├── services/        reglas de negocio async: pedidos, etiquetas, empleados
├── routes/          endpoints HTTP (delgados, llaman a los servicios)
├── middleware/      autenticación JWT, roles y freno de intentos de login
└── utils/           jwt, password, candado de escritura, errores, ids de ruta
test/                pruebas con node:test
Dockerfile · docker-compose.yml · nginx/   despliegue (ver DEPLOY.md)
```

Los servicios hablan con la base de datos solo a través de una interfaz pequeña (`find`, `findOne`, `insertOne`,
`insertMany`, `updateOne`, `deleteOne`, `count`, `nextId`) que cumplen `MongoDb` y `MemoryDb`. Así las mismas reglas
de negocio se prueban en memoria y corren sobre MongoDB. Dos operadores que generan etiquetas a la vez no pueden
repetir caja: las escrituras pasan por un candado y, además, hay un índice único `{pedidoId, caja}` en la base.

## Endpoints

Todos van bajo `/api` y, salvo `login` y `health`, requieren `Authorization: Bearer <token>`.

| Método | Ruta | Rol |
| --- | --- | --- |
| GET | `/health` | público |
| POST | `/auth/login` `{numero, password}` → `{token, user}` | público |
| GET | `/auth/me` | cualquiera |
| GET | `/pedidos` | cualquiera |
| POST | `/pedidos/import` `{rows:[{numero,cliente,producto,cantidad,piezasPorCaja?}]}` | Administrador |
| DELETE | `/pedidos/:id` (solo "No iniciado") | Administrador |
| GET | `/etiquetas` (cada una trae `delTurno`: si quien consulta puede eliminarla) | cualquiera |
| POST | `/etiquetas` `{pedidoId}` (caja y piezas las asigna el servidor) | Operador |
| PUT | `/etiquetas/:id` `{pedidoId}` | cualquiera |
| DELETE | `/etiquetas/:id` (solo las propias del turno, últimas 12 h) | Operador |
| POST | `/etiquetas/:id/reimpresion` | cualquiera |
| GET | `/etiquetas/auditoria` | Administrador |
| GET/POST/PUT/DELETE | `/empleados` · `/empleados/:numero` | Administrador |

## Reglas de negocio que implementa

- Caja y piezas se asignan en automático; la caja no se repite dentro de un pedido.
- Cajas necesarias = `ceil(cantidad / piezasPorCaja)`; nunca se generan etiquetas de más.
- Estatus calculado: **No iniciado → Progreso → Terminado**, con porcentaje de avance.
- Solo se elimina un pedido "No iniciado".
- El operador solo elimina sus propias etiquetas dentro de su turno; el administrador no elimina etiquetas.
- Bitácora de quién y cuándo edita, reimprime o elimina una etiqueta.
- Contraseñas cifradas; el hash nunca sale en las respuestas.
