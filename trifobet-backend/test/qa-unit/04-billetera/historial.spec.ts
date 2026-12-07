import { createClient } from '@supabase/supabase-js';
import { config, database, ok, fail, writes } from '../helpers';
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

import { TransaccionesService } from '../../../src/transacciones/transacciones.service';
describe('Billetera / historial y medios de pago', () => {
  let db: any, s: TransaccionesService;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new TransaccionesService(config);
  });
  it('[UNI-130] historial filtra dueño tipos estado y página', async () => {
    db.queue(
      'transaccion',
      ok([{ id: 1, monto: '10.25', fecha_creacion: '2026-01-01' }]),
    );
    const r = await s.obtenerHistorial(
      7,
      'deposito,retiro',
      'pendiente',
      10,
      20,
    );
    expect(r).toMatchObject({
      pagina: 3,
      porPagina: 10,
      transacciones: [{ id: 1, monto: 10.25 }],
    });
    expect(db.calls[0].ops).toEqual(
      expect.arrayContaining([
        ['eq', 'usuario_id', 7],
        ['in', 'tipo', ['deposito', 'retiro']],
        ['eq', 'estado', 'pendiente'],
        ['range', 20, 29],
      ]),
    );
  });
  it('[UNI-131] historial vacío conserva total cero', async () => {
    db.queue('transaccion', ok(null));
    expect(await s.obtenerHistorial(7)).toMatchObject({
      total: 0,
      transacciones: [],
    });
  });
  it('[UNI-132] medios de pago y entidad deben estar habilitados', async () => {
    db.queue('metodo_pago', ok([]));
    await s.obtenerMetodosPago();
    expect(db.calls[0].ops).toEqual(
      expect.arrayContaining([
        ['eq', 'habilitado', true],
        ['eq', 'entidad_financiera.habilitado', true],
      ]),
    );
  });
  it('[UNI-133] entidades financieras filtran país', async () => {
    db.queue('entidad_financiera', ok([]));
    await s.obtenerEntidadesFinancieras('BO');
    expect(db.calls[0].ops).toContainEqual(['eq', 'pais_codigo', 'BO']);
  });
  test.each([
    ['obtenerHistorial', 'transaccion'],
    ['obtenerMetodosPago', 'metodo_pago'],
    ['obtenerEntidadesFinancieras', 'entidad_financiera'],
  ])('[UNI-134] %s comunica fallo de base', async (method, table) => {
    db.queue(table, fail());
    await expect((s as any)[method](7)).rejects.toThrow('Error al obtener');
  });
  it('[UNI-135] historial admin busca ID sin filtrar por usuario cliente', async () => {
    db.queue('transaccion', { data: [], count: 0, error: null });
    await s.obtenerHistorialAdmin('todos', 'todos', '17');
    expect(db.calls[0].ops).toContainEqual(['eq', 'id', 17]);
    expect(
      db.calls[0].ops.some((o: any) => o[0] === 'eq' && o[1] === 'usuario_id'),
    ).toBe(false);
  });
});
