import fs from 'node:fs';
import path from 'node:path';

/**
 * Base de datos local: un archivo JSON.
 * Es la única parte que toca el disco; los servicios solo leen/escriben `store.data` y llaman `save()`.
 * Para pasar a MongoDB/Supabase más adelante, esta capa es la que se reemplaza.
 *
 * Con file = null vive solo en memoria (se usa en las pruebas).
 */
export class Store {
  constructor(file, seedFn) {
    this.file = file;
    if (file && fs.existsSync(file)) {
      this.data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } else {
      this.data = seedFn();
      this.save();
    }
  }

  save() {
    if (!this.file) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2)); // escritura atómica
    fs.renameSync(tmp, this.file);
  }

  /**
   * Id nuevo que nunca se reutiliza, aunque se borre el último registro
   * (si se reutilizara, la bitácora apuntaría a una etiqueta distinta).
   */
  nextId(coleccion) {
    const seq = (this.data.seq ??= {});
    // Bases de datos creadas antes de existir `seq`: se parte del id más alto.
    seq[coleccion] ??= this.data[coleccion].reduce((m, x) => Math.max(m, x.id), 0);
    return ++seq[coleccion];
  }
}
