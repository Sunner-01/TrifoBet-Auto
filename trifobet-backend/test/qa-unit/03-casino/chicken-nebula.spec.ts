import { createClient } from '@supabase/supabase-js';
import { config, database, ok, fail, writes } from '../helpers';
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

import { ChickenRoadService } from '../../../src/chicken_road/chicken_road.service';
import { NebulaService } from '../../../src/nebula/nebula.service';
describe('Casino / Chicken Road y Nebula', () => {
  let db: any, c: ChickenRoadService, n: NebulaService;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    c = new ChickenRoadService(config);
    n = new NebulaService(config);
  });
  it('[UNI-088] Chicken rechaza saldo insuficiente sin débito', async () => {
    db.queue('usuario', ok({ saldo: 5 }));
    await expect(c.processBet('7', 10)).rejects.toThrow('Fondos insuficientes');
    expect(writes(db, 'usuario')).toEqual([]);
  });
  it('[UNI-089] Chicken descuenta exactamente apuesta y registra transacción', async () => {
    db.queue('usuario', ok({ saldo: 100 }), ok());
    db.queue('transaccion', ok());
    expect(await c.processBet('7', 10)).toMatchObject({
      success: true,
      newBalance: 90,
    });
    expect(writes(db, 'transaccion', 'insert')[0]).toMatchObject({
      monto: 10,
      tipo: 'apuesta',
      usuario_id: '7',
    });
  });
  test.each([
    [true, 120, 30, 20],
    [false, 90, 0, -10],
  ])(
    '[UNI-090] Chicken liquidación won=%s',
    async (won, balance, win, profit) => {
      db.queue('usuario', ok({ saldo: 90 }), ok());
      db.queue('game_logs', ok());
      db.queue('transaccion', ok());
      expect(await c.processResult('7', 10, won as boolean)).toEqual({
        newBalance: balance,
        won,
        winnings: win,
      });
      expect(writes(db, 'game_logs', 'insert')[0].profit).toBe(profit);
      expect(writes(db, 'transaccion', 'insert')).toHaveLength(won ? 1 : 0);
    },
  );
  it('[UNI-091] Nebula saldo insuficiente no crea sesión', async () => {
    db.queue('usuario', ok({ saldo: 5 }));
    await expect(n.placeBet('7', 10)).rejects.toThrow('Saldo insuficiente');
    await expect(n.cancelBet('7')).rejects.toThrow('No se puede cancelar');
  });
  it('[UNI-092] Nebula cancelación devuelve apuesta una sola vez', async () => {
    db.queue('usuario', ok({ saldo: 100 }), ok(), ok({ saldo: 90 }), ok());
    db.queue('transaccion', ok(), ok());
    await n.placeBet('7', 10);
    expect(await n.cancelBet('7')).toEqual({ success: true, newBalance: 100 });
    await expect(n.cancelBet('7')).rejects.toThrow();
    expect(writes(db, 'usuario')).toEqual([{ saldo: 90 }, { saldo: 100 }]);
  });
  it('[UNI-093] Nebula falla débito sin crear sesión', async () => {
    db.queue('usuario', ok({ saldo: 100 }), fail());
    await expect(n.placeBet('7', 10)).rejects.toThrow('Error updating balance');
    expect(writes(db, 'transaccion', 'insert')).toEqual([]);
  });
  it('[UNI-094] Nebula crash temporizado no expone multiplicador previamente', async () => {
    jest.useFakeTimers();
    jest.spyOn(Math, 'random').mockReturnValue(0.5);
    const socket: any = { emit: jest.fn() };
    const result = await n.startGame('7', socket);
    expect(result).not.toHaveProperty('crashPoint');
    expect(socket.emit).not.toHaveBeenCalled();
    await jest.runAllTimersAsync();
    expect(socket.emit).toHaveBeenCalledWith('nebulaGameCrashed', {
      crashPoint: 1.98,
    });
    await expect(n.cashout('7', 1.1)).rejects.toThrow('Juego no activo');
  });
  it('[UNI-095] Nebula cashout paga apuesta por multiplicador una sola vez', async () => {
    jest.useFakeTimers();
    jest.spyOn(Math, 'random').mockReturnValue(0.5);
    db.queue('usuario', ok({ saldo: 100 }), ok(), ok({ saldo: 90 }), ok());
    db.queue('transaccion', ok(), ok());
    await n.placeBet('7', 10);
    await n.startGame('7', { emit: jest.fn() } as any);
    expect(await n.cashout('7', 1.5)).toEqual({
      success: true,
      newBalance: 105,
      winnings: 15,
    });
    await expect(n.cashout('7', 1.5)).rejects.toThrow('Ya has retirado');
    n.handleDisconnect('7');
  });
  it('[UNI-096] Nebula no admite retirar en/pasado crash', async () => {
    jest.useFakeTimers();
    jest.spyOn(Math, 'random').mockReturnValue(0.5);
    await n.startGame('7', { emit: jest.fn() } as any);
    await expect(n.cashout('7', 1.98)).rejects.toThrow('Crash occurred');
    expect(db.from).not.toHaveBeenCalled();
    n.handleDisconnect('7');
  });
  it('[UNI-097] desconexión cancela temporizador sin emitir crash', async () => {
    jest.useFakeTimers();
    const socket: any = { emit: jest.fn() };
    await n.startGame('7', socket);
    n.handleDisconnect('7');
    jest.runAllTimers();
    expect(socket.emit).not.toHaveBeenCalled();
  });
});
