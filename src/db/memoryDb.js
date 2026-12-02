import fs from 'node:fs';
import path from 'node:path';
import { DuplicateKeyError } from '../utils/errors.js';
import { COLECCIONES, INDICES } from './schema.js';

const copia = (x) => structuredClone(x);
const coincide = (doc, filtro) => Object.entries(filtro).every(([campo, valor]) => doc[campo] === valor);

/**
 * Base de datos en memoria, opcionalmente guardada en un archivo JSON.
 * Se usa en desarrollo (sin Atlas) y en las pruebas. Tiene la misma interfaz que MongoDb:
 *   db.<coleccion>.find / findOne / insertOne / insertMany / updateOne / deleteOne / count
 *   db.nextId(nombre)
 */
export class MemoryDb {
  constructor({ file = null } = {}) {
    this.file = file;
    this.data = Object.fromEntries(COLECCIONES.map((c) => [c, []]));
    this.data.seq = {};
    for (const nombre of COLECCIONES) this[nombre] = this.#coleccion(nombre);
  }

  async init() {
    if (!this.file || !fs.existsSync(this.file)) return;
    const guardado = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    for (const nombre of COLECCIONES) this.data[nombre] = guardado[nombre] ?? [];
    this.data.seq = guardado.seq ?? {};
  }

  async close() {}

  /** Id nuevo que nunca se reutiliza, aunque se borre el último registro. */
  async nextId(nombre) {
    const seq = this.data.seq;
    // Archivos creados antes de existir `seq`: se parte del id más alto.
    seq[nombre] ??= this.data[nombre].reduce((m, x) => Math.max(m, x.id ?? 0), 0);
    seq[nombre] += 1;
    this.#guardar();
    return seq[nombre];
  }

  #guardar() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file); // escritura atómica
  }

  #coleccion(nombre) {
    const docs = () => this.data[nombre];
    const revisarUnicos = (doc, ignorar) => {
      for (const campos of INDICES[nombre]) {
        const repetido = docs().some((d) => d !== ignorar && campos.every((c) => d[c] === doc[c]));
        if (repetido) throw new DuplicateKeyError();
      }
    };

    return {
      find: async (filtro = {}) => docs().filter((d) => coincide(d, filtro)).map(copia),

      findOne: async (filtro) => {
        const d = docs().find((x) => coincide(x, filtro));
        return d ? copia(d) : null;
      },

      insertOne: async (doc) => {
        revisarUnicos(doc);
        docs().push(copia(doc));
        this.#guardar();
      },

      insertMany: async (lista) => {
        for (const doc of lista) {
          revisarUnicos(doc);
          docs().push(copia(doc));
        }
        this.#guardar();
      },

      updateOne: async (filtro, cambios) => {
        const d = docs().find((x) => coincide(x, filtro));
        if (!d) return;
        revisarUnicos({ ...d, ...cambios }, d);
        Object.assign(d, copia(cambios));
        this.#guardar();
      },

      deleteOne: async (filtro) => {
        const i = docs().findIndex((x) => coincide(x, filtro));
        if (i >= 0) {
          docs().splice(i, 1);
          this.#guardar();
        }
      },

      count: async (filtro = {}) => docs().filter((d) => coincide(d, filtro)).length,
    };
  }
}
