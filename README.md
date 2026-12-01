# BIC · Backend

API REST del **Sistema BIC (control de etiquetas)**. Node.js 20.6+ y Express; autenticación con **JWT**,
contraseñas cifradas con **scrypt** y base de datos local en un archivo JSON (`data/db.json`).

El frontend está en el repositorio **bic-frontend**.

![Arquitectura del Sistema BIC](docs/arquitectura.png)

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

| Rol | No. empleado | Contraseña |
| --- | --- | --- |
| Administrador | 1000 | admin123 |
| Operador | 1001 | oper123 |
| Operador | 1002 | oper123 |

### Pruebas

```bash
npm test           # 15 pruebas de las reglas de negocio (node:test, sin dependencias extra)
```

### Probar la API a mano

```bash
curl -X POST http://localhost:4000/api/auth/login \
  -H "Content-Type: application/json" -d '{"numero":"1000","password":"admin123"}'
# copia el "token" y úsalo:
curl http://localhost:4000/api/pedidos -H "Authorization: Bearer <token>"
```

## Configuración (`.env`)

| Variable | Para qué | Por defecto |
| --- | --- | --- |
| `PORT` | Puerto de la API | 4000 |
| `JWT_SECRET` | Firma de los tokens. **Cámbialo antes de publicar** | (de desarrollo) |
| `JWT_EXPIRES_IN` | Vigencia del token | 8h |
| `CORS_ORIGIN` | Orígenes permitidos, separados por coma | http://localhost:5173 |
| `TRUST_PROXY` | Proxies delante de la API (Nginx, Cloudflare) para leer la IP real | 0 |
| `DB_FILE` | Archivo de la base de datos | ./data/db.json |

## Estructura

```
src/
├── server.js        arranque
├── app.js           Express, CORS y rutas
├── config.js        variables de entorno
├── db/              store.js (archivo JSON) y seed.js (usuarios iniciales)
├── services/        reglas de negocio: pedidos, etiquetas, empleados
├── routes/          endpoints HTTP (delgados, llaman a los servicios)
├── middleware/      autenticación JWT, roles y freno de intentos de login
└── utils/           jwt, password, errores, ids de ruta
test/                pruebas con node:test
```

Para cambiar a una base de datos externa (MongoDB, Supabase…) se reemplaza `src/db/store.js` y las
lecturas/escrituras de `store.data`, que solo están en `src/services/`.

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
