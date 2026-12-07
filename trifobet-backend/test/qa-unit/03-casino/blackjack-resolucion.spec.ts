import { createClient } from '@supabase/supabase-js';
import { config, database, ok, fail, writes } from '../helpers';
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

import { BlackjackService } from '../../../src/blackjack/blackjack.service';
import { JuegosCasinoService } from '../../../src/juegos-casino/juegos-casino.service';
describe('Casino / Blackjack y catálogo', () => {
  let db: any, s: any;
  const card = (value: string) => ({
    value,
    numericValue: value === 'A' ? 11 : Number(value) || 10,
    suit: 'hearts',
  });
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new BlackjackService(config);
  });
  test.each([
    ['blackjack', 21, 18, 115, 15],
    ['stood', 20, 18, 110, 10],
    ['stood', 18, 18, 100, 0],
    ['stood', 17, 20, 90, -10],
    ['busted', 22, 22, 90, -10],
    ['stood', 18, 22, 110, 10],
  ])(
    '[UNI-191] liquidación %s jugador=%s dealer=%s',
    async (status, pScore, dScore, balance, profit) => {
      s.initGame('7', 100);
      s.addBet('7', 10);
      await s.dealInitial('7');
      const state = s.getState('7');
      state.playerHands = [[card('10'), card('8')]];
      state.playerScores = [pScore];
      state.handStatus = [status];
      state.dealerScore = dScore;
      state.dealerHand = [card('10'), card('8')];
      const log = jest.spyOn(s, 'updateBalanceAndLog').mockResolvedValue(0);
      await s.resolveGame('7');
      expect(state.balance).toBe(balance);
      expect(state.currentBet).toBe(0);
      expect(log).toHaveBeenCalledWith('7', profit, 10, expect.any(String));
    },
  );
  it('[UNI-192] dividir par conserva cartas y duplica apuesta reservada', async () => {
    s.initGame('7', 100);
    s.addBet('7', 10);
    await s.dealInitial('7');
    const state = s.getState('7');
    state.playerHands = [[card('8'), card('8')]];
    s.split('7');
    expect(state.playerHands.map((h: any) => h.length)).toEqual([1, 1]);
    expect(state.handBets).toEqual([10, 10]);
    expect(state.balance).toBe(80);
  });
  test.each(['double', 'split'])(
    '[UNI-193] %s sin saldo no modifica apuesta',
    async (method) => {
      s.initGame('7', 10);
      s.addBet('7', 10);
      await s.dealInitial('7');
      const state = s.getState('7');
      state.playerHands = [[card('8'), card('8')]];
      expect(() => s[method]('7')).toThrow('Fondos insuficientes');
      expect(state.handBets).toEqual([10]);
      expect(state.balance).toBe(0);
    },
  );
  it('[UNI-194] catálogo cliente filtra juegos habilitados', async () => {
    db.queue('juego_casino', ok([]));
    await new JuegosCasinoService(config).getActiveGames();
    expect(db.calls[0].ops).toContainEqual(['eq', 'habilitado', true]);
  });
  it('[UNI-195] historial casino filtra dueño y limita 50', async () => {
    db.queue('game_logs', ok([]));
    await new JuegosCasinoService(config).getUserHistory(7);
    expect(db.calls[0].ops).toEqual(
      expect.arrayContaining([
        ['eq', 'user_id', 7],
        ['limit', 50],
        ['order', 'created_at', { ascending: false }],
      ]),
    );
  });
});
