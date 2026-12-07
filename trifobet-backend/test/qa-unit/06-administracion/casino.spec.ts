import { createClient } from '@supabase/supabase-js';
import { config, database, ok, fail, writes } from '../helpers';
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

import { AdminJuegosCasinoService } from '../../../src/admin/admin-juegos-casino.service';
describe('Administración / catálogo y métricas casino', () => {
  let db: any, s: AdminJuegosCasinoService;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new AdminJuegosCasinoService(config);
  });
  it('[UNI-116] ganancias de casa y retornos difieren del beneficio del jugador', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-01T12:00:00Z'));
    db.queue(
      'juego_casino',
      ok([
        { id: 1, nombre: 'Blackjack' },
        { id: 2, nombre: 'Plinko' },
      ]),
    );
    db.queue(
      'game_logs',
      ok([
        {
          game_type: 'blackjack',
          bet: 10,
          profit: 20,
          user_id: 7,
          created_at: '2026-12-01T10:00:00Z',
        },
        {
          game_type: 'blackjack',
          bet: '10',
          profit: -10,
          user_id: 7,
          created_at: '2026-11-30T10:00:00Z',
        },
      ]),
    );
    const r = await s.getAllGamesAdminStats();
    expect(r[0]).toMatchObject({
      montoApostado: 20,
      montoRetorno: 30,
      gananciaNeta: -10,
      partidasJugadas: 2,
      jugadoresActivos: 1,
      ingresoHoy: -20,
    });
    expect(r[1]).toMatchObject({ partidasJugadas: 0, jugadoresActivos: 0 });
  });
  it('[UNI-117] error de consulta catálogo se comunica', async () => {
    db.queue('juego_casino', fail('db-error'));
    await expect(s.getAllGamesAdmin()).rejects.toThrow('db-error');
  });
  it('[UNI-118] actualización de juego inexistente no informa éxito', async () => {
    db.queue('juego_casino', ok(null));
    await expect(s.updateGame(1, { habilitado: false })).rejects.toThrow(
      'Juego no encontrado',
    );
  });
  it('[UNI-119] eliminar juego filtra identificador', async () => {
    db.queue('juego_casino', ok());
    await s.deleteGame(4);
    expect(db.calls[0].ops).toContainEqual(['eq', 'id', 4]);
    expect(writes(db, 'juego_casino', 'delete')).toHaveLength(1);
  });
});
