jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
import { createClient } from '@supabase/supabase-js';
import { BlackjackService } from '../../../src/blackjack/blackjack.service';
import { config, database, ok, writes } from '../helpers';
const card = (value: string): any => ({
  value,
  numericValue: value === 'A' ? 11 : Number(value) || 10,
  suit: 'Heart',
  isRed: true,
});
describe('Blackjack / reparto, decisiones y seguro', () => {
  let db: any, s: BlackjackService, st: any;
  beforeEach(async () => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new BlackjackService(config);
    s.initGame('7', 100);
    s.addBet('7', 10);
    await s.dealInitial('7');
    st = s.getState('7');
    st.playerHands = [[card('8'), card('8')]];
    st.playerScores = [16];
    st.dealerHand = [card('10'), card('7')];
    st.dealerScore = 10;
  });
  test.each([true, false])(
    'reiniciar restaura saldo y nombre disponible=%s',
    async (named) => {
      db.queue(
        'usuario',
        ok({ saldo: 123 }),
        ok(named ? { nombre_usuario: 'Ana' } : null),
      );
      const r = await s.resetGame('7');
      expect(r).toMatchObject({
        balance: 123,
        currentBet: 0,
        playerHands: [[]],
        username: named ? 'Ana' : 'Jugador',
        message: 'Haz tu apuesta',
      });
    },
  );
  test('saldo inexistente es cero', async () => {
    db.queue('usuario', ok(null));
    expect(await s.getBalance('7')).toBe(0);
  });
  test('sin juego activo informa error', () => {
    expect(() => s.getState('otro')).toThrow('No hay juego activo');
  });
  test('reparto jugador actualiza cartas y puntuación', () => {
    st.deck.deal = jest.fn().mockReturnValue(card('5'));
    expect(s.dealSingleCardToPlayer('7', 0)).toMatchObject({
      playerScores: [21],
    });
    expect(st.playerHands[0]).toHaveLength(3);
  });
  test('carta visible dealer determina puntuación y oculta no la revela', () => {
    st.dealerHand = [];
    st.deck.deal = jest
      .fn()
      .mockReturnValueOnce(card('A'))
      .mockReturnValueOnce(card('7'));
    s.dealSingleCardToDealer('7', false);
    expect(st.dealerScore).toBe(11);
    s.dealSingleCardToDealer('7', true);
    expect(st.dealerHand).toHaveLength(2);
    expect(st.dealerScore).toBe(11);
  });
  test.each([
    [21, 'A', true, 'blackjack'],
    [21, '10', false, 'blackjack'],
    [16, 'A', true, 'playing'],
    [16, '10', false, 'playing'],
  ])('inicio puntuación=%s dealer=%s', (score, face, insurance, status) => {
    st.playerScores = [score];
    st.dealerHand = [card(face as string), card('7')];
    const r = s.checkInitial('7');
    expect(r.handStatus).toEqual([status]);
    expect(r.showInsurance).toBe(insurance);
    if (score === 16 && !insurance) {
      expect(r.canDouble).toBe(true);
      expect(r.canSplit).toBe(true);
    }
  });
  test('seguro sin saldo rechaza antes de descuento', () => {
    st.balance = 0;
    st.showInsurance = true;
    expect(() => s.takeInsurance('7', true)).toThrow(
      'Fondos insuficientes para seguro',
    );
    expect(st.balance).toBe(0);
    expect(st.insuranceBet).toBe(0);
  });
  test('seguro ganador paga triple de prima con blackjack dealer', () => {
    st.dealerHand = [card('A'), card('K')];
    const r = s.takeInsurance('7', true);
    expect(r.balance).toBe(100);
    expect(r.insuranceBet).toBe(5);
    expect(r.dealerScore).toBe(21);
    expect(r.message).toBe('¡Seguro paga!');
  });
  test('seguro perdido descuenta prima y vuelve al turno jugador', () => {
    st.dealerHand = [card('A'), card('7')];
    const r = s.takeInsurance('7', true);
    expect(r.balance).toBe(85);
    expect(r.insuranceBet).toBe(0);
    expect(r.showInsurance).toBe(false);
    expect(r.message).toBe('Tu turno. Mano 1');
  });
  test('rechazar seguro preserva saldo y blackjack natural', () => {
    st.handStatus = ['blackjack'];
    const r = s.takeInsurance('7', false);
    expect(r.balance).toBe(90);
    expect(r.message).toBe('¡BLACKJACK!');
  });
  test('pedir carta hasta 21 desactiva doblar y dividir', () => {
    st.deck.deal = jest.fn().mockReturnValue(card('5'));
    const r = s.hit('7');
    expect(r.playerScores).toEqual([21]);
    expect(r.canDouble).toBe(false);
    expect(r.canSplit).toBe(false);
    expect(r.handStatus).toEqual(['playing']);
  });
  test('pasarse en primera mano avanza a segunda', () => {
    st.playerHands.push([card('7'), card('7')]);
    st.playerScores.push(14);
    st.handStatus.push('playing');
    st.handBets.push(10);
    st.deck.deal = jest.fn().mockReturnValue(card('10'));
    const r = s.hit('7');
    expect(r.handStatus).toEqual(['busted', 'playing']);
    expect(r.activeHandIndex).toBe(1);
    expect(r.message).toBe('Tu turno. Mano 2');
  });
  test.each(['playing', 'blackjack'])(
    'plantarse preserva blackjack=%s y pasa al dealer',
    (status) => {
      st.handStatus = [status];
      const r = s.stand('7');
      expect(r.handStatus).toEqual([
        status === 'playing' ? 'stood' : 'blackjack',
      ]);
      expect(r.message).toBe('Turno del dealer');
    },
  );
  test('plantarse en primera mano avanza a segunda', () => {
    st.playerHands.push([card('7'), card('7')]);
    st.handStatus.push('playing');
    st.handBets.push(10);
    const r = s.stand('7');
    expect(r.activeHandIndex).toBe(1);
    expect(r.message).toBe('Tu turno. Mano 2');
  });
  test.each(['4', '10'])(
    'doblar con carta %s duplica apuesta y cierra mano',
    async (value) => {
      st.deck.deal = jest.fn().mockReturnValue(card(value));
      if (value === '10') {
        db.queue('usuario', ok({ saldo: 100 }), ok());
        db.queue('game_logs', ok());
        db.queue('transaccion', ok());
      }
      const r = s.double('7');
      expect(r.handBets).toEqual([20]);
      expect(r.balance).toBe(80);
      expect(r.handStatus).toEqual([value === '10' ? 'busted' : 'stood']);
      if (value === '10') {
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(writes(db, 'usuario')).toEqual([{ saldo: 80 }]);
      }
    },
  );
  test('doblar primera mano avanza a segunda', () => {
    st.playerHands.push([card('7'), card('7')]);
    st.handStatus.push('playing');
    st.handBets.push(10);
    st.deck.deal = jest.fn().mockReturnValue(card('2'));
    const r = s.double('7');
    expect(r.activeHandIndex).toBe(1);
    expect(r.handBets).toEqual([20, 10]);
    expect(r.balance).toBe(80);
  });
  test('división sin carta rechaza', () => {
    st.playerHands = [[]];
    expect(() => s.split('7')).toThrow('No se puede dividir');
    expect(st.balance).toBe(90);
  });
  test('dos blackjack naturales empatan y restituyen apuesta', async () => {
    st.handStatus = ['blackjack'];
    st.playerScores = [21];
    st.dealerHand = [card('A'), card('K')];
    st.dealerScore = 21;
    db.queue('usuario', ok({ saldo: 100 }), ok());
    db.queue('game_logs', ok());
    db.queue('transaccion', ok(), ok());
    await s.resolveGame('7');
    expect(st.balance).toBe(100);
    expect(st.handResults).toEqual(['PUSH']);
    expect(writes(db, 'game_logs', 'insert')[0]).toMatchObject({
      profit: 0,
      bet: 10,
      result: 'push',
    });
    expect(
      writes(db, 'transaccion', 'insert').map((x) => [x.tipo, x.monto]),
    ).toEqual([
      ['apuesta', 10],
      ['ganancia', 10],
    ]);
  });
  test('baraja agotada se repone con cartas válidas', () => {
    st.deck.cards = [];
    const result = s.dealSingleCardToPlayer('7', 0);
    const drawn = result.playerHands[0][2];
    expect(['Spade', 'Heart', 'Club', 'Diamond']).toContain(drawn.suit);
    expect(drawn.numericValue).toBeGreaterThanOrEqual(2);
    expect(drawn.numericValue).toBeLessThanOrEqual(11);
    expect(st.deck.cards).toHaveLength(311);
  });
});
