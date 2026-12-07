jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
import { createClient } from '@supabase/supabase-js';
import { BlackjackService } from '../../../src/blackjack/blackjack.service';
import { TragamonedasService } from '../../../src/tragamonedas/tragamonedas.service';
import { PlinkoService } from '../../../src/plinko/plinko.service';
import { database, ok, config, writes } from '../helpers';
const card = (v: string) => ({
  value: v,
  numericValue: v === 'A' ? 11 : ['J', 'Q', 'K'].includes(v) ? 10 : Number(v),
  suit: 'Spade',
  isRed: false,
});
describe('Casino / reglas aisladas', () => {
  let db: any, b: any;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    b = new BlackjackService(config);
  });
  it('[UNI-007] 10 y K suman 20', () =>
    expect(b.calculateScore(['10', 'K'].map(card))).toBe(20));
  it('[UNI-008] A K 5 ajusta as y suma 16', () =>
    expect(b.calculateScore(['A', 'K', '5'].map(card))).toBe(16));
  it('[UNI-009] apostar descuenta y acumula exactamente', () => {
    b.initGame('7', 200);
    expect(b.addBet('7', 50)).toMatchObject({ balance: 150, currentBet: 50 });
  });
  it('[UNI-010] limpiar apuesta devuelve importe una sola vez', () => {
    b.initGame('7', 200);
    b.addBet('7', 75);
    expect(b.clearBet('7')).toMatchObject({ balance: 200, currentBet: 0 });
    expect(b.clearBet('7')).toMatchObject({ balance: 200, currentBet: 0 });
  });
  it('[UNI-011] tragamonedas matriz válida y premio conocido', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    db.queue('usuario', ok({ saldo: 100 }), ok(), ok());
    db.queue('game_logs', ok());
    db.queue('transaccion', ok(), ok());
    const r = await new TragamonedasService(config).spin('7', 10);
    expect(r.grid).toEqual([
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ]);
    expect(r.totalWin).toBe(50);
    expect(r.newBalance).toBe(140);
  });
  test.each([0, -5])(
    '[UNI-012] Plinko rechaza importe %s sin persistencia',
    async (n) => {
      await expect(new PlinkoService(config).play('7', n)).rejects.toThrow();
      expect(db.from).not.toHaveBeenCalled();
    },
  );
  test.each([
    [['A', 'A', '9'], 21],
    [['A', 'A', 'K'], 12],
    [[], 0],
  ])('[UNI-038] puntuación de mano %j', (hand, score) =>
    expect(b.calculateScore((hand as string[]).map(card))).toBe(score),
  );
  it('[UNI-039] inicialización separa sesiones', () => {
    b.initGame('7', 100);
    b.initGame('8', 200);
    b.addBet('7', 10);
    expect(b.getState('8').balance).toBe(200);
  });
  it('[UNI-040] fondos insuficientes conserva estado', () => {
    b.initGame('7', 20);
    expect(() => b.addBet('7', 30)).toThrow('Fondos insuficientes');
    expect(b.getState('7').balance).toBe(20);
  });
  it('[UNI-041] no reparte cartas sin apuesta', async () => {
    b.initGame('7', 100);
    await expect(b.dealInitial('7')).rejects.toThrow('No hay apuesta');
  });
  test.each([0, -10])(
    '[UNI-042] tragamonedas rechaza importe %s',
    async (n) => {
      await expect(
        new TragamonedasService(config).spin('7', n),
      ).rejects.toThrow();
      expect(db.from).not.toHaveBeenCalled();
    },
  );
  it('[UNI-043] tragamonedas insuficiente no descuenta', async () => {
    db.queue('usuario', ok({ saldo: 5 }));
    await expect(new TragamonedasService(config).spin('7', 10)).rejects.toThrow(
      'Saldo insuficiente',
    );
    expect(writes(db, 'usuario')).toHaveLength(0);
  });
  test.each([
    [0, 0],
    [0.99, 14],
  ])('[UNI-044] Plinko ruta determinista extremo %s', async (rng, slot) => {
    jest.spyOn(Math, 'random').mockReturnValue(rng);
    db.queue('usuario', ok({ saldo: 100 }), ok(), ok());
    db.queue('transaccion', ok(), ok());
    const r = await new PlinkoService(config).play('7', 10);
    expect(r.path).toHaveLength(14);
    expect(r.slotIndex).toBe(slot);
    expect(r.multiplier).toBe(1000);
    expect(r.payout).toBe(10000);
    expect(r.finalBalance).toBe(10090);
  });
});
