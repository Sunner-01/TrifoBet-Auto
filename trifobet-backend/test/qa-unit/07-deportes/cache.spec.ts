import { createClient } from '@supabase/supabase-js';
import { config, database, ok, fail, writes } from '../helpers';
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

import { DeportesService } from '../../../src/deportes/deportes.service';
describe('Deportes / caché y selección de partidos', () => {
  let db: any, s: DeportesService, api: any, cuotas: any;
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-01T16:00:00Z'));
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    api = { fetchFixturesByDate: jest.fn().mockResolvedValue([]) };
    cuotas = {
      generarCuotasProfesionales: jest.fn().mockReturnValue({ main: {} }),
    };
    s = new DeportesService(config, api, cuotas);
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  it('[UNI-164] caché reciente evita llamada API', async () => {
    const p = {
      id: 1,
      fecha: '2026-12-01T18:00:00Z',
      estado: 'NS',
      updated_at: '2026-12-01T15:59:00Z',
    };
    db.queue('partidos_futbol', ok(), ok([p]));
    expect(await s.obtenerPartidosFutbol('2026-12-01')).toEqual({
      '2026-12-01': [p],
    });
    expect(api.fetchFixturesByDate).not.toHaveBeenCalled();
  });
  it('[UNI-165] caché de hoy vencida solicita actualización', async () => {
    db.queue(
      'partidos_futbol',
      ok(),
      ok([
        { fecha: '2026-12-01T18:00:00Z', updated_at: '2026-12-01T15:00:00Z' },
      ]),
    );
    expect(await s.obtenerPartidosFutbol('2026-12-01')).toEqual({});
    expect(api.fetchFixturesByDate).toHaveBeenCalledWith('2026-12-01');
  });
  it('[UNI-166] transformación de fixture conserva ID equipos marcador y cuotas', async () => {
    db.queue('partidos_futbol', ok(), ok([]), ok());
    api.fetchFixturesByDate.mockResolvedValue([
      {
        fixture: {
          id: 11,
          date: '2026-12-01T18:00:00Z',
          status: { short: 'NS', elapsed: null },
        },
        league: { name: 'Liga QA' },
        teams: { home: { name: 'A' }, away: { name: 'B' } },
        goals: { home: 0, away: 0 },
      },
    ]);
    const result = await s.obtenerPartidosFutbol('2026-12-01');
    expect(result['2026-12-01'][0]).toMatchObject({
      id: 11,
      equipo_local: 'A',
      equipo_visitante: 'B',
      goles_local: 0,
      cuotas: { main: {} },
    });
    expect(writes(db, 'partidos_futbol', 'upsert')[0]).toHaveLength(1);
  });
  it('[UNI-167] excluye antiguos terminados y prioriza en vivo', async () => {
    db.queue(
      'partidos_futbol',
      ok(),
      ok([
        {
          id: 1,
          fecha: '2026-12-01T18:00:00Z',
          estado: 'NS',
          updated_at: '2026-12-01T15:59:00Z',
        },
        { id: 2, fecha: '2026-12-01T12:00:00Z', estado: 'FT' },
        { id: 3, fecha: '2026-12-01T12:00:00Z', estado: 'LIVE' },
      ]),
    );
    const result = await s.obtenerPartidosFutbol('2026-12-01');
    expect(result['2026-12-01'].map((p: any) => p.id)).toEqual([3, 1]);
    expect(db.calls[0].ops).toContainEqual([
      'not',
      'estado',
      'in',
      '(1H,2H,HT,ET,P,BT,LIVE)',
    ]);
  });
});
