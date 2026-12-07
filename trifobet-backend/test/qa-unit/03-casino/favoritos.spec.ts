import { createClient } from '@supabase/supabase-js';
import { config, database, ok, fail, writes } from '../helpers';
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

import { CasinoFavoritosService } from '../../../src/juegos-casino/casino-favoritos.service';
describe('Casino / favoritos del cliente', () => {
  let db: any, s: CasinoFavoritosService;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new CasinoFavoritosService(config);
  });
  test.each([0, -1, 'abc', null, 1.5, Number.MAX_SAFE_INTEGER + 1])(
    '[UNI-079] identidad inválida %s',
    async (id) => {
      await expect(s.list(id)).rejects.toThrow('Sesión inválida');
      expect(db.from).not.toHaveBeenCalled();
    },
  );
  it('[UNI-080] lista IDs numéricos solo juegos habilitados del propietario', async () => {
    db.queue('favorito_casino', ok([{ juego_casino_id: '3' }]));
    expect(await s.list('7')).toEqual([3]);
    expect(db.calls[0].ops).toEqual(
      expect.arrayContaining([
        ['eq', 'usuario_id', 7],
        ['eq', 'juego_casino.habilitado', true],
      ]),
    );
  });
  it('[UNI-081] lista vacía', async () => {
    db.queue('favorito_casino', ok(null));
    expect(await s.list(7)).toEqual([]);
  });
  it('[UNI-082] alta repetida es idempotente ante clave duplicada', async () => {
    db.queue('juego_casino', ok({ id: 3 }));
    db.queue('favorito_casino', { data: null, error: { code: '23505' } });
    expect(await s.add(7, 3)).toEqual({ juego_casino_id: 3, favorito: true });
  });
  it('[UNI-083] juego inexistente no se agrega', async () => {
    db.queue('juego_casino', ok(null));
    await expect(s.add(7, 3)).rejects.toThrow('no existe');
    expect(writes(db, 'favorito_casino', 'insert')).toEqual([]);
  });
  it('[UNI-084] error al guardar se comunica', async () => {
    db.queue('juego_casino', ok({ id: 3 }));
    db.queue('favorito_casino', fail());
    await expect(s.add(7, 3)).rejects.toThrow('No se pudo guardar');
  });
  it('[UNI-085] eliminar filtra simultáneamente dueño y juego', async () => {
    db.queue('favorito_casino', ok());
    expect(await s.remove(7, 3)).toEqual({
      juego_casino_id: 3,
      favorito: false,
    });
    expect(db.calls[0].ops).toEqual(
      expect.arrayContaining([
        ['delete'],
        ['eq', 'usuario_id', 7],
        ['eq', 'juego_casino_id', 3],
      ]),
    );
  });
  it('[UNI-086] configuración ausente produce error controlado', async () => {
    s = new CasinoFavoritosService({ get: () => undefined } as any);
    await expect(s.list(7)).rejects.toThrow('no está configurado');
  });
  test.each(['list', 'remove'])(
    '[UNI-087] %s comunica fallo de almacenamiento',
    async (method) => {
      db.queue('favorito_casino', fail());
      await expect((s as any)[method](7, 3)).rejects.toThrow();
    },
  );
});
