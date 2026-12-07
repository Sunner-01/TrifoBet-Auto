jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
jest.mock('cloudinary', () => ({
  v2: { uploader: { upload_stream: jest.fn() } },
}));
import { createClient } from '@supabase/supabase-js';
import { v2 as cloudinary } from 'cloudinary';
import { config, database, ok, fail } from '../helpers';
import { PersonalController } from '../../../src/admin/personal.controller';
import { TransaccionesController } from '../../../src/transacciones/transacciones.controller';
import { SoporteController } from '../../../src/soporte/soporte.controller';
import { CuponController } from '../../../src/apuestas-deportivas/cupon.controller';
import { DeportesController } from '../../../src/deportes/deportes.controller';
import { JuegosCasinoController } from '../../../src/juegos-casino/juegos-casino.controller';
import { CasinoFavoritosController } from '../../../src/juegos-casino/casino-favoritos.controller';
import { GeolocalizacionController } from '../../../src/geolocalizacion/geolocalizacion.controller';
import { PaisController } from '../../../src/pais/pais.controller';
import { AppController } from '../../../src/app.controller';
import { AppService } from '../../../src/app.service';
const mockService = (): any =>
  new Proxy(
    {},
    {
      get: (target: any, key) =>
        target[key] ??
        (target[key] = jest.fn().mockResolvedValue({ ok: true })),
    },
  );
describe('Controladores / personal', () => {
  let s: any, c: PersonalController;
  beforeEach(() => {
    s = mockService();
    c = new PersonalController(s);
  });
  test('listado usa valores predeterminados', async () => {
    expect(await c.getPersonal()).toEqual({ ok: true });
    expect(s.getPersonal).toHaveBeenCalledWith({
      page: 1,
      limit: 20,
      search: undefined,
    });
  });
  test('listado convierte paginación', async () => {
    await c.getPersonal('2', '30', 'Ana');
    expect(s.getPersonal).toHaveBeenCalledWith({
      page: 2,
      limit: 30,
      search: 'Ana',
    });
  });
  test.each([
    ['toggleHabilitado', 'toggleHabilitado'],
    ['resetPassword', 'resetPassword'],
    ['getStats', 'getPersonalStats'],
  ])('%s convierte identificador', async (method, service) => {
    expect(await (c as any)[method]('7')).toEqual({ ok: true });
    expect(s[service]).toHaveBeenCalledWith(7);
  });
  test('crear y editar preservan datos', async () => {
    const dto = { nombre: 'Ana' };
    await c.createPersonal(dto);
    await c.updatePersonal('7', dto);
    expect(s.createPersonal).toHaveBeenCalledWith(dto);
    expect(s.updatePersonal).toHaveBeenCalledWith(7, dto);
  });
});
describe('Controladores / transacciones', () => {
  let s: any, d: any, r: any, c: TransaccionesController;
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    s = mockService();
    d = mockService();
    r = mockService();
    c = new TransaccionesController(s, d, r);
  });
  test('depósito y retiro conservan propietario', async () => {
    const dto = { monto: 20 };
    expect(await c.crearDeposito({ userId: 7 }, dto as any)).toEqual({
      ok: true,
    });
    expect(await c.crearRetiro({ userId: 7 }, dto as any)).toEqual({
      ok: true,
    });
    expect(d.crearDeposito).toHaveBeenCalledWith(7, dto);
    expect(r.crearRetiro).toHaveBeenCalledWith(7, dto);
  });
  test('historial cliente predeterminado', async () => {
    await c.obtenerHistorial({ userId: 7 });
    expect(s.obtenerHistorial).toHaveBeenCalledWith(
      7,
      undefined,
      undefined,
      20,
      0,
    );
  });
  test('historial cliente filtrado', async () => {
    await c.obtenerHistorial({ userId: 7 }, 'retiro', 'pendiente', '10', '20');
    expect(s.obtenerHistorial).toHaveBeenCalledWith(
      7,
      'retiro',
      'pendiente',
      10,
      20,
    );
  });
  test('historial administrador predeterminado', async () => {
    await c.obtenerHistorialAdmin();
    expect(s.obtenerHistorialAdmin).toHaveBeenCalledWith(
      undefined,
      undefined,
      undefined,
      50,
      0,
    );
  });
  test('historial administrador filtrado', async () => {
    await c.obtenerHistorialAdmin('deposito', 'aprobado', 'Ana', '10', '20');
    expect(s.obtenerHistorialAdmin).toHaveBeenCalledWith(
      'deposito',
      'aprobado',
      'Ana',
      10,
      20,
    );
  });
  test('catálogos delegan método y país', async () => {
    expect(await c.obtenerMetodosPago()).toEqual({ ok: true });
    expect(await c.obtenerEntidadesFinancieras('BO')).toEqual({ ok: true });
    expect(s.obtenerEntidadesFinancieras).toHaveBeenCalledWith('BO');
  });
});
describe('Controladores / soporte', () => {
  let s: any, c: SoporteController;
  beforeEach(() => {
    s = mockService();
    c = new SoporteController(s);
  });
  test('crear ticket vincula usuario', async () => {
    expect(
      await c.createTicket(
        { user: { userId: 7 } },
        { asunto: 'Pago', categoria: 'retiro' },
      ),
    ).toEqual({ ok: true });
    expect(s.createTicket).toHaveBeenCalledWith(7, 'Pago', 'retiro');
  });
  test('consultas y cierre usan ticket seleccionado', async () => {
    await c.getUserTickets({ user: { userId: 7 } });
    await c.getTicketMessages('42');
    await c.getAllTickets();
    await c.updateTicketStatus('42', { estado: 'cerrado' });
    expect(s.getUserTickets).toHaveBeenCalledWith(7);
    expect(s.getTicketMessages).toHaveBeenCalledWith(42);
    expect(s.getAllTickets).toHaveBeenCalledWith();
    expect(s.updateTicketStatus).toHaveBeenCalledWith(42, 'cerrado');
  });
  test('subida exige archivo', async () => {
    await expect(c.uploadImage(undefined as any)).rejects.toThrow('No file');
  });
  test.each(['ok', 'error', 'sin resultado'])('subida %s', async (mode) => {
    const end = jest.fn();
    (cloudinary.uploader.upload_stream as jest.Mock).mockImplementation(
      (options, cb) => {
        expect(options).toEqual({ folder: 'soporte_chat' });
        end.mockImplementation(() =>
          cb(
            mode === 'error' ? Error('proveedor') : null,
            mode === 'ok' ? { secure_url: 'https://qa.test/imagen' } : null,
          ),
        );
        return { end };
      },
    );
    const buffer = Buffer.from('qa');
    const result = c.uploadImage({ buffer } as any);
    if (mode === 'ok')
      await expect(result).resolves.toEqual({ url: 'https://qa.test/imagen' });
    else
      await expect(result).rejects.toThrow(
        mode === 'error' ? 'Error uploading' : 'No result',
      );
    expect(end).toHaveBeenCalledWith(buffer);
  });
});
describe('Controladores / cupón', () => {
  let s: any, c: CuponController;
  beforeEach(() => {
    s = mockService();
    c = new CuponController(s);
  });
  test.each([
    null,
    {},
    { selecciones: 'x' },
    { selecciones: [] },
    { selecciones: Array(21).fill({}) },
  ])('rechaza selecciones inválidas %#', async (body) => {
    await expect(c.compartirCupon(body as any)).rejects.toThrow();
    expect(s.compartirCupon).not.toHaveBeenCalled();
  });
  test.each([1, 20])('acepta %s selecciones', async (n) => {
    const picks = Array.from({ length: n }, (_, id) => ({ id }));
    expect(await c.compartirCupon({ selecciones: picks })).toEqual({
      ok: true,
    });
    expect(s.compartirCupon).toHaveBeenCalledWith(picks);
  });
  test.each(['', 'con espacio', '12345678901', '../x'])(
    'rechaza código %s',
    async (code) => {
      await expect(c.obtenerCupon(code)).rejects.toThrow('inválido');
      expect(s.obtenerCupon).not.toHaveBeenCalled();
    },
  );
  test('código válido se consulta', async () => {
    expect(await c.obtenerCupon('Ab12')).toEqual({ ok: true });
    expect(s.obtenerCupon).toHaveBeenCalledWith('Ab12');
  });
});
describe('Controladores / catálogos', () => {
  test('partidos por fecha', async () => {
    const s = mockService();
    expect(
      await new DeportesController(s).obtenerPartidos('2026-12-03'),
    ).toEqual({ ok: true });
    expect(s.obtenerPartidosFutbol).toHaveBeenCalledWith('2026-12-03');
  });
  test.each(['userId', 'sub', 'id'])(
    'historial casino identidad %s',
    async (key) => {
      const s = mockService();
      expect(
        await new JuegosCasinoController(s).getUserCasinoHistory({
          user: { [key]: 7 },
        }),
      ).toEqual({ ok: true });
      expect(s.getUserHistory).toHaveBeenCalledWith(7);
    },
  );
  test('casino activo y detalle', async () => {
    const s = mockService(),
      c = new JuegosCasinoController(s);
    await c.getActiveGames();
    await c.getGameById(3);
    expect(s.getActiveGames).toHaveBeenCalledWith();
    expect(s.getGameById).toHaveBeenCalledWith(3);
  });
  test('favoritos operan para usuario autenticado', async () => {
    const s = mockService(),
      c = new CasinoFavoritosController(s),
      req = { user: { userId: 7 } };
    await c.list(req);
    await c.add(req, 3);
    await c.remove(req, 3);
    expect(s.list).toHaveBeenCalledWith(7);
    expect(s.add).toHaveBeenCalledWith(7, 3);
    expect(s.remove).toHaveBeenCalledWith(7, 3);
  });
  test.each([true, false])(
    'geolocalización devuelve decisión %s',
    async (value) => {
      const s = {
        verificarDentroDeBolivia: jest.fn().mockResolvedValue(value),
      };
      expect(
        await new GeolocalizacionController(s as any).verificarUbicacion({
          lat: -16,
          lng: -68,
        }),
      ).toEqual({ dentroDeBolivia: value });
      expect(s.verificarDentroDeBolivia).toHaveBeenCalledWith(-16, -68);
    },
  );
  test('países habilitados y ordenados', async () => {
    const db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    db.queue('pais', ok([{ codigo: 'BO' }]));
    expect(await new PaisController(config).getPaises()).toEqual([
      { codigo: 'BO' },
    ]);
    expect(db.calls[0].ops).toEqual(
      expect.arrayContaining([
        ['eq', 'habilitado', true],
        ['order', 'nombre_es'],
      ]),
    );
  });
  test('error de catálogo país se informa', async () => {
    const db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    db.queue('pais', fail('catálogo'));
    expect(await new PaisController(config).getPaises()).toEqual({
      error: 'catálogo',
    });
  });
  test('saludo del servicio y delegación controlador', () => {
    expect(new AppService().getHello()).toBe('Hello World!');
    const s = { getHello: jest.fn().mockReturnValue('respuesta') };
    expect(new AppController(s).getHello()).toBe('respuesta');
    expect(s.getHello).toHaveBeenCalledTimes(1);
  });
});
