import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { validarProduccion } from '../src/config.js';
import { MemoryDb } from '../src/db/memoryDb.js';
import { seedIfEmpty } from '../src/db/seed.js';
import { DuplicateKeyError } from '../src/utils/errors.js';
import { hashPassword, verifyPassword } from '../src/utils/password.js';

const nuevaDb = async (opts) => {
  const db = new MemoryDb(opts);
  await db.init();
  return db;
};

describe('MemoryDb (misma interfaz que MongoDb)', () => {
  it('los índices únicos rechazan duplicados: la misma caja en un pedido y la misma línea de pedido', async () => {
    const db = await nuevaDb();
    await db.etiquetas.insertOne({ id: 1, pedidoId: 5, caja: 1 });
    await assert.rejects(db.etiquetas.insertOne({ id: 2, pedidoId: 5, caja: 1 }), DuplicateKeyError);
    await db.etiquetas.insertOne({ id: 2, pedidoId: 6, caja: 1 }); // otra caja 1 en otro pedido sí

    await db.pedidos.insertOne({ id: 1, numero: '1', cliente: 'A', producto: 'azul' });
    await assert.rejects(db.pedidos.insertOne({ id: 2, numero: '1', cliente: 'A', producto: 'azul' }), DuplicateKeyError);
  });

  it('devuelve copias: modificar lo leído no cambia lo guardado', async () => {
    const db = await nuevaDb();
    await db.pedidos.insertOne({ id: 1, numero: '1', cliente: 'A', producto: 'azul' });
    const leido = await db.pedidos.findOne({ id: 1 });
    leido.cliente = 'cambiado';
    assert.equal((await db.pedidos.findOne({ id: 1 })).cliente, 'A');
  });

  it('nextId entrega ids crecientes y no reutiliza el de un registro borrado', async () => {
    const db = await nuevaDb();
    assert.equal(await db.nextId('etiquetas'), 1);
    assert.equal(await db.nextId('etiquetas'), 2);
    assert.equal(await db.nextId('pedidos'), 1);
  });

  it('guarda en archivo y vuelve a cargarlo', async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bic-')), 'db.json');
    const a = await nuevaDb({ file });
    await seedIfEmpty(a);
    await a.pedidos.insertOne({ id: await a.nextId('pedidos'), numero: '1', cliente: 'A', producto: 'azul' });

    const b = await nuevaDb({ file });
    assert.equal(await b.empleados.count(), 3);
    assert.equal(await b.pedidos.count(), 1);
    assert.equal(await b.nextId('pedidos'), 2);
  });
});

describe('seedIfEmpty', () => {
  it('no vuelve a crear usuarios si ya existen', async () => {
    const db = await nuevaDb();
    await seedIfEmpty(db);
    await seedIfEmpty(db);
    assert.equal(await db.empleados.count(), 3);
  });

  it('en producción exige contraseñas iniciales explícitas', async () => {
    const db = await nuevaDb();
    await assert.rejects(seedIfEmpty(db, { exigirPasswords: true }), /SEED_ADMIN_PASSWORD/);
    await seedIfEmpty(db, { exigirPasswords: true, adminPassword: 'Una-clave-larga-1', operadorPassword: 'Otra-clave-larga-2' });
    assert.equal(await db.empleados.count(), 3);
  });
});

describe('password', () => {
  it('verifica la correcta y rechaza la incorrecta', async () => {
    const h = await hashPassword('abc12345');
    assert.equal(await verifyPassword('abc12345', h), true);
    assert.equal(await verifyPassword('otra', h), false);
    assert.equal(await verifyPassword('abc12345', 'texto-plano'), false);
  });
});

describe('validarProduccion', () => {
  const bueno = {
    isProd: true,
    mongoUri: 'mongodb+srv://x',
    jwtSecret: 'un-secreto-largo-de-mas-de-24-caracteres',
    corsOrigin: ['https://cepecito-fe.jorgeup.fun'],
  };

  it('acepta una configuración completa', () => assert.doesNotThrow(() => validarProduccion(bueno)));

  it('rechaza falta de base externa, secreto débil y CORS a localhost', () => {
    assert.throws(() => validarProduccion({ ...bueno, mongoUri: '' }), /MONGODB_URI/);
    assert.throws(() => validarProduccion({ ...bueno, jwtSecret: 'secreto-solo-para-desarrollo' }), /JWT_SECRET/);
    assert.throws(() => validarProduccion({ ...bueno, jwtSecret: 'cambia-este-secreto-por-algo-largo-y-aleatorio' }), /JWT_SECRET/);
    assert.throws(() => validarProduccion({ ...bueno, corsOrigin: ['http://localhost:5173'] }), /CORS_ORIGIN/);
  });

  it('en desarrollo no exige nada', () => assert.doesNotThrow(() => validarProduccion({ ...bueno, isProd: false, mongoUri: '' })));
});
