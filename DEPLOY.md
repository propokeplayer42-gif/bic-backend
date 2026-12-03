# Deploy del backend en AWS (EC2 + Docker + Cloudflare + MongoDB Atlas)

Esta guía publica **solo el backend**, en su propia VM. El frontend va en otra VM (guía en el repo `bic-frontend`).

```
Navegador ──HTTPS──▶ Cloudflare ──HTTP :80──▶ VM EC2 (backend)              MongoDB Atlas
 cepecito-fe.jorgeup.fun   (proxy, "Flexible")   ┌─ Nginx (contenedor) ─▶ API Node (contenedor) ─▶ (base externa,
 llama a                                         └─ docker compose                               fuera de la VM)
 cepecito-be.jorgeup.fun
```

| Cosa | Valor |
| --- | --- |
| Subdominio del backend | `cepecito-be.jorgeup.fun` |
| Origen permitido por CORS | `https://cepecito-fe.jorgeup.fun` |
| Puerto abierto en la VM | 80 (Cloudflare en modo *Flexible* habla con la VM por HTTP) |

Haz los pasos en este orden.

## 1. Base de datos externa: MongoDB Atlas

1. Entra a <https://cloud.mongodb.com>, crea tu cuenta y un **cluster gratis (M0)**. Proveedor AWS y una región cercana a tu VM (por ejemplo N. Virginia).
2. **Database Access → Add New Database User**: usuario y contraseña (usa una sin caracteres raros; guárdala). Rol: *Read and write to any database*.
3. **Network Access → Add IP Address**: agrega la **IP elástica de la VM del backend** (la obtienes en el paso 2). Para una primera prueba puedes usar `0.0.0.0/0`, pero es menos seguro.
4. **Database → Connect → Drivers**: copia la cadena `mongodb+srv://…` y reemplaza `<password>` por la contraseña. Si la contraseña tiene `@`, `#`, `:`, `/` o similares, codifícalas (`@` → `%40`, `#` → `%23`).

> Nunca pegues esta cadena en el chat ni en GitHub. Va solo en el archivo `.env` de la VM.

## 2. Crear la VM del backend en EC2

En la consola de AWS → **EC2 → Launch instance**:

| Campo | Valor |
| --- | --- |
| Name | `bic-backend` |
| AMI | **Ubuntu Server 24.04 LTS** |
| Instance type | `t3.micro` (o el que diga *Free tier eligible* en tu cuenta) |
| Key pair | **Create new key pair** → RSA, `.pem`. Se descarga una sola vez: guárdala bien |
| Network → Security group | Crear uno nuevo con: **SSH (22)** desde *My IP* y **HTTP (80)** desde *Anywhere (0.0.0.0/0)*. No abras el 4000 ni el 443 |
| Storage | 20 GiB gp3 |

Después **Launch instance**.

**IP fija (importante):** EC2 → *Elastic IPs* → *Allocate Elastic IP address* → *Associate* con `bic-backend`. Sin esto, la IP cambia cada vez que apagas la VM y Cloudflare dejaría de apuntar bien. AWS cobra una pequeña cuota por cada IPv4 pública; revisa tu cuenta.

**Conectarte** (desde la carpeta donde guardaste la `.pem`):

```bash
chmod 400 bic-backend.pem          # solo en Mac/Linux
ssh -i bic-backend.pem ubuntu@LA_IP_ELASTICA
```

## 3. Instalar Docker en la VM

```bash
sudo apt-get update && sudo apt-get install -y git curl
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
exit                               # cierra la sesión y vuelve a entrar por SSH
docker --version && docker compose version
```

## 4. Bajar el código

```bash
git clone https://github.com/propokeplayer42-gif/bic-backend.git
cd bic-backend
git checkout main
```

Si el repositorio es privado, GitHub pedirá usuario y contraseña: usa tu usuario y, como contraseña, un **token** (GitHub → Settings → Developer settings → Personal access tokens, solo lectura del repositorio).

## 5. Configurar el `.env`

```bash
openssl rand -hex 32               # copia el resultado: será tu JWT_SECRET
nano .env
```

Pega esto (cambiando lo que está entre `< >`), guarda con `Ctrl+O`, `Enter`, `Ctrl+X`:

```
CORS_ORIGIN=https://cepecito-fe.jorgeup.fun
JWT_SECRET=<el resultado de openssl>
JWT_EXPIRES_IN=8h
MONGODB_URI=<tu cadena de Atlas>
MONGODB_DB=bic
SEED_ADMIN_PASSWORD=<clave para el administrador 1000>
SEED_OPERADOR_PASSWORD=<clave para los operadores 1001 y 1002>
```

`CORS_ORIGIN` debe ser **exactamente** la dirección del frontend, con `https://` y sin `/` al final. Las claves `SEED_*` solo se usan la primera vez, para crear los tres usuarios iniciales en la base vacía.

## 6. Levantar

```bash
docker compose up -d --build
docker compose ps                  # api y nginx deben estar "Up" (api: healthy)
docker compose logs -f api         # Ctrl+C para salir
curl http://localhost/api/health   # → {"ok":true}
```

Si `api` se reinicia en bucle, casi siempre es el `.env` (el log lo dice) o el acceso por IP en Atlas.

## 7. Cloudflare

En el panel de Cloudflare del dominio `jorgeup.fun`:

1. **DNS → Add record**: Type `A`, Name `cepecito-be`, IPv4 = la **IP elástica del backend**, Proxy status **Proxied** (nube naranja).
2. **SSL/TLS → Overview**: modo **Flexible**.
3. (Recomendado) **SSL/TLS → Edge Certificates → Always Use HTTPS**: activado.

Prueba desde tu computadora: <https://cepecito-be.jorgeup.fun/api/health> → `{"ok":true}`.

> Con *Flexible*, el tramo Cloudflare → VM va sin cifrar (HTTP). El visitante sí ve HTTPS. Si quieren más seguridad después, se cambia a *Full (strict)* con un certificado de origen en Nginx.

## 8. Actualizar cuando haya cambios

```bash
cd ~/bic-backend
git pull
docker compose up -d --build
```

## Cómo cumple lo que pide el profesor

| Requisito | Dónde |
| --- | --- |
| Backend en contenedores en una VM de AWS | `Dockerfile` + `docker-compose.yml` (API y Nginx) |
| Subdominio propio para el backend | `cepecito-be.jorgeup.fun` (paso 7) |
| Cloudflare redirige a la IP de la VM | Registro DNS tipo A *Proxied* (paso 7) |
| Inicio de sesión con JWT | `src/routes/auth.js`, `src/utils/jwt.js` |
| Base de datos externa a la VM | MongoDB Atlas (`src/db/mongoDb.js`) |
| Extra: CORS con Nginx y Cloudflare | `CORS_ORIGIN` en la API + lista de origen permitido en `nginx/default.conf.template` + Cloudflare como proxy |

## Problemas frecuentes

| Síntoma | Causa probable |
| --- | --- |
| `Configuración de producción incompleta` en los logs | Falta algo en `.env` (el mensaje dice qué) |
| `No se pudo conectar a MongoDB` | La IP de la VM no está en *Network Access* de Atlas, o la contraseña de la cadena tiene caracteres sin codificar |
| Cloudflare muestra error **521/522** | La VM no responde en el puerto 80: revisa el Security Group y `docker compose ps` |
| El frontend no inicia sesión y en la consola del navegador dice CORS o 403 | `CORS_ORIGIN` no coincide exactamente con la dirección del frontend; corrígelo y ejecuta `docker compose up -d` |
| No puedes entrar por SSH | El Security Group permite SSH solo desde tu IP anterior; actualízalo a *My IP* |
| Quieres empezar de cero | En Atlas borra la base `bic` (Browse Collections → Drop Database) y reinicia: `docker compose restart api` |

Opcional, más seguridad: en el Security Group limita el puerto 80 a los rangos de IP de Cloudflare (<https://www.cloudflare.com/ips/>) para que nadie llegue a la VM saltándose Cloudflare.
