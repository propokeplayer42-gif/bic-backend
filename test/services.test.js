import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { MemoryDb } from '../src/db/memoryDb.js';
import { seedIfEmpty } from '../src/db/seed.js';
import { createServices } from '../src/services/index.js';

let db, s, admin, op1, op2;

beforeEach(async () => {
  db = new MemoryDb();
  await db.init();
  await seedIfEmpty(db);
  s = createServices(db);
  [admin, op1, op2] = await s.empleados.list(); // 1000, 1001, 1002
});

const importar = (rows) => s.pedidos.importRows(rows);
const fila = (o = {}) => ({ numero: '1', cliente: 'Cliente 1', producto: 'azul', cantidad: 1000, piezasPorCaja: 50, ...o });
const primerPedido = async () => (await s.pedidos.list())[0];

describe('pedidos', () => {
  it('importa y calcula las cajas necesarias (RF-22)', async () => {
    const r = await importar([fila()]);
    assert.equal(r.agregados, 1);
    const p = await primerPedido();
    assert.equal(p.totalCajas, 20);
    assert.equal(p.estatus, 'No iniciado');
    assert.equal(p.siguienteCaja, 1);
    assert.equal(p.siguientePiezas, 50);
  });

  it('usa 50 piezas por caja si no se indica', async () => {
    await importar([{ numero: '9', cliente: 'C', producto: 'roja', cantidad: 120 }]);
    const p = await primerPedido();
    assert.equal(p.piezasPorCaja, 50);
    assert.equal(p.totalCajas, 3);
  });

  it('acepta cantidades como texto, como llegan de un CSV', async () => {
    const r = await importar([{ numero: '7', cliente: 'C', producto: ' Azul ', cantidad: '120', piezasPorCaja: '' }]);
    assert.equal(r.agregados, 1);
    const p = await primerPedido();
    assert.deepEqual([p.cantidad, p.piezasPorCaja, p.producto], [120, 50, 'azul']);
  });

  it('rechaza filas inválidas y omite duplicados', async () => {
    const r = await importar([fila(), fila(), fila({ numero: '' }), fila({ numero: '2', cantidad: 0 }), fila({ numero: '3', piezasPorCaja: -5 })]);
    assert.equal(r.agregados, 1);
    assert.equal(r.omitidos, 1);
    assert.equal(r.errores.length, 3);
    assert.match(r.errores[0], /Fila 4/);
  });

  it('solo elimina pedidos "No iniciado" (RF-14)', async () => {
    await importar([fila(), fila({ numero: '2' })]);
    const [p1, p2] = await s.pedidos.list();
    await s.etiquetas.create(p1.id, op1);
    await assert.rejects(s.pedidos.remove(p1.id), { status: 409 });
    await s.pedidos.remove(p2.id);
    assert.equal((await s.pedidos.list()).length, 1);
  });
});

describe('etiquetas', () => {
  it('asigna caja y piezas en automático, y pasa No iniciado -> Progreso -> Terminado (RF-05, RF-15)', async () => {
    await importar([fila({ cantidad: 120 })]); // 3 cajas: 50, 50, 20
    const { id } = await primerPedido();

    const e1 = await s.etiquetas.create(id, op1);
    assert.deepEqual([e1.caja, e1.piezas], [1, 50]);
    assert.equal((await s.pedidos.get(id)).estatus, 'Progreso');

    await s.etiquetas.create(id, op1);
    const e3 = await s.etiquetas.create(id, op2);
    assert.deepEqual([e3.caja, e3.piezas], [3, 20]);
    const final = await s.pedidos.get(id);
    assert.equal(final.estatus, 'Terminado');
    assert.equal(final.avance, 100);
  });

  it('nunca genera más etiquetas de las necesarias (RF-22)', async () => {
    await importar([fila({ cantidad: 100 })]);
    const { id } = await primerPedido();
    await s.etiquetas.create(id, op1);
    await s.etiquetas.create(id, op1);
    await assert.rejects(s.etiquetas.create(id, op1), { status: 409 });
    assert.equal((await s.etiquetas.list(op1)).length, 2);
  });

  it('con peticiones simultáneas no repite cajas ni se pasa del límite', async () => {
    await importar([fila({ cantidad: 100 })]); // 2 cajas
    const { id } = await primerPedido();
    const intentos = await Promise.allSettled([op1, op2, op1, op2, op1].map((o) => s.etiquetas.create(id, o)));

    assert.equal(intentos.filter((i) => i.status === 'fulfilled').length, 2);
    assert.equal(intentos.filter((i) => i.status === 'rejected' && i.reason.status === 409).length, 3);
    const cajas = (await s.etiquetas.list(op1)).map((e) => e.caja).sort();
    assert.deepEqual(cajas, [1, 2]);
  });

  it('no reutiliza el id de una etiqueta eliminada (la bitácora sigue apuntando a la correcta)', async () => {
    await importar([fila()]);
    const p = await primerPedido();
    await s.etiquetas.create(p.id, op1);
    const borrada = await s.etiquetas.create(p.id, op1);
    await s.etiquetas.remove(borrada.id, op1);
    const nueva = await s.etiquetas.create(p.id, op1);
    assert.notEqual(nueva.id, borrada.id);
    assert.equal(nueva.caja, borrada.caja); // la caja liberada sí se vuelve a usar
    assert.equal((await s.etiquetas.auditoria()).filter((a) => a.etiquetaId === nueva.id).length, 0);
  });

  it('el operador elimina solo sus etiquetas dentro del turno; el admin no', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
    await importar([fila()]);
    const { id } = await primerPedido();
    const e = await s.etiquetas.create(id, op1);

    await assert.rejects(s.etiquetas.remove(e.id, op2), { status: 403 });
    await assert.rejects(s.etiquetas.remove(e.id, admin), { status: 403 });

    const delTurno = async (actor) => (await s.etiquetas.list(actor))[0].delTurno;
    assert.deepEqual([await delTurno(op1), await delTurno(op2), await delTurno(admin)], [true, false, false]);

    await s.etiquetas.remove(e.id, op1);
    assert.equal((await s.etiquetas.list(op1)).length, 0);

    const vieja = await s.etiquetas.create(id, op1);
    t.mock.timers.tick(13 * 3600 * 1000); // pasa el turno de 12 h
    assert.equal(await delTurno(op1), false);
    await assert.rejects(s.etiquetas.remove(vieja.id, op1), { status: 403 });
  });

  it('editar cambia la línea de pedido, reasigna caja y registra en la bitácora (RF-21)', async () => {
    await importar([fila(), fila({ numero: '2', cliente: 'Cliente 2', producto: 'negra', cantidad: 300, piezasPorCaja: 100 })]);
    const [p1, p2] = await s.pedidos.list();
    const e = await s.etiquetas.create(p1.id, op1);

    const editada = await s.etiquetas.update(e.id, p2.id, admin);
    assert.equal(editada.cliente, 'Cliente 2');
    assert.equal(editada.producto, 'negra');
    assert.deepEqual([editada.caja, editada.piezas], [1, 100]);

    await s.etiquetas.reimprimir(e.id, op1);
    const bitacora = await s.etiquetas.auditoria();
    assert.deepEqual(bitacora.map((b) => b.accion), ['Reimpresa', 'Editada']);
    assert.equal(bitacora[1].empleado, admin.numero);
  });
});

describe('empleados', () => {
  it('guarda la contraseña cifrada y nunca la expone (RNF-05)', async () => {
    await s.empleados.create({ numero: '2000', nombre: 'Ana', apellido: 'Ruiz', turno: 'Nocturno', rol: 'Operador', password: 'secreto1' });
    const guardado = await db.empleados.findOne({ numero: '2000' });
    assert.ok(!JSON.stringify(guardado).includes('secreto1'));
    assert.ok(guardado.passwordHash.startsWith('scrypt$'));
    assert.equal((await s.empleados.verificarCredenciales('2000', 'secreto1')).numero, '2000');
    assert.equal((await s.empleados.list()).find((e) => e.numero === '2000').passwordHash, undefined);
  });

  it('valida credenciales (RF-01)', async () => {
    assert.equal((await s.empleados.verificarCredenciales('1000', 'admin123')).rol, 'Administrador');
    assert.equal(await s.empleados.verificarCredenciales('1000', 'mala'), null);
    assert.equal(await s.empleados.verificarCredenciales('9999', 'admin123'), null);
  });

  it('un objeto en lugar del número no sirve para saltarse el login (inyección de operadores)', async () => {
    assert.equal(await s.empleados.verificarCredenciales({ $ne: null }, 'admin123'), null);
    assert.equal(await s.empleados.vigente({ $ne: null }), null);
  });

  it('rechaza duplicados y datos inválidos', async () => {
    const base = { nombre: 'X', apellido: 'Y', turno: 'Matutino', rol: 'Operador', password: '123456' };
    await assert.rejects(s.empleados.create({ ...base, numero: '1001' }), { status: 409 });
    await assert.rejects(s.empleados.create({ ...base, numero: '3000', turno: 'Raro' }), { status: 400 });
    await assert.rejects(s.empleados.create({ ...base, numero: '3001', password: '123' }), { status: 400 });
  });

  it('no permite borrarse a sí mismo ni dejar el sistema sin administrador', async () => {
    await assert.rejects(s.empleados.remove(admin.numero, admin), { status: 409 });
    await assert.rejects(s.empleados.update(admin.numero, { rol: 'Operador' }), { status: 409 });
  });

  it('editar sin contraseña conserva la anterior', async () => {
    await s.empleados.update('1001', { nombre: 'Alex' });
    assert.equal((await s.empleados.verificarCredenciales('1001', 'oper123')).nombre, 'Alex');
  });
});
