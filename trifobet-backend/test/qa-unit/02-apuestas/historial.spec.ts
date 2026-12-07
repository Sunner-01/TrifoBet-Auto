import { createClient } from '@supabase/supabase-js';
import { config, database, ok, fail, writes } from '../helpers';
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

import { ApuestasQueryService } from '../../../src/apuestas-deportivas/services/apuestas-query.service';
import {
  historyDateBounds,
  parseHistoryNumber,
} from '../../../src/apuestas-deportivas/dto/historial-filtros';
describe('Apuestas / historial del cliente y fechas Bolivia', () => {
  let db: any, s: ApuestasQueryService;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new ApuestasQueryService(config);
  });
  test.each([0, -1, 1.5, NaN])(
    '[UNI-182] historial rechaza identidad inválida %s',
    async (id) => {
      await expect(s.obtenerHistorial(id)).rejects.toThrow('Sesión inválida');
      expect(db.from).not.toHaveBeenCalled();
    },
  );
  test.each([
    [0, 0],
    [101, 0],
    [20, -1],
    [20, 1.5],
  ])(
    '[UNI-183] paginación inválida limit=%s offset=%s',
    async (limit, offset) => {
      await expect(
        s.obtenerHistorial(7, undefined, limit, offset),
      ).rejects.toThrow('limit');
      expect(db.from).not.toHaveBeenCalled();
    },
  );
  it('[UNI-184] historial filtra propietario fechas y orden estable', async () => {
    db.queue('apuesta', { data: [], count: 0, error: null });
    await s.obtenerHistorial(7, 'ganada', 10, 20, '2026-12-01', '2026-12-01');
    expect(db.calls[0].ops).toEqual(
      expect.arrayContaining([
        ['eq', 'usuario_id', 7],
        ['eq', 'estado', 'ganada'],
        ['gte', 'fecha_creacion', '2026-12-01T04:00:00.000Z'],
        ['lt', 'fecha_creacion', '2026-12-02T04:00:00.000Z'],
        ['range', 20, 29],
        ['order', 'id', { ascending: false }],
      ]),
    );
  });
  it('[UNI-185] detalle traduce importes y selecciones sin perder precisión', async () => {
    db.queue(
      'apuesta',
      ok({
        id: 3,
        usuario_id: 7,
        monto: '10.25',
        cuota_total: '1.8',
        ganancia_potencial: '18.45',
      }),
    );
    db.queue(
      'item_apuesta',
      ok([
        { id: 4, evento_deportivo_id: 5, cuota: '1.8', resultado_bool: false },
      ]),
    );
    expect(await s.obtenerApuestaPorId(3, 7)).toMatchObject({
      id: 3,
      usuarioId: 7,
      monto: 10.25,
      cuotaTotal: 1.8,
      gananciaPotencial: 18.45,
      selecciones: [{ id: 4, eventoId: 5, cuota: 1.8, resultado: false }],
    });
    expect(db.calls[0].ops).toContainEqual(['eq', 'usuario_id', 7]);
  });
  test.each(['2026-02-30', '01/12/2026', '2026-13-01', ''])(
    '[UNI-186] fecha inválida %s rechazada',
    (date) => expect(() => historyDateBounds(date)).toThrow(),
  );
  it('[UNI-187] rango invertido se rechaza', () =>
    expect(() => historyDateBounds('2026-12-02', '2026-12-01')).toThrow(
      'Desde',
    ));
  it('[UNI-188] día bisiesto se incluye hasta inicio exclusivo siguiente', () =>
    expect(historyDateBounds('2024-02-29', '2024-02-29')).toEqual({
      from: '2024-02-29T04:00:00.000Z',
      before: '2024-03-01T04:00:00.000Z',
    }));
  test.each(['1.5', '-1', 'abc', '', '9007199254740992'])(
    '[UNI-189] parámetro numérico inválido %s',
    (value) => expect(() => parseHistoryNumber(value, 20, 'limit')).toThrow(),
  );
  it('[UNI-190] parámetro ausente usa default y cero se conserva', () => {
    expect(parseHistoryNumber(undefined, 20, 'limit')).toBe(20);
    expect(parseHistoryNumber('0', 20, 'offset')).toBe(0);
  });
});
