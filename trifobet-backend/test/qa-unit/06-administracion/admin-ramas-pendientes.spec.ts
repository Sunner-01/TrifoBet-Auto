jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
jest.mock('bcrypt', () => ({ hash: jest.fn().mockResolvedValue('hash-qa') }));
import { createClient } from '@supabase/supabase-js';
import * as bcrypt from 'bcrypt';
import { AdminUsersService } from '../../../src/admin/admin-users.service';
import { AdminJuegosCasinoService } from '../../../src/admin/admin-juegos-casino.service';
import { PersonalService } from '../../../src/admin/personal.service';
import { config, database, ok, fail, writes } from '../helpers';
describe('Administración / ramas de usuarios', () => {
  let db: any, s: AdminUsersService;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new AdminUsersService(config);
  });
  test.each([{}, { habilitado: '', rol_id: '' }])(
    'listado vacío sin filtros %#',
    async (params) => {
      db.queue('usuario', ok(null));
      expect(await s.getUsuarios(params)).toMatchObject({
        data: [],
        total: 0,
        page: 1,
        limit: 20,
      });
      expect(db.calls[0].ops.filter((o) => o[0] === 'eq')).toEqual([]);
    },
  );
  test('listado habilitados conserva filtro', async () => {
    db.queue('usuario', { data: [{ id: 7 }], count: 1 });
    await s.getUsuarios({ habilitado: 'true' });
    expect(db.calls[0].ops).toContainEqual(['eq', 'habilitado', true]);
  });
  test('listado fallido informa error', async () => {
    db.queue('usuario', fail('consulta'));
    await expect(s.getUsuarios({})).rejects.toThrow('consulta');
  });
  test.each([ok(null), fail('consulta')])(
    'detalle inexistente o fallido %#',
    async (result) => {
      db.queue('usuario', result);
      await expect(s.getUsuario(7)).rejects.toThrow('Usuario no encontrado');
    },
  );
  test('actualiza todos los campos permitidos, ignorando secretos', async () => {
    const dto = {
      nombre: 'Ana',
      apellido1: 'Perez',
      apellido2: 'Lopez',
      correo: 'qa@example.test',
      telefono: '71234567',
      saldo: 0,
      verificado: false,
      habilitado: false,
      rol_id: 3,
      pais_codigo: 'BO',
    };
    db.queue('usuario', ok(), ok({ id: 7, ...dto }));
    expect(
      await s.updateUsuario(7, { ...dto, contrasena_hash: 'ignorar' }),
    ).toEqual({ id: 7, ...dto });
    expect(writes(db, 'usuario')).toEqual([dto]);
  });
  test('fallo actualizando no consulta éxito', async () => {
    db.queue('usuario', fail('actualización'));
    await expect(s.updateUsuario(7, { nombre: 'Ana' })).rejects.toThrow(
      'actualización',
    );
    expect(db.calls).toHaveLength(1);
  });
  test('fallo cambiando habilitación no devuelve éxito', async () => {
    db.queue('usuario', ok({ habilitado: true }), fail('estado'));
    await expect(s.toggleHabilitado(7)).rejects.toThrow('estado');
  });
  test('estadísticas vacías no producen NaN', async () => {
    db.queue('usuario', {}, {}, {}, ok(null), {});
    expect(Object.values(await s.getStats())).toEqual([0, 0, 0, 0, 0]);
  });
});
describe('Administración / catálogo de casino', () => {
  let db: any, s: AdminJuegosCasinoService;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new AdminJuegosCasinoService(config);
  });
  test.each([
    'getAllGamesAdmin',
    'getAllGamesAdminStats',
    'createGame',
    'updateGame',
    'deleteGame',
  ])('%s informa error DB', async (method) => {
    db.queue('juego_casino', fail('catálogo'));
    await expect((s as any)[method](1, {})).rejects.toThrow('catálogo');
  });
  test('fallo leyendo partidas se informa', async () => {
    db.queue('juego_casino', ok([]));
    db.queue('game_logs', fail('partidas'));
    await expect(s.getAllGamesAdminStats()).rejects.toThrow('partidas');
  });
  test('actualizar juego inexistente rechaza', async () => {
    db.queue('juego_casino', ok(null));
    await expect(s.updateGame(1, {})).rejects.toThrow('Juego no encontrado');
  });
  test('lista juegos sin partidas con métricas cero', async () => {
    db.queue(
      'juego_casino',
      ok([
        { nombre: 'Blackjack' },
        { nombre: 'Slots' },
        { nombre: 'Plinko' },
        { nombre: 'Nebula' },
        { nombre: 'Chicken Road' },
        { nombre: null },
      ]),
    );
    db.queue('game_logs', ok(null));
    const result = await s.getAllGamesAdminStats();
    expect(result).toHaveLength(6);
    for (const game of result)
      expect(game).toMatchObject({
        montoApostado: 0,
        montoRetorno: 0,
        gananciaNeta: 0,
        partidasJugadas: 0,
        ingresoHoy: 0,
        jugadoresActivos: 0,
      });
  });
  test('partidas repetidas agrupan jugadores y separan ingreso del día', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-03T12:00:00Z'));
    db.queue('juego_casino', ok([{ nombre: 'Tragamonedas' }]));
    db.queue(
      'game_logs',
      ok([
        {
          game_type: 'TRAGAMONEDAS',
          bet: 10,
          profit: -10,
          user_id: '7',
          created_at: '2026-12-03T10:00:00Z',
        },
        {
          game_type: 'tragamonedas',
          bet: '20',
          profit: '30',
          user_id: '7',
          created_at: '2026-12-02T10:00:00Z',
        },
        { game_type: null, bet: null, profit: null, created_at: null },
      ]),
    );
    expect((await s.getAllGamesAdminStats())[0]).toMatchObject({
      montoApostado: 30,
      montoRetorno: 50,
      gananciaNeta: -20,
      partidasJugadas: 2,
      ingresoHoy: 10,
      jugadoresActivos: 1,
    });
  });
});
describe('Administración / gestión de personal', () => {
  let db: any, s: PersonalService;
  const dto = {
    nombre: 'Ana',
    correo: 'qa@example.test',
    nombre_usuario: 'qa-cajero',
    rol_id: '3',
  };
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new PersonalService(config);
  });
  test('crea personal con contraseña cifrada y rol numérico', async () => {
    db.queue('usuario', ok(null), ok({ id: 7 }));
    expect(await s.createPersonal(dto)).toEqual({ id: 7 });
    expect(bcrypt.hash).toHaveBeenCalledWith(expect.any(String), 10);
    expect(writes(db, 'usuario', 'insert')).toEqual([
      {
        ...dto,
        rol_id: 3,
        contrasena_hash: 'hash-qa',
        habilitado: true,
        verificado: true,
      },
    ]);
  });
  test('duplicado no crea personal', async () => {
    db.queue('usuario', ok({ id: 7 }));
    await expect(s.createPersonal(dto)).rejects.toThrow('ya está en uso');
    expect(writes(db, 'usuario', 'insert')).toEqual([]);
  });
  test('fallo creando personal se informa', async () => {
    db.queue('usuario', ok(null), fail('alta'));
    await expect(s.createPersonal(dto)).rejects.toThrow('alta');
  });
  test.each([true, false])(
    'habilitación cambia desde %s',
    async (habilitado) => {
      db.queue('usuario', ok({ rol_id: 3, habilitado }), ok());
      expect(await s.toggleHabilitado(7)).toEqual({
        id: 7,
        habilitado: !habilitado,
      });
      expect(writes(db, 'usuario')).toEqual([{ habilitado: !habilitado }]);
    },
  );
  test('restablecer contraseña persiste solo hash', async () => {
    db.queue('usuario', ok({ rol_id: 3 }), ok());
    expect(await s.resetPassword(7)).toMatchObject({ success: true });
    expect(writes(db, 'usuario')).toEqual([{ contrasena_hash: 'hash-qa' }]);
  });
  test('actualiza datos y convierte rol', async () => {
    db.queue('usuario', ok({ rol_id: 3 }), ok());
    expect(await s.updatePersonal(7, dto)).toEqual({ success: true });
    expect(writes(db, 'usuario')).toEqual([{ ...dto, rol_id: 3 }]);
  });
  test.each(['toggleHabilitado', 'resetPassword', 'updatePersonal'])(
    '%s informa fallo de escritura',
    async (method) => {
      db.queue(
        'usuario',
        ok({ rol_id: 3, habilitado: true }),
        fail('escritura'),
      );
      await expect((s as any)[method](7, dto)).rejects.toThrow('escritura');
    },
  );
  test('listado vacío aplica búsqueda y límite', async () => {
    db.queue('usuario', ok(null));
    expect(await s.getPersonal({ page: 2, limit: 500, search: 'Ana' })).toEqual(
      { data: [], total: 0, page: 2, limit: 100, totalPages: 0 },
    );
    expect(db.calls[0].ops).toContainEqual(['range', 100, 199]);
    expect(
      db.calls[0].ops.some((o) => o[0] === 'or' && o[1].includes('Ana')),
    ).toBe(true);
  });
  test('error del listado se informa', async () => {
    db.queue('usuario', fail('listado'));
    await expect(s.getPersonal({})).rejects.toThrow('listado');
  });
  test('estadísticas agregan gestiones y omiten fechas fuera del período', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-03T12:00:00Z'));
    db.queue(
      'transaccion',
      { count: 2 },
      { count: 1 },
      ok([
        { fecha_procesado: '2026-12-03T10:00:00Z', estado: 'aprobado' },
        { fecha_procesado: null, estado: 'aprobado' },
        { fecha_procesado: '2026-11-01T10:00:00Z', estado: 'rechazado' },
      ]),
    );
    db.queue(
      'solicitud_recarga',
      { count: 1 },
      { count: 0 },
      ok([{ fecha_procesado: '2026-12-03T11:00:00Z', estado: 'rechazado' }]),
    );
    const result = await s.getPersonalStats(7);
    expect(result).toMatchObject({
      id: 7,
      totalAprobadas: 3,
      totalRechazadas: 1,
      total: 4,
      tasaAprobacion: 75,
    });
    expect(result.historial.at(-1)).toEqual({
      fecha: '2026-12-03',
      aprobadas: 1,
      rechazadas: 1,
    });
    expect(result.historial).toHaveLength(7);
  });
});
