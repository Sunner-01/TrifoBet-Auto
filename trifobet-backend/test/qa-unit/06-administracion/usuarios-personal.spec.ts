import { createClient } from '@supabase/supabase-js';
import { config, database, ok, fail, writes } from '../helpers';
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

import { AdminUsersService } from '../../../src/admin/admin-users.service';
import { PersonalService } from '../../../src/admin/personal.service';
describe('Administración / usuarios y personal', () => {
  let db: any, s: AdminUsersService, p: PersonalService;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new AdminUsersService(config);
    p = new PersonalService(config);
  });
  test.each([true, false])(
    '[UNI-107] cambio de habilitación desde %s',
    async (habilitado) => {
      db.queue(
        'usuario',
        ok({ id: 7, nombre_usuario: 'qa', habilitado }),
        ok(),
      );
      expect(await s.toggleHabilitado(7)).toMatchObject({
        id: 7,
        habilitado: !habilitado,
      });
      expect(writes(db, 'usuario')).toEqual([{ habilitado: !habilitado }]);
    },
  );
  it('[UNI-108] usuario inexistente no se modifica', async () => {
    db.queue('usuario', ok(null));
    await expect(s.toggleHabilitado(7)).rejects.toThrow(
      'Usuario no encontrado',
    );
    expect(writes(db, 'usuario')).toEqual([]);
  });
  it('[UNI-109] actualización vacía/inadmisible rechaza', async () => {
    await expect(s.updateUsuario(7, { contrasena_hash: 'x' })).rejects.toThrow(
      'No se enviaron',
    );
    expect(db.from).not.toHaveBeenCalled();
  });
  it('[UNI-110] paginación limita 100 y filtros se mantienen', async () => {
    db.queue('usuario', { data: [], error: null, count: 0 });
    await s.getUsuarios({
      page: 2,
      limit: 500,
      habilitado: 'false',
      rol_id: '2',
      search: 'qa',
    });
    expect(db.calls[0].ops).toEqual(
      expect.arrayContaining([
        ['range', 100, 199],
        ['eq', 'habilitado', false],
        ['eq', 'rol_id', 2],
      ]),
    );
  });
  it('[UNI-111] estadísticas suman saldos numéricos sin concatenación', async () => {
    db.queue(
      'usuario',
      { count: 3 },
      { count: 2 },
      { count: 1 },
      ok([{ saldo: '10.50' }, { saldo: '20.25' }]),
      { count: 1 },
    );
    expect(await s.getStats()).toEqual({
      totalUsuarios: 3,
      usuariosActivos: 2,
      usuariosSuspendidos: 1,
      saldoTotalEnCuentas: 30.75,
      nuevosUltimos7Dias: 1,
    });
  });
  test.each(['toggleHabilitado', 'resetPassword', 'updatePersonal'])(
    '[UNI-112] personal %s no actúa sobre jugador',
    async (method) => {
      db.queue('usuario', ok({ id: 7, rol_id: 2 }));
      await expect((p as any)[method](7, {})).rejects.toThrow();
      expect(writes(db, 'usuario')).toEqual([]);
    },
  );
  test.each(['toggleHabilitado', 'resetPassword', 'updatePersonal'])(
    '[UNI-113] personal %s informa inexistencia',
    async (method) => {
      db.queue('usuario', ok(null));
      await expect((p as any)[method](7, {})).rejects.toThrow(
        'Usuario no encontrado',
      );
    },
  );
  it('[UNI-114] lista personal excluye jugadores y acumula gestiones', async () => {
    db.queue('usuario', { data: [{ id: 7 }], count: 1, error: null });
    db.queue('transaccion', { count: 3 });
    db.queue('solicitud_recarga', { count: 2 });
    const r = await p.getPersonal({});
    expect(r.data[0].transacciones_procesadas).toBe(5);
    expect(db.calls[0].ops).toContainEqual(['neq', 'rol_id', 2]);
  });
  it('[UNI-115] estadísticas sin gestiones tasa cero e historial siete días', async () => {
    db.queue('transaccion', { count: 0 }, { count: 0 }, ok([]));
    db.queue('solicitud_recarga', { count: 0 }, { count: 0 }, ok([]));
    const r = await p.getPersonalStats(7);
    expect(r).toMatchObject({ total: 0, tasaAprobacion: 0 });
    expect(r.historial).toHaveLength(7);
  });
});
