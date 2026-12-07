import { AdminController } from '../../../src/admin/admin.controller';
import { RecargasController } from '../../../src/recargas/recargas.controller';
import { RetirosController } from '../../../src/retiros/retiros.controller';
import { ReportesController } from '../../../src/reportes/reportes.controller';
import { AuthController } from '../../../src/auth/auth.controller';
import { PerfilController } from '../../../src/perfil/perfil.controller';
import { VerificacionController } from '../../../src/verificacion/verificacion.controller';
import { ApuestasDeportivasController } from '../../../src/apuestas-deportivas/apuestas-deportivas.controller';

// Pruebas de adaptación de parámetros. Los guards y pipes requieren sus propias
// pruebas: llamar directamente un controlador no ejecuta el pipeline HTTP.
const result = { id: 91, estado: 'pendiente' };
function mock() {
  return new Proxy(
    {},
    { get: (o: any, k: string) => o[k] ?? (o[k] = jest.fn(() => result)) },
  ) as any;
}
const file: any = {
  mimetype: 'image/png',
  size: 1024,
  buffer: Buffer.from('qa'),
};
describe('Controladores / contratos de entrada y salida', () => {
  let service: any;
  beforeEach(() => {
    service = mock();
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  const adminCases: any[] = [
    ['getStats', [], 'getStats', []],
    ['getDashboardStats', [], 'getDashboardStats', ['7d']],
    ['getDashboardStats', ['30d'], 'getDashboardStats', ['30d']],
    ['getUsuarios', [], 'getUsuarios', [{ page: 1, limit: 20 }]],
    [
      'getUsuarios',
      ['2', '10', 'Ana', 'false', '3'],
      'getUsuarios',
      [{ page: 2, limit: 10, search: 'Ana', habilitado: 'false', rol_id: '3' }],
    ],
    ['getUsuario', [91], 'getUsuario', [91]],
    ['toggleHabilitado', [91], 'toggleHabilitado', [91]],
    [
      'updateUsuario',
      [91, { nombre: 'Ana' }],
      'updateUsuario',
      [91, { nombre: 'Ana' }],
    ],
    ['getVerificaciones', [], 'getVerificaciones', [{ page: 1, limit: 20 }]],
    [
      'getVerificaciones',
      ['2', '5', 'pendiente'],
      'getVerificaciones',
      [{ page: 2, limit: 5, estado: 'pendiente' }],
    ],
    [
      'procesarVerificacion',
      [91, { user: { sub: 7 } }, { accion: 'aprobar' }],
      'procesarVerificacion',
      [91, 7, { accion: 'aprobar' }],
    ],
    [
      'procesarVerificacion',
      [91, { user: { id: 8 } }, { accion: 'rechazar', motivo: 'ilegible' }],
      'procesarVerificacion',
      [91, 8, { accion: 'rechazar', motivo: 'ilegible' }],
    ],
    ['getTodasApuestas', [], 'getTodasApuestas', [{ page: 1, limit: 20 }]],
    [
      'getTodasApuestas',
      ['3', '5', 'qa', 'ganada'],
      'getTodasApuestas',
      [{ page: 3, limit: 5, search: 'qa', estado: 'ganada' }],
    ],
    ['getEstadisticasApuestas', [], 'getEstadisticasApuestas', []],
    ['getAllGamesAdmin', [], 'getAllGamesAdmin', []],
    ['getAllGamesAdminStats', [], 'getAllGamesAdminStats', []],
    ['createGame', [{ nombre: 'QA' }], 'createGame', [{ nombre: 'QA' }]],
    [
      'updateGame',
      [9, { habilitado: false }],
      'updateGame',
      [9, { habilitado: false }],
    ],
    ['deleteGame', [9], 'deleteGame', [9]],
  ];
  test.each(adminCases)(
    'admin %s adapta los parámetros %#',
    async (method, args, target, expected) => {
      const c: any = new AdminController(
        service,
        service,
        service,
        service,
        service,
      );
      expect(await c[method](...args)).toBe(result);
      expect(service[target]).toHaveBeenCalledWith(...expected);
      expect(service[target]).toHaveBeenCalledTimes(1);
    },
  );
  test.each([
    'getCashflow',
    'getGGR',
    'getDepositosPorMetodo',
    'getRetiros',
    'getTopJugadores',
    'getNuevosRegistros',
    'getApuestasDeportivas',
    'getRentabilidadCasino',
    'getEficienciaSoporte',
  ])('reportes %s conserva rango', async (method) => {
    const c: any = new ReportesController(service);
    expect(await c[method]('2026-01-01', '2026-01-31')).toBe(result);
    expect(service[method]).toHaveBeenCalledWith('2026-01-01', '2026-01-31');
  });
  test('kardex restringe el usuario solicitado', () => {
    expect(new ReportesController(service).getKardexJugador(7)).toBe(result);
    expect(service.getKardexJugador).toHaveBeenCalledWith(7);
  });
  test.each(['userId', 'sub', 'id'])(
    'perfil identifica al usuario con %s',
    (key) => {
      const c = new PerfilController(service),
        u = { [key]: 7 };
      expect(c.getProfile(u)).toBe(result);
      expect(service.getProfile).toHaveBeenCalledWith(7);
      c.updateProfile(u, { nombre: 'Ana' } as any);
      expect(service.updateProfile).toHaveBeenCalledWith(7, { nombre: 'Ana' });
      c.updatePhoto(u, file);
      expect(service.updateProfilePhoto).toHaveBeenCalledWith(7, file);
      c.deletePhoto(u);
      expect(service.deleteProfilePhoto).toHaveBeenCalledWith(7);
    },
  );
  test('perfil sin identificación o foto no llama servicios', () => {
    const c = new PerfilController(service);
    expect(() => c.getProfile({})).toThrow('identificado');
    expect(() => c.updatePhoto({ id: 7 }, undefined as any)).toThrow('foto');
    expect(service.updateProfilePhoto).not.toHaveBeenCalled();
  });
  test.each(['userId', 'sub', 'id'])(
    'apuestas conserva propietario %s',
    async (key) => {
      const c = new ApuestasDeportivasController(service, service),
        req = { user: { [key]: 7 } },
        dto: any = { monto: 10 };
      await c.crearApuesta(req, dto);
      expect(service.crearApuesta).toHaveBeenCalledWith(7, dto);
      await c.cerrarApuesta(req, 91);
      expect(service.cerrarApuesta).toHaveBeenCalledWith(91, 7);
      await c.obtenerApuesta(req, 91);
      expect(service.obtenerApuestaPorId).toHaveBeenCalledWith(91, 7);
      await c.obtenerEstadisticas(req);
      expect(service.obtenerEstadisticas).toHaveBeenCalledWith(7);
      await c.obtenerHistorial(req);
      expect(service.obtenerHistorial).toHaveBeenCalledWith(
        7,
        undefined,
        20,
        0,
        undefined,
        undefined,
      );
      await c.obtenerHistorial(
        req,
        'ganada',
        '10',
        '5',
        '2026-01-01',
        '2026-01-31',
      );
      expect(service.obtenerHistorial).toHaveBeenLastCalledWith(
        7,
        'ganada',
        10,
        5,
        '2026-01-01',
        '2026-01-31',
      );
    },
  );
  test.each(['correo', 'nombreUsuario'])('login acepta %s', async (key) => {
    const c = new AuthController(service);
    expect(await c.login({ [key]: 'qa', contrasena: 'secret' } as any)).toBe(
      result,
    );
    expect(service.login).toHaveBeenCalledWith('qa', 'secret');
  });
  test('login sin identidad se rechaza', async () => {
    await expect(
      new AuthController(service).login({ contrasena: 'x' } as any),
    ).rejects.toThrow('proporcionar');
    expect(service.login).not.toHaveBeenCalled();
  });
  test('registro y perfil retornan los resultados', async () => {
    const c = new AuthController(service),
      dto: any = { correo: 'qa@test.local' };
    expect(await c.register(dto)).toBe(result);
    expect(service.register).toHaveBeenCalledWith(dto);
    expect(await c.getProfile({ user: { id: 7 } })).toEqual({ id: 7 });
  });
  test.each(['userId', 'sub', 'id'])(
    'retiros conserva identidad %s',
    async (key) => {
      const c = new RetirosController(service),
        u = { [key]: 7 },
        dto: any = { monto: 10 };
      await c.addAccount(u, dto, file);
      expect(service.addAccount).toHaveBeenCalledWith(7, dto, file);
      await c.getMyAccounts(u);
      expect(service.getMyAccounts).toHaveBeenCalledWith(7);
      await c.requestWithdrawal(u, dto);
      expect(service.requestWithdrawal).toHaveBeenCalledWith(7, dto);
      await c.cancelWithdrawal(u, '91');
      expect(service.cancelWithdrawal).toHaveBeenCalledWith(91, 7);
      await c.processWithdrawal(u, '91', file);
      expect(service.processWithdrawal).toHaveBeenCalledWith(91, 7, file);
      await c.rejectWithdrawal(u, '91');
      expect(service.rejectWithdrawal).toHaveBeenCalledWith(91, 7);
    },
  );
  test('retiros aplica paginación predeterminada y explícita', async () => {
    const c = new RetirosController(service);
    await c.getAllAccounts();
    expect(service.getAllAccounts).toHaveBeenCalledWith(
      undefined,
      undefined,
      20,
      0,
    );
    await c.getAllAccounts('aprobada', 'banco', '5', '10');
    expect(service.getAllAccounts).toHaveBeenLastCalledWith(
      'aprobada',
      'banco',
      5,
      10,
    );
    await c.getPendingWithdrawals();
    expect(service.getPendingWithdrawals).toHaveBeenCalledWith(20, 0);
    await c.getPendingWithdrawals('5', '10');
    expect(service.getPendingWithdrawals).toHaveBeenLastCalledWith(5, 10);
    await c.processAccount('91', 'rechazada');
    expect(service.processAccount).toHaveBeenCalledWith(91, 'rechazada');
  });
  test.each([
    undefined,
    { mimetype: 'text/plain', size: 10 },
    { mimetype: 'image/png', size: 5242881 },
  ])('recarga rechaza comprobante inválido %#', async (f) => {
    await expect(
      new RecargasController(service).subirComprobante(
        { userId: 7 },
        91,
        f as any,
      ),
    ).rejects.toThrow();
    expect(service.subirComprobante).not.toHaveBeenCalled();
  });
  test.each(['image/jpeg', 'image/png', 'image/jpg', 'image/webp'])(
    'recarga acepta imagen %s hasta 5MB',
    async (mimetype) => {
      const f: any = { mimetype, size: 5242880 };
      await new RecargasController(service).subirComprobante(
        { userId: 7 },
        91,
        f,
      );
      expect(service.subirComprobante).toHaveBeenCalledWith(7, 91, f);
    },
  );
  test.each([undefined, '', '   '])(
    'recarga exige motivo de rechazo %#',
    async (notas) => {
      await expect(
        new RecargasController(service).rechazarManual(
          { userId: 7 },
          91,
          notas as any,
        ),
      ).rejects.toThrow('motivo');
      expect(service.rechazarManual).not.toHaveBeenCalled();
    },
  );
  test('recargas usa usuario autenticado y transmite datos', async () => {
    const c = new RecargasController(service),
      u = { userId: 7 },
      dto: any = { monto: 10 };
    await c.crearSolicitud(u, dto);
    expect(service.crearSolicitud).toHaveBeenCalledWith(7, dto);
    await c.misSolicitudes(u);
    expect(service.misSolicitudes).toHaveBeenCalledWith(7);
    await c.aprobarManual(u, 91, 'ok');
    expect(service.aprobarManual).toHaveBeenCalledWith(91, 7, 'ok');
    await c.rechazarManual(u, 91, 'ilegible');
    expect(service.rechazarManual).toHaveBeenCalledWith(91, 7, 'ilegible');
    await c.recibirNotificacionYape(dto, 'key');
    expect(service.recibirNotificacionYape).toHaveBeenCalledWith(dto, 'key');
    expect(await c.estadisticasAdmin()).toBe(result);
  });
  test('recargas transforma filtros', async () => {
    const c = new RecargasController(service);
    await c.listarSolicitudes();
    expect(service.listarSolicitudes).toHaveBeenCalledWith({
      page: 1,
      limit: 20,
    });
    await c.listarSolicitudes('2', '5', 'pendiente', 'qa');
    expect(service.listarSolicitudes).toHaveBeenLastCalledWith({
      page: 2,
      limit: 5,
      estado: 'pendiente',
      busqueda: 'qa',
    });
    await c.ultimasNotificaciones();
    expect(service.obtenerUltimasNotificaciones).toHaveBeenCalledWith(10);
    await c.ultimasNotificaciones('3');
    expect(service.obtenerUltimasNotificaciones).toHaveBeenLastCalledWith(3);
  });
  test.each(['userId', 'sub', 'id'])(
    'verificación identifica %s y entrega ambos documentos',
    async (key) => {
      const c = new VerificacionController(service),
        req = { user: { [key]: 7 } };
      await c.getEstado(req);
      expect(service.getEstado).toHaveBeenCalledWith(7);
      await c.subirDocumentos(req, { anverso: [file], reverso: [file] });
      expect(service.subirDocumentos).toHaveBeenCalledWith(7, file, file);
    },
  );
  test.each([
    undefined,
    {},
    { anverso: [] },
    { anverso: [file] },
    { anverso: [file], reverso: [] },
    { anverso: [{ ...file, mimetype: 'text/plain' }], reverso: [file] },
    { anverso: [file], reverso: [{ ...file, size: 2097153 }] },
  ])(
    'verificación rechaza documentos incompletos o inválidos %#',
    async (files) => {
      await expect(
        new VerificacionController(service).subirDocumentos(
          { user: { id: 7 } },
          files as any,
        ),
      ).rejects.toThrow();
      expect(service.subirDocumentos).not.toHaveBeenCalled();
    },
  );
  test('verificación requiere usuario', async () => {
    const c = new VerificacionController(service);
    await expect(c.getEstado({ user: {} })).rejects.toThrow('identificar');
    await expect(c.subirDocumentos({ user: {} }, {})).rejects.toThrow(
      'identificar',
    );
  });
});
