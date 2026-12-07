jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
import { createClient } from '@supabase/supabase-js';
import { ReportesService } from '../../../src/reportes/reportes.service';
import { config, database, ok, fail } from '../helpers';
describe('Reportes / filtros, rankings y soporte', () => {
  let db: any, s: ReportesService;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new ReportesService(config);
  });
  test('ranking agrega por jugador, omite registros sin dueño y limita diez', async () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({
      monto: i + 1,
      usuario: { id: i + 1, nombre: 'QA' },
    }));
    rows.push(
      { monto: 20, usuario: [{ id: 1, nombre: 'QA' }] } as any,
      { monto: 100, usuario: null } as any,
    );
    db.queue('transaccion', ok(rows));
    const result = await s.getTopJugadores('2026-12-01', '2026-12-03');
    expect(result).toHaveLength(10);
    expect(result[0]).toEqual({ usuario: { id: 1, nombre: 'QA' }, total: 21 });
    expect(result.slice(1).map((r) => r.total)).toEqual([
      12, 11, 10, 9, 8, 7, 6, 5, 4,
    ]);
    expect(db.calls[0].ops).toEqual(
      expect.arrayContaining([
        ['gte', 'fecha_creacion', '2026-12-01'],
        ['lte', 'fecha_creacion', '2026-12-03'],
      ]),
    );
  });
  test('nuevos registros se agrupan por fecha UTC', async () => {
    db.queue(
      'usuario',
      ok([
        { created_at: '2026-12-01T12:00:00Z' },
        { created_at: '2026-12-01T22:00:00Z' },
        { created_at: '2026-12-02T01:00:00Z' },
      ]),
    );
    expect(await s.getNuevosRegistros('2026-12-01', '2026-12-03')).toEqual([
      { fecha: '2026-12-01', total: 2 },
      { fecha: '2026-12-02', total: 1 },
    ]);
    expect(db.calls[0].ops).toContainEqual(['gte', 'created_at', '2026-12-01']);
  });
  test('soporte agrega estados y categorías', async () => {
    db.queue(
      'ticket_soporte',
      ok([
        { estado: 'abierto', categoria: 'pagos' },
        { estado: 'cerrado', categoria: 'pagos' },
        { estado: 'abierto' },
        { estado: 'en_proceso', categoria: 'cuenta' },
      ]),
    );
    expect(await s.getEficienciaSoporte('2026-12-01', '2026-12-03')).toEqual({
      abiertos: 2,
      cerrados: 1,
      porCategoria: { pagos: 2, Otro: 1, cuenta: 1 },
    });
  });
  test('retiros incluye filtros de fecha y orden', async () => {
    db.queue('transaccion', ok([{ id: 8 }]));
    expect(await s.getRetiros('2026-12-01', '2026-12-03')).toEqual([{ id: 8 }]);
    expect(db.calls[0].ops).toEqual(
      expect.arrayContaining([
        ['eq', 'tipo', 'retiro'],
        ['gte', 'fecha_creacion', '2026-12-01'],
        ['lte', 'fecha_creacion', '2026-12-03'],
      ]),
    );
  });
  test('apuestas usa fecha de apuesta y límite de 500', async () => {
    db.queue('apuesta', ok([{ id: 8 }]));
    expect(await s.getApuestasDeportivas('2026-12-01', '2026-12-03')).toEqual([
      { id: 8 },
    ]);
    expect(db.calls[0].ops).toEqual(
      expect.arrayContaining([
        ['limit', 500],
        ['gte', 'fecha_apuesta', '2026-12-01'],
        ['lte', 'fecha_apuesta', '2026-12-03'],
      ]),
    );
  });
  test.each([
    ['getRetiros', 'transaccion'],
    ['getTopJugadores', 'transaccion'],
    ['getNuevosRegistros', 'usuario'],
    ['getApuestasDeportivas', 'apuesta'],
    ['getEficienciaSoporte', 'ticket_soporte'],
    ['getDepositosPorMetodo', 'transaccion'],
    ['getRentabilidadCasino', 'game_logs'],
  ])('%s sin resultados', async (method, table) => {
    db.queue(table, ok([]));
    const result = await (s as any)[method]();
    expect(result).toEqual(
      method === 'getEficienciaSoporte'
        ? { abiertos: 0, cerrados: 0, porCategoria: {} }
        : [],
    );
  });
  test.each([
    ['getRetiros', 'transaccion'],
    ['getTopJugadores', 'transaccion'],
    ['getNuevosRegistros', 'usuario'],
    ['getApuestasDeportivas', 'apuesta'],
    ['getEficienciaSoporte', 'ticket_soporte'],
    ['getDepositosPorMetodo', 'transaccion'],
    ['getRentabilidadCasino', 'game_logs'],
    ['getKardexJugador', 'transaccion'],
  ])('%s propaga fallo de consulta', async (method, table) => {
    db.queue(table, fail('consulta fallida'));
    await expect((s as any)[method](7)).rejects.toEqual({
      message: 'consulta fallida',
    });
  });
  test('GGR aplica rango a apuestas y premios', async () => {
    db.queue(
      'transaccion',
      ok([{ monto: '100.50' }]),
      ok([{ monto: '20.25' }]),
    );
    expect(await s.getGGR('inicio', 'fin')).toEqual({
      totalApostado: 100.5,
      totalPagado: 20.25,
      ggr: 80.25,
    });
    for (const q of db.calls)
      expect(q.ops).toEqual(
        expect.arrayContaining([
          ['gte', 'fecha_creacion', 'inicio'],
          ['lte', 'fecha_creacion', 'fin'],
        ]),
      );
  });
  test('cashflow vacío produce ceros', async () => {
    db.queue('transaccion', ok(null), ok(null));
    expect(await s.getCashflow()).toEqual({
      totalDepositos: 0,
      totalRetiros: 0,
      balance: 0,
    });
  });
});
