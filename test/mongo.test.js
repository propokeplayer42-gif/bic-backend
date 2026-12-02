import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MongoDb } from '../src/db/mongoDb.js';
import { DuplicateKeyError } from '../src/utils/errors.js';

// Driver simulado: registra cómo se le llama. No prueba MongoDB en sí, solo que MongoDb usa bien su API.
function driverFalso({ falla } = {}) {
  const llamadas = [];
  const coleccion = (nombre) => ({
    createIndex: async (spec, opts) => llamadas.push(['createIndex', nombre, spec, opts]),
    find: (filtro, opts) => ({ toArray: async () => (llamadas.push(['find', nombre, filtro, opts]), []) }),
    findOne: async (filtro, opts) => (llamadas.push(['findOne', nombre, filtro, opts]), null),
    insertOne: async (doc) => {
      llamadas.push(['insertOne', nombre, doc]);
      if (falla) throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
    },
    insertMany: async (docs) => llamadas.push(['insertMany', nombre, docs]),
    updateOne: async (filtro, cambios) => llamadas.push(['updateOne', nombre, filtro, cambios]),
    deleteOne: async (filtro) => llamadas.push(['deleteOne', nombre, filtro]),
    countDocuments: async (filtro) => (llamadas.push(['count', nombre, filtro]), 3),
    findOneAndUpdate: async (filtro, upd, opts) => (llamadas.push(['findOneAndUpdate', nombre, filtro, upd, opts]), { seq: 7 }),
  });
  class MongoClient {
    constructor(uri) {
      llamadas.push(['client', uri]);
    }
    async connect() {}
    async close() {}
    db(nombre) {
      llamadas.push(['db', nombre]);
      return { collection: coleccion };
    }
  }
  return { driver: { MongoClient }, llamadas };
}

const abrir = async (opts) => {
  const f = driverFalso(opts);
  const db = new MongoDb({ uri: 'mongodb://x', dbName: 'bic', driver: f.driver });
  await db.init();
  return { db, llamadas: f.llamadas };
};

describe('MongoDb', () => {
  it('crea los índices únicos, incluido {pedidoId, caja} de las etiquetas', async () => {
    const { llamadas } = await abrir();
    const indices = llamadas.filter((l) => l[0] === 'createIndex');
    assert.ok(indices.every((l) => l[3].unique === true));
    assert.ok(indices.some((l) => l[1] === 'etiquetas' && JSON.stringify(l[2]) === '{"pedidoId":1,"caja":1}'));
    assert.ok(indices.some((l) => l[1] === 'empleados' && JSON.stringify(l[2]) === '{"numero":1}'));
  });

  it('lee sin _id, escribe una copia y usa $set para actualizar', async () => {
    const { db, llamadas } = await abrir();
    await db.pedidos.find({ id: 1 });
    await db.pedidos.findOne({ id: 1 });
    const doc = { id: 1, numero: '1' };
    await db.pedidos.insertOne(doc);
    await db.pedidos.updateOne({ id: 1 }, { cliente: 'A' });

    assert.deepEqual(llamadas.find((l) => l[0] === 'find')[3], { projection: { _id: 0 } });
    assert.deepEqual(llamadas.find((l) => l[0] === 'findOne')[3], { projection: { _id: 0 } });
    assert.notEqual(llamadas.find((l) => l[0] === 'insertOne')[2], doc); // el driver no ensucia el original con _id
    assert.deepEqual(llamadas.find((l) => l[0] === 'updateOne')[3], { $set: { cliente: 'A' } });
  });

  it('insertMany con lista vacía no llama al driver', async () => {
    const { db, llamadas } = await abrir();
    await db.pedidos.insertMany([]);
    assert.equal(llamadas.filter((l) => l[0] === 'insertMany').length, 0);
  });

  it('traduce el error 11000 a DuplicateKeyError', async () => {
    const { db } = await abrir({ falla: true });
    await assert.rejects(db.etiquetas.insertOne({ id: 1 }), DuplicateKeyError);
  });

  it('nextId usa un contador atómico por colección', async () => {
    const { db, llamadas } = await abrir();
    assert.equal(await db.nextId('etiquetas'), 7);
    const l = llamadas.find((x) => x[0] === 'findOneAndUpdate');
    assert.deepEqual([l[1], l[2], l[3]], ['counters', { _id: 'etiquetas' }, { $inc: { seq: 1 } }]);
    assert.deepEqual(l[4], { upsert: true, returnDocument: 'after' });
  });
});
