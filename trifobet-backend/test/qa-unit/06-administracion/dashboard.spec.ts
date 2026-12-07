import { createClient } from '@supabase/supabase-js';
import { config, database, ok, fail, writes } from '../helpers';
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

import { AdminDashboardService } from '../../../src/admin/admin-dashboard.service';
import { AdminService } from '../../../src/admin/admin.service';
describe('Administración / dashboard y servicio general', () => {
  let db: any;
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-01T16:00:00Z'));
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
  });
  test.each([
    ['7d', 7],
    ['30d', 30],
    ['all', 30],
  ])(
    '[UNI-168] rango %s produce %s días con métricas coherentes',
    async (range, days) => {
      db.queue('usuario', { count: 10 }, { count: 2 }, ok([]));
      db.queue(
        'transaccion',
        ok([{ monto: '100' }]),
        ok([{ monto: '20' }]),
        { count: 3 },
        { count: 4 },
        ok([]),
        ok([]),
        ok([]),
        ok([]),
      );
      db.queue(
        'apuesta',
        ok([
          { estado: 'ganada', monto: 10, ganancia_potencial: 30 },
          { estado: 'pendiente', monto: 40 },
        ]),
      );
      db.queue('verificacion_identidad', { count: 2 });
      db.queue(
        'game_logs',
        ok([
          { bet: 10, profit: -10 },
          { bet: 10, profit: 20 },
        ]),
      );
      const result = await new AdminDashboardService(config).getDashboardStats(
        range as string,
      );
      expect(result.chartData).toHaveLength(days as number);
      expect(result.kpis).toMatchObject({
        usuariosTotales: 10,
        totalRecargas: 100,
        totalRetiros: 20,
        totalApostado: 50,
        ggr: 20,
        apuestasActivas: 1,
        casinoVolumen: 20,
        casinoGGR: -10,
      });
    },
  );
  it('[UNI-169] servicio general rechaza usuario inexistente', async () => {
    db.queue('usuario', ok(null));
    await expect(new AdminService(config).getUsuario(7)).rejects.toThrow(
      'Usuario no encontrado',
    );
  });
});
