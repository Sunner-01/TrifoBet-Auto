jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
import { createClient } from '@supabase/supabase-js';
import { AdminService } from '../../../src/admin/admin.service';
import { AdminDashboardService } from '../../../src/admin/admin-dashboard.service';
import { config, database, ok, fail, writes } from '../helpers';
describe('Administración / servicio general', () => {
  let db: any, s: AdminService;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new AdminService(config);
  });
  test('listado limita página y conserva filtros', async () => {
    db.queue('usuario', { data: [{ id: 7 }], count: 101 });
    expect(
      await s.getUsuarios({
        page: 2,
        limit: 500,
        search: 'ana',
        habilitado: 'false',
        rol_id: '3',
      }),
    ).toMatchObject({ total: 101, page: 2, limit: 100, totalPages: 2 });
    expect(db.calls[0].ops).toEqual(
      expect.arrayContaining([
        ['range', 100, 199],
        ['eq', 'habilitado', false],
        ['eq', 'rol_id', 3],
      ]),
    );
  });
  test('listado vacío usa valores predeterminados', async () => {
    db.queue('usuario', ok(null));
    expect(await s.getUsuarios({})).toEqual({
      data: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    });
  });
  test('error del listado se propaga', async () => {
    db.queue('usuario', fail('consulta'));
    await expect(s.getUsuarios({})).rejects.toThrow('consulta');
  });
  test.each([true, false])(
    'suspender/reactivar desde %s',
    async (habilitado) => {
      db.queue('usuario', ok({ nombre_usuario: 'ana', habilitado }), ok());
      expect(await s.toggleHabilitado(7)).toMatchObject({
        id: 7,
        habilitado: !habilitado,
      });
      expect(writes(db, 'usuario')).toEqual([{ habilitado: !habilitado }]);
    },
  );
  test('fallo al cambiar estado se informa', async () => {
    db.queue('usuario', ok({ habilitado: true }), fail('actualización'));
    await expect(s.toggleHabilitado(7)).rejects.toThrow('actualización');
  });
  test('usuario inexistente no se modifica', async () => {
    db.queue('usuario', ok(null));
    await expect(s.toggleHabilitado(7)).rejects.toThrow(
      'Usuario no encontrado',
    );
    expect(writes(db, 'usuario')).toHaveLength(0);
  });
  test('actualización admite solo campos declarados y devuelve detalle', async () => {
    const dto = {
      nombre: 'Ana',
      apellido1: 'Perez',
      apellido2: 'Lopez',
      correo: 'qa@example.test',
      telefono: '76543210',
      saldo: 20,
      verificado: false,
      habilitado: true,
      rol_id: 3,
      pais_codigo: 'BO',
    };
    db.queue('usuario', ok(), ok({ id: 7, ...dto }));
    expect(
      await s.updateUsuario(7, { ...dto, contrasena_hash: 'no' } as any),
    ).toEqual({ id: 7, ...dto });
    expect(writes(db, 'usuario')).toEqual([dto]);
  });
  test('actualización vacía rechaza', async () => {
    await expect(s.updateUsuario(7, {})).rejects.toThrow('No se enviaron');
    expect(db.from).not.toHaveBeenCalled();
  });
  test('error de actualización no consulta detalle', async () => {
    db.queue('usuario', fail('escritura'));
    await expect(s.updateUsuario(7, { nombre: 'Ana' })).rejects.toThrow(
      'escritura',
    );
    expect(db.calls).toHaveLength(1);
  });
  test('estadísticas agregan decimales', async () => {
    db.queue(
      'usuario',
      { count: 3 },
      { count: 2 },
      { count: 1 },
      ok([{ saldo: '20.50' }, { saldo: '10.25' }, {}]),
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
  test('estadísticas vacías son cero', async () => {
    db.queue('usuario', {}, {}, {}, ok(null), {});
    expect(Object.values(await s.getStats())).toEqual([0, 0, 0, 0, 0]);
  });
  test('apuestas adjunta selecciones y pagina', async () => {
    db.queue('apuesta', { data: [{ id: 3 }, { id: 4 }], count: 102 });
    db.queue('item_apuesta', ok([{ id: 8 }]), ok(null));
    expect(
      await s.getTodasApuestas({ page: 2, limit: 500, estado: 'pendiente' }),
    ).toEqual({
      data: [
        { id: 3, items: [{ id: 8 }] },
        { id: 4, items: [] },
      ],
      total: 102,
      page: 2,
      limit: 100,
      totalPages: 2,
    });
    expect(db.calls[0].ops).toContainEqual(['eq', 'estado', 'pendiente']);
  });
  test('apuestas vacías no consultan selecciones', async () => {
    db.queue('apuesta', ok(null));
    expect(await s.getTodasApuestas({ estado: 'todos' })).toEqual({
      data: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    });
    expect(db.calls).toHaveLength(1);
  });
  test.each(['getTodasApuestas', 'getEstadisticasApuestas'])(
    '%s propaga error',
    async (method) => {
      db.queue('apuesta', fail('consulta apuestas'));
      await expect((s as any)[method]({})).rejects.toThrow('consulta apuestas');
    },
  );
  test('ingresos descuentan ganancias y cashout', async () => {
    db.queue(
      'apuesta',
      ok([
        { estado: 'ganada', monto: '10', ganancia_potencial: '30' },
        { estado: 'cashout', monto: 20, monto_cashout: 17 },
        { estado: 'pendiente', monto: 50 },
      ]),
    );
    expect(await s.getEstadisticasApuestas()).toEqual({
      eventosActivos: 1,
      totalVolumen: 80,
      totalIngresos: 33,
    });
  });
  test('sin apuestas métricas cero', async () => {
    db.queue('apuesta', ok(null));
    expect(await s.getEstadisticasApuestas()).toEqual({
      eventosActivos: 0,
      totalVolumen: 0,
      totalIngresos: 0,
    });
  });
});
describe.each([
  ['general', AdminService],
  ['dashboard', AdminDashboardService],
] as const)(
  'Administración %s / dashboard con movimientos',
  (_name, Service) => {
    let db: any;
    beforeEach(() => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-12-10T12:00:00Z'));
      db = database();
      (createClient as jest.Mock).mockReturnValue(db);
    });
    test.each([
      ['7d', 7],
      ['30d', 30],
      ['mes', 11],
      ['all', 30],
    ])(
      'rango %s agrega movimientos sin mezclar fechas',
      async (range, days) => {
        const fecha = '2026-12-10T10:00:00Z';
        db.queue('usuario', { count: 10 }, { count: 2 }, ok([{ id: 7 }]));
        db.queue(
          'transaccion',
          ok([{ monto: '100' }]),
          ok([{ monto: 20 }]),
          { count: 3 },
          { count: 4 },
          ok([
            { monto: 100, fecha_procesado: fecha },
            { monto: 999, fecha_procesado: null },
          ]),
          ok([{ monto: 20, fecha_procesado: fecha }]),
          ok([{ id: 1, fecha_creacion: '2026-12-09T10:00:00Z' }]),
          ok([{ id: 2, fecha_creacion: fecha }]),
        );
        db.queue(
          'apuesta',
          ok([
            { estado: 'ganada', monto: 10, ganancia_potencial: 30 },
            { estado: 'cashout', monto: 20, monto_cashout: 15 },
            { estado: 'pendiente', monto: 50 },
            { estado: 'perdida', monto: 10 },
          ]),
        );
        db.queue('verificacion_identidad', { count: 2 });
        db.queue(
          'game_logs',
          ok([
            { bet: 10, profit: -10 },
            { bet: 20, profit: 30 },
          ]),
        );
        const r = await new Service(config).getDashboardStats(range as string);
        expect(r.chartData).toHaveLength(days as number);
        expect(r.chartData.at(-1)).toMatchObject({
          fecha: '2026-12-10',
          Recargas: 100,
          Retiros: 20,
          Balance: 80,
        });
        expect(r.kpis).toMatchObject({
          usuariosTotales: 10,
          totalRecargas: 100,
          totalRetiros: 20,
          totalApostado: 90,
          ggr: 45,
          apuestasActivas: 1,
          casinoVolumen: 30,
          casinoGGR: -20,
        });
        expect(r.recientes.map((x) => x.id)).toEqual([2, 1]);
        expect(r.distribucionApuestas.map((x) => x.value)).toEqual([
          1, 1, 1, 1,
        ]);
        expect(r.ultimosUsuarios).toEqual([{ id: 7 }]);
      },
    );
  },
);
