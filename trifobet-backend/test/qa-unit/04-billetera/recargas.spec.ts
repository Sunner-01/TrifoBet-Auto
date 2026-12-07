jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
import { createClient } from '@supabase/supabase-js';
import { RecargasService } from '../../../src/recargas/recargas.service';
import { YapeParserService } from '../../../src/recargas/yape-parser.service';
import { database, ok, writes, config } from '../helpers';
describe('Billetera / recargas y notificaciones', () => {
  let db: any, s: any;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new RecargasService(config, new YapeParserService(), {} as any);
  });
  it('[UNI-068] titular no aceptado impide recarga', async () => {
    await expect(
      s.crearSolicitud(7, { monto: 50, aceptaTitular: false }),
    ).rejects.toThrow();
    expect(db.from).not.toHaveBeenCalled();
  });
  it('[UNI-069] usuario inexistente impide recarga', async () => {
    db.queue('usuario', ok(null));
    await expect(
      s.crearSolicitud(7, { monto: 50, aceptaTitular: true }),
    ).rejects.toThrow();
    expect(writes(db, 'solicitud_recarga', 'insert')).toHaveLength(0);
  });
  it('[UNI-070] colisión de código se reintenta hasta cinco veces', async () => {
    db.queue('usuario', ok({ nombre: 'Ana', apellido1: 'Prueba' }));
    db.queue(
      'solicitud_recarga',
      ...Array.from({ length: 5 }, () => ok({ id: 9 })),
    );
    await expect(
      s.crearSolicitud(7, { monto: 50, aceptaTitular: true }),
    ).rejects.toThrow('código único');
    expect(
      db.calls.filter((c: any) => c.table === 'solicitud_recarga'),
    ).toHaveLength(5);
    expect(writes(db, 'solicitud_recarga', 'insert')).toHaveLength(0);
  });
  it('[UNI-071] solicitud pendiente no acredita saldo', async () => {
    db.queue('usuario', ok({ nombre: 'Ana', apellido1: 'Prueba' }));
    db.queue('solicitud_recarga', ok(null), ok({ id: 9 }));
    await s.crearSolicitud(7, { monto: 50, aceptaTitular: true });
    expect(writes(db, 'solicitud_recarga', 'insert')[0]).toMatchObject({
      monto: 50,
      estado: 'pendiente',
      nombre_titular: 'Ana Prueba',
    });
    expect(writes(db, 'usuario')).toHaveLength(0);
  });
  test.each([
    ['Juan Perez te envió Bs 50.00', 'Juan Perez', 50],
    ['Ana Prueba te envió Bs. 3,50', 'Ana Prueba', 3.5],
    ['sin formato', null, null],
  ])('[UNI-072] extraer pago %s', (texto, nombre, monto) =>
    expect(new YapeParserService().parse(texto)).toEqual({ nombre, monto }),
  );
  test.each([
    ['José', ' JOSE ', 1],
    ['', 'Ana', 0],
    ['Ana', 'Ana', 1],
    ['abc', 'xyz', 0],
  ])('[UNI-073] similitud normalizada %s / %s', (a, b, n) =>
    expect(new YapeParserService().similitud(a as string, b as string)).toBe(n),
  );
});
