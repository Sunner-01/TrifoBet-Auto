import { createClient } from '@supabase/supabase-js';
import { config, database, ok, fail, writes } from '../helpers';
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

import { DepositosService } from '../../../src/transacciones/depositos.service';
import { RetirosService } from '../../../src/transacciones/retiros.service';
describe('Billetera / servicios de transacciones', () => {
  let db: any, d: DepositosService, r: RetirosService;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    d = new DepositosService(config);
    r = new RetirosService(config);
  });
  const dto: any = { monto: 50, metodoPagoId: 1, entidadFinancieraId: 2 };
  test.each([9.99, 5000.01])(
    '[UNI-156] depósito fuera del límite por defecto %s',
    async (monto) => {
      db.queue('config_transacciones', ok([]));
      await expect(d.crearDeposito(7, { ...dto, monto })).rejects.toThrow(
        'monto',
      );
      expect(writes(db, 'transaccion', 'insert')).toEqual([]);
    },
  );
  it('[UNI-157] límites configurados prevalecen sobre valores por defecto', async () => {
    db.queue(
      'config_transacciones',
      ok([{ clave: 'deposito_minimo', valor: '100' }]),
    );
    await expect(d.crearDeposito(7, dto)).rejects.toThrow('100 BOB');
  });
  it('[UNI-158] medio de pago inválido no crea depósito', async () => {
    db.queue('config_transacciones', ok([]));
    db.queue('metodo_pago', ok(null));
    await expect(d.crearDeposito(7, dto)).rejects.toThrow(
      'Método de pago no válido',
    );
    expect(writes(db, 'transaccion', 'insert')).toEqual([]);
  });
  it('[UNI-159] depósito suma monto a saldo decimal textual', async () => {
    db.queue('config_transacciones', ok([]));
    db.queue('metodo_pago', ok({ id: 1 }));
    db.queue('transaccion', ok({ id: 4, monto: '50' }));
    db.queue('usuario', ok({ saldo: '25.50' }), ok());
    expect((await d.crearDeposito(7, dto)).transaccion.monto).toBe(50);
    expect(writes(db, 'usuario')).toEqual([{ saldo: 75.5 }]);
  });
  it('[UNI-160] fallo de inserción depósito no modifica saldo', async () => {
    db.queue('config_transacciones', ok([]));
    db.queue('metodo_pago', ok({ id: 1 }));
    db.queue('transaccion', fail());
    await expect(d.crearDeposito(7, dto)).rejects.toThrow('Error al procesar');
    expect(writes(db, 'usuario')).toEqual([]);
  });
  it('[UNI-161] retiro exige usuario verificado', async () => {
    db.queue('usuario', ok({ verificado: false, saldo: 100 }));
    await expect(r.crearRetiro(7, dto)).rejects.toThrow('Debes verificar');
    expect(writes(db, 'transaccion', 'insert')).toEqual([]);
  });
  test.each([19.99, 2000.01])(
    '[UNI-162] retiro fuera de límites %s',
    async (monto) => {
      db.queue('usuario', ok({ verificado: true, saldo: 10000 }));
      db.queue('config_transacciones', ok([]));
      await expect(r.crearRetiro(7, { ...dto, monto })).rejects.toThrow(
        'monto',
      );
    },
  );
  it('[UNI-163] retiro descuenta monto exacto', async () => {
    db.queue('usuario', ok({ verificado: true, saldo: 100 }), ok());
    db.queue('config_transacciones', ok([]));
    db.queue('metodo_pago', ok({ id: 1 }));
    db.queue('transaccion', ok({ id: 4, monto: 50 }));
    await r.crearRetiro(7, dto);
    expect(writes(db, 'usuario')).toEqual([{ saldo: 50 }]);
  });
});
