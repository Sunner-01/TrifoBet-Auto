import { BlackjackGateway } from '../../../src/blackjack/blackjack.gateway';
import { database, ok } from '../helpers';
describe('Blackjack / gateway y secuencia del dealer', () => {
  let s: any, g: BlackjackGateway, c: any, state: any, jwt: any, db: any;
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    db = database();
    state = {
      balance: 100,
      handStatus: ['playing'],
      showInsurance: false,
      dealerHand: [],
      dealerScore: 0,
      isDealerTurnActive: false,
      deck: {
        deal: jest
          .fn()
          .mockReturnValue({
            value: '7',
            numericValue: 7,
            suit: 'Heart',
            isRed: true,
          }),
      },
    };
    s = {
      supabase: db,
      getBalance: jest.fn().mockResolvedValue(100),
      initGame: jest.fn().mockReturnValue(state),
      resetGame: jest.fn().mockResolvedValue(state),
      getState: jest.fn().mockReturnValue(state),
      calculateScore: jest.fn().mockReturnValueOnce(10).mockReturnValue(17),
      getPartialState: jest.fn().mockReturnValue({ message: 'Juego resuelto' }),
      resolveGame: jest.fn().mockResolvedValue(undefined),
    };
    for (const m of [
      'addBet',
      'clearBet',
      'dealInitial',
      'dealSingleCardToPlayer',
      'dealSingleCardToDealer',
      'checkInitial',
      'hit',
      'stand',
      'double',
      'split',
      'takeInsurance',
    ])
      s[m] = jest.fn().mockReturnValue({ message: 'estado actualizado' });
    jwt = { verify: jest.fn().mockReturnValue({ sub: 7 }) };
    g = new BlackjackGateway(s, jwt);
    c = {
      data: { userId: '7' },
      handshake: { auth: { token: 'qa' }, headers: {} },
      emit: jest.fn(),
      join: jest.fn(),
      disconnect: jest.fn(),
    };
  });
  test.each([true, false])(
    'conexión con nombre disponible=%s',
    async (named) => {
      db.queue('usuario', ok(named ? { nombre_usuario: 'Ana' } : null));
      await g.handleConnection(c);
      expect(s.initGame).toHaveBeenCalledWith('7', 100);
      expect(c.emit).toHaveBeenCalledWith(
        'gameState',
        expect.objectContaining({
          balance: 100,
          username: named ? 'Ana' : 'Jugador',
          playerHands: [[]],
        }),
      );
      expect(c.disconnect).not.toHaveBeenCalled();
    },
  );
  test('token en cabecera', async () => {
    c.handshake.auth = {};
    c.handshake.headers.authorization = 'Bearer qa';
    db.queue('usuario', ok(null));
    await g.handleConnection(c);
    expect(jwt.verify).toHaveBeenCalledWith('qa');
  });
  test('sin token rechaza', async () => {
    c.handshake.auth = {};
    await g.handleConnection(c);
    expect(c.emit).toHaveBeenCalledWith('error', {
      message: 'Token requerido',
    });
    expect(c.disconnect).toHaveBeenCalled();
    expect(s.initGame).not.toHaveBeenCalled();
  });
  test('JWT inválido desconecta', async () => {
    jwt.verify.mockImplementation(() => {
      throw Error('JWT');
    });
    await g.handleConnection(c);
    expect(c.disconnect).toHaveBeenCalled();
    expect(s.getBalance).not.toHaveBeenCalled();
  });
  test('unirse reinicia estado y usa sala privada', async () => {
    await g.handleJoin(c);
    expect(s.resetGame).toHaveBeenCalledWith('7');
    expect(c.join).toHaveBeenCalledWith('7');
    expect(c.emit).toHaveBeenCalledWith('gameState', state);
    g.handleDisconnect(c);
  });
  test('unirse sin identidad rechaza', async () => {
    c.data = {};
    await g.handleJoin(c);
    expect(c.emit).toHaveBeenCalledWith('error', { message: 'No autenticado' });
    expect(s.resetGame).not.toHaveBeenCalled();
  });
  test.each([
    ['handleAddBet', 'addBet'],
    ['handleHit', 'hit'],
    ['handleSplit', 'split'],
    ['handleStand', 'stand'],
    ['handleDouble', 'double'],
    ['handleTakeInsurance', 'takeInsurance'],
  ])('%s conserva argumentos y error', async (handler, method) => {
    const invoke = () =>
      handler === 'handleAddBet'
        ? (g as any)[handler]({ amount: 10 }, c)
        : handler === 'handleTakeInsurance'
          ? (g as any)[handler]({ wantsInsurance: true }, c)
          : (g as any)[handler](c);
    await invoke();
    expect(s[method]).toHaveBeenCalledWith(
      ...(method === 'addBet'
        ? ['7', 10]
        : method === 'takeInsurance'
          ? ['7', true]
          : ['7']),
    );
    expect(c.emit).toHaveBeenCalledWith('gameUpdate', {
      message: 'estado actualizado',
    });
    c.emit.mockClear();
    s[method].mockImplementation(() => {
      throw Error('rechazado');
    });
    await invoke();
    expect(c.emit).toHaveBeenCalledWith('gameUpdate', { message: 'rechazado' });
  });
  test('limpiar apuesta emite nuevo estado', () => {
    g.handleClearBet(c);
    expect(s.clearBet).toHaveBeenCalledWith('7');
    expect(c.emit).toHaveBeenCalledWith('gameUpdate', {
      message: 'estado actualizado',
    });
  });
  test('reiniciar devuelve estado', async () => {
    await g.handleResetGame(c);
    expect(s.resetGame).toHaveBeenCalledWith('7');
    expect(c.emit).toHaveBeenCalledWith('gameState', state);
  });
  test('reparto mantiene orden jugador/dealer y carta oculta', async () => {
    const p = g.handleDealInitial(c);
    await jest.runAllTimersAsync();
    await p;
    expect(s.dealSingleCardToPlayer.mock.calls).toEqual([
      ['7', 0],
      ['7', 0],
    ]);
    expect(s.dealSingleCardToDealer.mock.calls).toEqual([
      ['7', false],
      ['7', true],
    ]);
    expect(s.checkInitial).toHaveBeenCalledWith('7');
    expect(s.resolveGame).not.toHaveBeenCalled();
    expect(c.emit).toHaveBeenCalledTimes(6);
  });
  test('error al repartir informa motivo', async () => {
    s.dealInitial.mockRejectedValue(Error('Sin apuesta'));
    await g.handleDealInitial(c);
    expect(c.emit).toHaveBeenCalledWith('gameUpdate', {
      message: 'Sin apuesta',
    });
  });
  test.each(['handleStand', 'handleDouble'])(
    '%s dealer roba hasta 17 y resuelve una vez',
    async (handler) => {
      state.handStatus = ['stood'];
      const p = (g as any)[handler](c);
      await jest.runAllTimersAsync();
      await p;
      expect(state.deck.deal).toHaveBeenCalledTimes(1);
      expect(s.resolveGame).toHaveBeenCalledTimes(1);
      expect(s.resolveGame).toHaveBeenCalledWith('7');
      expect(state.isDealerTurnActive).toBe(false);
      expect(c.emit).toHaveBeenLastCalledWith('gameUpdate', {
        message: 'Juego resuelto',
      });
    },
  );
  test('bloqueo evita doble resolución simultánea', async () => {
    state.handStatus = ['stood'];
    state.isDealerTurnActive = true;
    await g.handleStand(c);
    expect(s.resolveGame).not.toHaveBeenCalled();
    expect(state.deck.deal).not.toHaveBeenCalled();
  });
  test.each(['reparto', 'seguro'])(
    'blackjack natural en %s revela sin robar',
    async (mode) => {
      state.handStatus = ['blackjack'];
      const p =
        mode === 'reparto'
          ? g.handleDealInitial(c)
          : g.handleTakeInsurance({ wantsInsurance: false }, c);
      await jest.runAllTimersAsync();
      await p;
      expect(state.deck.deal).not.toHaveBeenCalled();
      expect(s.resolveGame).toHaveBeenCalledTimes(1);
    },
  );
});
