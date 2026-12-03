import { DuplicateKeyError } from '../utils/errors.js';
import { COLECCIONES, INDICES } from './schema.js';

const SIN_ID = { projection: { _id: 0 } };

async function conDuplicados(promesa) {
  try {
    return await promesa;
  } catch (e) {
    if (e?.code === 11000) throw new DuplicateKeyError();
    throw e;
  }
}

/** Misma interfaz que MemoryDb, sobre una colección de MongoDB. Solo se usan filtros de igualdad. */
const envolver = (col) => ({
  find: (filtro = {}) => col.find(filtro, SIN_ID).toArray(),
  findOne: (filtro) => col.findOne(filtro, SIN_ID),
  insertOne: (doc) => conDuplicados(col.insertOne({ ...doc })), // copia: el driver agrega _id al objeto
  insertMany: (lista) => (lista.length ? conDuplicados(col.insertMany(lista.map((d) => ({ ...d })))) : undefined),
  updateOne: (filtro, cambios) => conDuplicados(col.updateOne(filtro, { $set: cambios })),
  deleteOne: (filtro) => col.deleteOne(filtro),
  count: (filtro = {}) => col.countDocuments(filtro),
});

/** Base de datos externa (MongoDB Atlas). El driver `mongodb` solo se carga si de verdad se usa. */
export class MongoDb {
  /** `driver` solo se pasa en las pruebas; en uso real se importa el paquete `mongodb`. */
  constructor({ uri, dbName, driver }) {
    this.uri = uri;
    this.dbName = dbName;
    this.driver = driver;
  }

  async init() {
    const { MongoClient } = this.driver ?? (await import('mongodb'));
    this.client = new MongoClient(this.uri, { serverSelectionTimeoutMS: 10_000 });
    try {
      await this.client.connect();
    } catch (e) {
      throw new Error(`No se pudo conectar a MongoDB: ${e.message}. Revisa MONGODB_URI y el acceso por IP en Atlas.`);
    }
    this.db = this.client.db(this.dbName);

    for (const nombre of COLECCIONES) {
      const col = this.db.collection(nombre);
      this[nombre] = envolver(col);
      for (const campos of INDICES[nombre]) {
        await col.createIndex(Object.fromEntries(campos.map((c) => [c, 1])), { unique: true });
      }
    }
  }

  /** Contador atómico: dos peticiones simultáneas nunca reciben el mismo id y un id borrado no se reutiliza. */
  async nextId(nombre) {
    const doc = await this.db
      .collection('counters')
      .findOneAndUpdate({ _id: nombre }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' });
    return doc.seq;
  }

  async close() {
    await this.client?.close();
  }
}
