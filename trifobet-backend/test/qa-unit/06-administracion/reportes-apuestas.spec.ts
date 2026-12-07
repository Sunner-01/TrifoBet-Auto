import { createClient } from '@supabase/supabase-js';
import { config, database, ok, fail, writes } from '../helpers';
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

import { ReportesService } from '../../../src/reportes/reportes.service';
import { AdminApuestasService } from '../../../src/admin/admin-apuestas.service';
describe('Administración / reportes y apuestas', () => {
  let db: any, r: ReportesService, a: AdminApuestasService;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    r = new ReportesService(config);
    a = new AdminApuestasService(config);
  });
  it('[UNI-136] flujo de caja suma depósitos y resta retiros con rango', async () => {
    db.queue(
      'transaccion',
      ok([{ monto: '100.25' }, { monto: 20 }]),
      ok([{ monto: '50' }]),
    );
    expect(await r.getCashflow('2026-01-01', '2026-01-31')).toEqual({
      totalDepositos: 120.25,
      totalRetiros: 50,
      balance: 70.25,
    });
    for (const call of db.calls)
      expect(call.ops).toEqual(
        expect.arrayContaining([
          ['gte', 'fecha_creacion', '2026-01-01'],
          ['lte', 'fecha_creacion', '2026-01-31'],
        ]),
      );
  });
  it('[UNI-137] GGR permite pérdida de la casa', async () => {
    db.queue('transaccion', ok([{ monto: 100 }]), ok([{ monto: 150 }]));
    expect(await r.getGGR()).toEqual({
      totalApostado: 100,
      totalPagado: 150,
      ggr: -50,
    });
  });
  it('[UNI-138] reporte agrupa método relacional lista y legado', async () => {
    db.queue(
      'transaccion',
      ok([
        { monto: 10, metodo_pago: { nombre: 'Yape' } },
        { monto: '20', metodo_pago: [{ nombre: 'Yape' }] },
        { monto: 5, metodo: 'Banco' },
        { monto: 3 },
      ]),
    );
    expect(await r.getDepositosPorMetodo()).toEqual([
      { metodo: 'Yape', total: 30 },
      { metodo: 'Banco', total: 5 },
      { metodo: 'Transferencia Bancaria', total: 3 },
    ]);
  });
  it('[UNI-139] kardex se restringe al jugador elegido', async () => {
    db.queue('transaccion', ok([]));
    await r.getKardexJugador(7);
    expect(db.calls[0].ops).toContainEqual(['eq', 'usuario_id', 7]);
  });
  it('[UNI-140] ingresos deportivos descuentan ganancias y cashouts', async () => {
    db.queue(
      'apuesta',
      ok([
        { estado: 'ganada', monto: '10', ganancia_potencial: '30' },
        { estado: 'cashout', monto: '20', monto_cashout: '17' },
        { estado: 'pendiente', monto: '50' },
      ]),
    );
    expect(await a.getEstadisticasApuestas()).toEqual({
      eventosActivos: 1,
      totalVolumen: 80,
      totalIngresos: 33,
    });
  });
  it('[UNI-141] listado admin adjunta selecciones por apuesta', async () => {
    db.queue('apuesta', { data: [{ id: 3 }], count: 1, error: null });
    db.queue('item_apuesta', ok([{ id: 6 }]));
    const result = await a.getTodasApuestas({ estado: 'pendiente' });
    expect(result.data).toEqual([{ id: 3, items: [{ id: 6 }] }]);
    expect(db.calls[1].ops).toContainEqual(['eq', 'apuesta_id', 3]);
  });
});
