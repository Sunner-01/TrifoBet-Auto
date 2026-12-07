jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
import { createClient } from '@supabase/supabase-js';
import { RetirosService } from '../../../src/retiros/retiros.service';
import { database, ok, fail, writes, config } from '../helpers';
describe('Billetera / retiros', () => {
  let db: any, s: any;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new RetirosService(config);
  });
  test.each([0, -1, 9.99, 15000.01, NaN])(
    '[UNI-045] monto inválido %s no consulta base',
    async (monto) => {
      await expect(
        s.requestWithdrawal(7, { monto, cuenta_retiro_id: 1 }),
      ).rejects.toThrow();
      expect(db.from).not.toHaveBeenCalled();
    },
  );
  it('[UNI-046] retiro pendiente bloquea nueva solicitud', async () => {
    db.queue('transaccion', ok([{ id: 8 }]));
    await expect(
      s.requestWithdrawal(7, { monto: 20, cuenta_retiro_id: 1 }),
    ).rejects.toThrow('pendiente');
    expect(writes(db, 'usuario')).toHaveLength(0);
  });
  test.each([
    null,
    { id: 1, estado: 'pendiente' },
    { id: 1, estado: 'rechazada' },
  ])('[UNI-047] cuenta no aprobada %#', async (cuenta) => {
    db.queue('transaccion', ok([]));
    db.queue('cuenta_retiro', ok(cuenta));
    await expect(
      s.requestWithdrawal(7, { monto: 20, cuenta_retiro_id: 1 }),
    ).rejects.toThrow();
    expect(writes(db, 'usuario')).toHaveLength(0);
  });
  test.each([
    [false, 100, 'verificar'],
    [true, 10, 'Saldo insuficiente'],
  ])('[UNI-048] verificación/saldo %s %s', async (verificado, saldo, msg) => {
    db.queue('transaccion', ok([]));
    db.queue('cuenta_retiro', ok({ id: 1, estado: 'aprobada' }));
    db.queue('usuario', ok({ saldo, verificado }));
    await expect(
      s.requestWithdrawal(7, { monto: 20, cuenta_retiro_id: 1 }),
    ).rejects.toThrow(msg as string);
    expect(writes(db, 'usuario')).toHaveLength(0);
  });
  test.each([10, 15000])(
    '[UNI-049] límite válido %s reserva exactamente el importe',
    async (monto) => {
      db.queue('transaccion', ok([]), ok({ id: 9 }));
      db.queue('cuenta_retiro', ok({ id: 1, estado: 'aprobada' }));
      db.queue('usuario', ok({ saldo: monto, verificado: true }), ok());
      expect(
        await s.requestWithdrawal(7, { monto, cuenta_retiro_id: 1 }),
      ).toEqual({ id: 9 });
      expect(writes(db, 'usuario')).toEqual([{ saldo: 0 }]);
      expect(writes(db, 'transaccion', 'insert')[0]).toMatchObject({
        monto,
        usuario_id: 7,
        estado: 'pendiente',
      });
    },
  );
  it('[UNI-050] cancelación no admite transacción ajena/inexistente', async () => {
    db.queue('transaccion', ok(null));
    await expect(s.cancelWithdrawal(9, 7)).rejects.toThrow();
    expect(writes(db, 'usuario')).toHaveLength(0);
  });
  it('[UNI-051] cancelación no repite restitución de retiro completado', async () => {
    db.queue('transaccion', ok({ id: 9, estado: 'completado' }));
    await expect(s.cancelWithdrawal(9, 7)).rejects.toThrow();
    expect(writes(db, 'usuario')).toHaveLength(0);
  });
});
