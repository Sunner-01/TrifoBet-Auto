jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
import { createClient } from '@supabase/supabase-js';
import { RecargasService } from '../../../src/recargas/recargas.service';
import { config, database, ok, fail, writes } from '../helpers';
describe('Recargas / ciclo y conciliación automática', () => {
  let db: any, s: RecargasService, parser: any, upload: any;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    parser = {
      parse: jest.fn(() => ({ nombre: 'Ana Perez', monto: 20 })),
      similitud: jest.fn(() => 1),
    };
    upload = {
      uploadImage: jest.fn().mockResolvedValue('https://qa/image.png'),
    };
    s = new RecargasService(config, parser, upload);
  });
  test('crear solicitud guarda propietario, monto y titular', async () => {
    db.queue('usuario', ok({ nombre: 'Ana', apellido1: 'Perez' }));
    db.queue('solicitud_recarga', ok(null), ok({ id: 91 }));
    const r = await s.crearSolicitud(7, { monto: 20, aceptaTitular: true });
    expect(r.solicitud).toEqual({ id: 91 });
    expect(writes(db, 'solicitud_recarga', 'insert')[0]).toMatchObject({
      usuario_id: 7,
      monto: 20,
      nombre_titular: 'Ana Perez',
      estado: 'pendiente',
      codigo_unico: expect.stringMatching(/^TRIF-[A-Z2-9]{8}$/),
    });
  });
  test('cinco colisiones no insertan solicitud', async () => {
    db.queue('usuario', ok({ nombre: 'Ana', apellido1: 'Perez' }));
    db.queue(
      'solicitud_recarga',
      ...Array.from({ length: 5 }, () => ok({ id: 1 })),
    );
    await expect(
      s.crearSolicitud(7, { monto: 20, aceptaTitular: true }),
    ).rejects.toThrow('código');
    expect(writes(db, 'solicitud_recarga', 'insert')).toHaveLength(0);
  });
  test('error al insertar solicitud se informa', async () => {
    db.queue(
      'usuario',
      ok({ nombre: 'Ana', apellido1: 'Perez', apellido2: 'Lopez' }),
    );
    db.queue('solicitud_recarga', ok(null), fail());
    await expect(
      s.crearSolicitud(7, { monto: 20, aceptaTitular: true }),
    ).rejects.toThrow('crear');
  });
  test('subir comprobante actualiza URL y filtra propietario', async () => {
    db.queue('solicitud_recarga', ok({ estado: 'pendiente' }), ok());
    const f: any = { buffer: Buffer.from('qa') };
    expect(await s.subirComprobante(7, 91, f)).toMatchObject({
      urlComprobante: 'https://qa/image.png',
    });
    expect(upload.uploadImage).toHaveBeenCalledWith(
      f.buffer,
      'trifobet/recargas/usuario_7',
    );
    expect(db.calls[0].ops).toContainEqual(['eq', 'usuario_id', 7]);
    expect(writes(db, 'solicitud_recarga')[0]).toMatchObject({
      url_comprobante: 'https://qa/image.png',
    });
  });
  test.each([null, []])('historial vacío retorna lista %#', async (data) => {
    db.queue('solicitud_recarga', ok(data));
    expect(await s.misSolicitudes(7)).toEqual([]);
    expect(db.calls[0].ops).toContainEqual(['eq', 'usuario_id', 7]);
  });
  test('historial propaga error', async () => {
    db.queue('solicitud_recarga', fail());
    await expect(s.misSolicitudes(7)).rejects.toThrow('obtener');
  });
  test.each([undefined, 'revisión QA'])(
    'aprobar manualmente acredita solo el monto y registra operación %#',
    async (notas) => {
      db.queue(
        'solicitud_recarga',
        ok({
          id: 91,
          usuario_id: 7,
          monto: '20.50',
          estado: 'pendiente',
          codigo_unico: 'TRIF-QA',
        }),
        ok(),
        ...(notas ? [ok()] : []),
      );
      db.queue('usuario', ok({ saldo: '100.25' }), ok());
      db.queue('transaccion', ok());
      await s.aprobarManual(91, 8, notas);
      expect(writes(db, 'usuario')).toEqual([{ saldo: 120.75 }]);
      expect(writes(db, 'transaccion', 'insert')[0]).toMatchObject({
        usuario_id: 7,
        monto: '20.50',
        tipo: 'deposito',
        numero_operacion: 'TRIF-QA',
      });
      expect(writes(db, 'solicitud_recarga')[0]).toMatchObject({
        estado: 'aprobado',
        aprobado_por: 8,
        procesado_auto: false,
      });
    },
  );
  test('rechazo conserva saldo y guarda motivo', async () => {
    db.queue('solicitud_recarga', ok({ estado: 'pendiente' }), ok());
    await s.rechazarManual(91, 8, 'ilegible');
    expect(writes(db, 'solicitud_recarga')[0]).toMatchObject({
      estado: 'rechazado',
      notas_admin: 'ilegible',
      aprobado_por: 8,
    });
    expect(writes(db, 'usuario')).toHaveLength(0);
  });
  test.each(['aprobarManual', 'rechazarManual'])(
    'solicitud inexistente no se procesa %s',
    async (method) => {
      db.queue('solicitud_recarga', ok(null));
      await expect((s as any)[method](91, 8, 'QA')).rejects.toThrow(
        'encontrada',
      );
      expect(writes(db, 'usuario')).toHaveLength(0);
    },
  );
  test('listado aplica filtros y limita a 50', async () => {
    db.queue('solicitud_recarga', {
      data: [{ id: 91 }],
      count: 55,
      error: null,
    });
    expect(
      await s.listarSolicitudes({
        page: 2,
        limit: 100,
        estado: 'pendiente',
        busqueda: 'Ana',
      }),
    ).toMatchObject({ total: 55, page: 2, limit: 50, totalPages: 2 });
    expect(db.calls[0].ops).toContainEqual(['range', 50, 99]);
    expect(db.calls[0].ops).toContainEqual(['eq', 'estado', 'pendiente']);
  });
  test('listado sin datos y sin filtros', async () => {
    db.queue('solicitud_recarga', ok(null));
    expect(await s.listarSolicitudes({ estado: 'todos' })).toEqual({
      data: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    });
  });
  test('listado propaga error', async () => {
    db.queue('solicitud_recarga', fail());
    await expect(s.listarSolicitudes({})).rejects.toThrow('listar');
  });
  test('estadísticas agregan importes decimales', async () => {
    db.queue(
      'solicitud_recarga',
      { count: 2 },
      ok([{ monto: '20.50' }, { monto: '10.25' }]),
      { count: 1 },
      ok([]),
    );
    db.queue('yape_notificacion', ok({ id: 9 }));
    expect(await s.estadisticasAdmin()).toEqual({
      pendientes: 2,
      aprobadas: 2,
      rechazadas: 1,
      montoAprobadoHoy: 30.75,
      ultimaNotificacionYape: { id: 9 },
    });
  });
  test('notificaciones respeta límite', async () => {
    db.queue('yape_notificacion', ok([{ id: 9 }]));
    expect(await s.obtenerUltimasNotificaciones(5)).toEqual([{ id: 9 }]);
    expect(db.calls[0].ops).toContainEqual(['limit', 5]);
  });
  test.each([[[]], [[{ id: 91, nombre_titular: 'Otro' }]]])(
    'notificación sin coincidencia no acredita %#',
    async (solicitudes) => {
      parser.similitud.mockReturnValue(0.2);
      db.queue('yape_notificacion', ok({ id: 9 }), ok());
      db.queue('solicitud_recarga', ok(solicitudes));
      expect(
        await s.recibirNotificacionYape(
          { textoRaw: 'mensaje' } as any,
          'qa-placeholder',
        ),
      ).toMatchObject({ recibido: true, monto: 20 });
      expect(writes(db, 'usuario')).toHaveLength(0);
    },
  );
  test('notificación ilegible se conserva sin matching', async () => {
    parser.parse.mockReturnValue({ nombre: null, monto: null });
    db.queue('yape_notificacion', ok({ id: 9 }));
    await s.recibirNotificacionYape(
      { textoRaw: 'ilegible' } as any,
      'qa-placeholder',
    );
    expect(db.calls).toHaveLength(1);
  });
  test('matching elige mayor similitud y acredita una vez', async () => {
    parser.similitud
      .mockReturnValueOnce(0.86)
      .mockReturnValueOnce(0.99)
      .mockReturnValueOnce(0.9);
    db.queue('yape_notificacion', ok({ id: 9 }), ok());
    db.queue(
      'solicitud_recarga',
      ok([
        { id: 90, nombre_titular: 'Ana' },
        { id: 91, nombre_titular: 'Ana Perez' },
        { id: 92 },
      ]),
      ok({
        id: 91,
        usuario_id: 7,
        monto: 20,
        estado: 'pendiente',
        codigo_unico: 'TRIF-QA',
      }),
      ok(),
    );
    db.queue('usuario', ok({ saldo: '100' }), ok());
    db.queue('transaccion', ok());
    await s.recibirNotificacionYape(
      { textoRaw: 'mensaje', fechaHora: '2026-12-01T12:00:00Z' } as any,
      'qa-placeholder',
    );
    expect(writes(db, 'usuario')).toEqual([{ saldo: 120 }]);
    expect(writes(db, 'yape_notificacion')).toEqual([
      { procesada: true, solicitud_id: 91 },
    ]);
    expect(writes(db, 'solicitud_recarga')[0]).toMatchObject({
      match_score: 99,
      procesado_auto: true,
      aprobado_por: null,
    });
    expect(writes(db, 'transaccion', 'insert')).toHaveLength(1);
  });
});
