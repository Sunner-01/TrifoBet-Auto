jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
jest.mock('cloudinary', () => ({
  v2: { uploader: { upload_stream: jest.fn() } },
}));
import { createClient } from '@supabase/supabase-js';
import { v2 as cloudinary } from 'cloudinary';
import { RetirosService } from '../../../src/retiros/retiros.service';
import { config, database, ok, fail, writes } from '../helpers';
describe('Retiros / cuentas, comprobantes y devolución', () => {
  let db: any, s: RetirosService, end: any;
  const file: any = { buffer: Buffer.from('qa') };
  const dto = {
    billetera: 'Banco',
    numero_cuenta: '123456',
    nombre_titular: 'Ana Perez',
  };
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new RetirosService(config);
    end = jest.fn();
    (cloudinary.uploader.upload_stream as jest.Mock).mockImplementation(
      (_options, cb) => {
        end.mockImplementation(() =>
          cb(null, { secure_url: 'https://qa.test/qr' }),
        );
        return { end };
      },
    );
  });
  test.each([true, false])(
    'registrar cuenta con QR=%s queda pendiente',
    async (withQr) => {
      db.queue('usuario', ok({ nombre: 'Ana' }));
      db.queue('cuenta_retiro', ok({ id: 4 }));
      expect(await s.addAccount(7, dto, withQr ? file : undefined)).toEqual({
        id: 4,
      });
      expect(writes(db, 'cuenta_retiro', 'insert')).toEqual([
        {
          usuario_id: 7,
          ...dto,
          qr_url: withQr ? 'https://qa.test/qr' : null,
          estado: 'pendiente',
        },
      ]);
      if (withQr) expect(end).toHaveBeenCalledWith(file.buffer);
      else expect(end).not.toHaveBeenCalled();
    },
  );
  test('QR fallido no crea cuenta', async () => {
    db.queue('usuario', ok({}));
    (cloudinary.uploader.upload_stream as jest.Mock).mockImplementation(
      (_o, cb) => ({ end: () => cb(Error('proveedor')) }),
    );
    await expect(s.addAccount(7, dto, file)).rejects.toThrow('Error al subir');
    expect(writes(db, 'cuenta_retiro', 'insert')).toHaveLength(0);
  });
  test('fallo registrando cuenta se informa', async () => {
    db.queue('usuario', ok({}));
    db.queue('cuenta_retiro', fail('cuenta'));
    await expect(s.addAccount(7, dto)).rejects.toThrow('cuenta');
  });
  test('cuentas personales filtran propietario', async () => {
    db.queue('cuenta_retiro', ok([{ id: 4 }]));
    expect(await s.getMyAccounts(7)).toEqual([{ id: 4 }]);
    expect(db.calls[0].ops).toContainEqual(['eq', 'usuario_id', 7]);
  });
  test('cuentas admin filtran y paginan', async () => {
    db.queue('cuenta_retiro', { data: [{ id: 4 }], count: 25 });
    expect(await s.getAllAccounts('pendiente', 'Banco', 10, 20)).toEqual({
      data: [{ id: 4 }],
      total: 25,
      limit: 10,
      offset: 20,
    });
    expect(db.calls[0].ops).toEqual(
      expect.arrayContaining([
        ['eq', 'estado', 'pendiente'],
        ['eq', 'billetera', 'Banco'],
        ['range', 20, 29],
      ]),
    );
  });
  test('cuentas todas no restringen estado ni billetera', async () => {
    db.queue('cuenta_retiro', ok([]));
    expect(await s.getAllAccounts('todos', 'todas')).toEqual({
      data: [],
      total: 0,
      limit: 20,
      offset: 0,
    });
    expect(db.calls[0].ops.filter((x) => x[0] === 'eq')).toEqual([]);
  });
  test.each(['aprobada', 'rechazada'] as const)(
    'procesar cuenta %s',
    async (estado) => {
      db.queue('cuenta_retiro', ok({ id: 4, estado }));
      expect(await s.processAccount(4, estado)).toEqual({ id: 4, estado });
      expect(writes(db, 'cuenta_retiro')[0]).toMatchObject({
        estado,
        updated_at: expect.any(String),
      });
      expect(db.calls[0].ops).toContainEqual(['eq', 'id', 4]);
    },
  );
  test('pendientes de retiro filtran estado y tipo', async () => {
    db.queue('transaccion', { data: [{ id: 9 }], count: 30 });
    expect(await s.getPendingWithdrawals(10, 20)).toEqual({
      data: [{ id: 9 }],
      total: 30,
      limit: 10,
      offset: 20,
    });
    expect(db.calls[0].ops).toEqual(
      expect.arrayContaining([
        ['eq', 'tipo', 'retiro'],
        ['eq', 'estado', 'pendiente'],
        ['range', 20, 29],
      ]),
    );
  });
  test('pendientes vacíos usan paginación predeterminada', async () => {
    db.queue('transaccion', ok([]));
    expect(await s.getPendingWithdrawals()).toEqual({
      data: [],
      total: 0,
      limit: 20,
      offset: 0,
    });
  });
  test.each([
    'getMyAccounts',
    'getAllAccounts',
    'processAccount',
    'getPendingWithdrawals',
  ])('%s propaga error DB', async (method) => {
    db.queue(
      method === 'getPendingWithdrawals' ? 'transaccion' : 'cuenta_retiro',
      fail('DB'),
    );
    await expect((s as any)[method](4, 'aprobada')).rejects.toThrow('DB');
  });
  test('aprobar retiro requiere comprobante', async () => {
    await expect(s.processWithdrawal(9, 1, undefined as any)).rejects.toThrow(
      'comprobante',
    );
    expect(db.from).not.toHaveBeenCalled();
  });
  test('comprobante fallido no marca completado', async () => {
    (cloudinary.uploader.upload_stream as jest.Mock).mockImplementation(
      (_o, cb) => ({ end: () => cb(Error('proveedor')) }),
    );
    await expect(s.processWithdrawal(9, 1, file)).rejects.toThrow(
      'Error al subir',
    );
    expect(writes(db, 'transaccion')).toHaveLength(0);
  });
  test('comprobante guardado identifica administrador', async () => {
    db.queue('transaccion', ok({ id: 9, estado: 'completado' }));
    expect(await s.processWithdrawal(9, 1, file)).toEqual({
      id: 9,
      estado: 'completado',
    });
    expect(writes(db, 'transaccion')[0]).toMatchObject({
      estado: 'completado',
      comprobante_url: 'https://qa.test/qr',
      procesado_por: 1,
    });
    expect(end).toHaveBeenCalledWith(file.buffer);
  });
  test('error completando retiro se informa', async () => {
    db.queue('transaccion', fail('DB'));
    await expect(s.processWithdrawal(9, 1, file)).rejects.toThrow('DB');
  });
  test.each(['cancelWithdrawal', 'rejectWithdrawal'])(
    '%s devuelve importe una vez',
    async (method) => {
      db.queue(
        'transaccion',
        ok({ monto: 20, estado: 'pendiente', usuario_id: 7 }),
        ok(),
      );
      db.queue('usuario', ok({ saldo: '80.50' }), ok());
      await (s as any)[method](9, 7);
      expect(writes(db, 'usuario')).toEqual([{ saldo: 100.5 }]);
      expect(writes(db, 'transaccion')[0]).toMatchObject({
        estado: method === 'cancelWithdrawal' ? 'cancelado' : 'rechazado',
      });
      if (method === 'cancelWithdrawal')
        expect(db.calls[0].ops).toContainEqual(['eq', 'usuario_id', 7]);
    },
  );
  test.each(['cancelWithdrawal', 'rejectWithdrawal'])(
    '%s no modifica una operación inexistente',
    async (method) => {
      db.queue('transaccion', ok(null));
      await expect((s as any)[method](9, 7)).rejects.toThrow('no encontrada');
      expect(writes(db, 'usuario')).toHaveLength(0);
    },
  );
  test.each(['cancelWithdrawal', 'rejectWithdrawal'])(
    '%s no reembolsa una operación procesada',
    async (method) => {
      db.queue('transaccion', ok({ estado: 'completado', monto: 20 }));
      await expect((s as any)[method](9, 7)).rejects.toThrow('pendientes');
      expect(writes(db, 'transaccion')).toHaveLength(0);
      expect(writes(db, 'usuario')).toHaveLength(0);
    },
  );
});
