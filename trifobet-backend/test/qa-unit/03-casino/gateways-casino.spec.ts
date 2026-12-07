import { TragamonedasGateway } from '../../../src/tragamonedas/tragamonedas.gateway';
import { PlinkoGateway } from '../../../src/plinko/plinko.gateway';
import { ChickenRoadGateway } from '../../../src/chicken_road/chicken_road.gateway';
import { NebulaGateway } from '../../../src/nebula/nebula.gateway';

const socket = (): any => ({
  id: 'socket-qa',
  data: {},
  handshake: { auth: { token: 'token-qa' }, headers: {} },
  emit: jest.fn(),
  disconnect: jest.fn(),
});
describe.each([
  ['Tragamonedas', TragamonedasGateway],
  ['Plinko', PlinkoGateway],
  ['Chicken', ChickenRoadGateway],
  ['Nebula', NebulaGateway],
] as const)('%s / autenticación de eventos', (_name, Gateway) => {
  let service: any, jwt: any, g: any, c: any;
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    service = { handleDisconnect: jest.fn() };
    jwt = { verify: jest.fn().mockReturnValue({ sub: 7, username: 'ana' }) };
    g = new (Gateway as any)(service, jwt, {
      get: jest.fn().mockReturnValue('secret-qa'),
    });
    c = socket();
  });
  test.each(['auth', 'header'])(
    'identifica usuario mediante %s',
    async (source) => {
      if (source === 'header') {
        c.handshake.auth = {};
        c.handshake.headers.authorization = 'Bearer token-qa';
      }
      await g.handleConnection(c);
      expect(jwt.verify.mock.calls[0][0]).toBe('token-qa');
      expect(c.data.userId).toBe('7');
      expect(c.disconnect).not.toHaveBeenCalled();
    },
  );
  test('sin token desconecta sin verificar', async () => {
    c.handshake.auth = {};
    await g.handleConnection(c);
    expect(c.disconnect).toHaveBeenCalledTimes(1);
    expect(jwt.verify).not.toHaveBeenCalled();
  });
  test('token inválido desconecta', async () => {
    jwt.verify.mockImplementation(() => {
      throw Error('expirado');
    });
    await g.handleConnection(c);
    expect(c.disconnect).toHaveBeenCalledTimes(1);
    expect(c.data.userId).toBeUndefined();
  });
  test('identidad mínima conserva identificador', async () => {
    jwt.verify.mockReturnValue({ sub: 8 });
    await g.handleConnection(c);
    expect(c.data.userId).toBe('8');
    if (_name !== 'Nebula') expect(c.data.username).toBe('Jugador');
  });
  test('desconexión libera sesión Nebula', () => {
    c.data.userId = '7';
    g.handleDisconnect(c);
    if (_name === 'Nebula')
      expect(service.handleDisconnect).toHaveBeenCalledWith('7');
    else expect(service.handleDisconnect).not.toHaveBeenCalled();
  });
  test('desconexión anónima no libera sesión ajena', () => {
    g.handleDisconnect(c);
    expect(service.handleDisconnect).not.toHaveBeenCalled();
  });
});
describe.each([
  [
    'Tragamonedas',
    TragamonedasGateway,
    'spin',
    'handleSpin',
    'totalBet',
    'tragamonedas',
  ],
  ['Plinko', PlinkoGateway, 'play', 'handleBet', 'betAmount', 'plinko'],
] as const)(
  '%s / operaciones',
  (_name, Gateway, method, handler, field, prefix) => {
    let s: any, g: any, c: any;
    beforeEach(() => {
      jest.spyOn(console, 'log').mockImplementation(() => {});
      jest.spyOn(console, 'error').mockImplementation(() => {});
      s = {
        getBalance: jest.fn().mockResolvedValue(125),
        [method]: jest.fn().mockResolvedValue({ balance: 115, win: 0 }),
      };
      g = new (Gateway as any)(s, {}, {});
      c = socket();
      c.data = { userId: '7', username: 'ana' };
    });
    test('inicio muestra saldo y nombre', async () => {
      await g.handleJoin(c);
      expect(s.getBalance).toHaveBeenCalledWith('7');
      expect(c.emit).toHaveBeenCalledWith(prefix + 'Init', {
        balance: 125,
        username: 'ana',
      });
    });
    test('saldo no disponible emite error', async () => {
      s.getBalance.mockRejectedValue(Error('saldo no disponible'));
      await g.handleJoin(c);
      expect(c.emit).toHaveBeenCalledWith(prefix + 'Error', {
        message: 'saldo no disponible',
      });
    });
    test('apuesta envía monto y devuelve resultado', async () => {
      await g[handler](c, { [field]: 10 });
      expect(s[method]).toHaveBeenCalledWith('7', 10);
      expect(c.emit).toHaveBeenCalledWith(prefix + 'Result', {
        balance: 115,
        win: 0,
      });
    });
    test('apuesta rechazada informa motivo', async () => {
      s[method].mockRejectedValue(Error('saldo insuficiente'));
      await g[handler](c, { [field]: 200 });
      expect(c.emit).toHaveBeenCalledWith(prefix + 'Error', {
        message: 'saldo insuficiente',
      });
    });
    test('sin identidad no inicia ni apuesta', async () => {
      c.data = {};
      await g.handleJoin(c);
      await g[handler](c, { [field]: 10 });
      expect(s.getBalance).not.toHaveBeenCalled();
      expect(s[method]).not.toHaveBeenCalled();
      expect(c.emit).not.toHaveBeenCalled();
    });
  },
);
describe('Chicken / eventos de partida', () => {
  let s: any, g: any, c: any;
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    s = {
      initGame: jest.fn().mockResolvedValue({ balance: 100, username: 'ana' }),
      processBet: jest.fn().mockResolvedValue({ balance: 90 }),
      processResult: jest.fn().mockResolvedValue({ balance: 110 }),
    };
    g = new ChickenRoadGateway(s, {} as any);
    c = socket();
    c.data.userId = '7';
  });
  test('inicio publica identidad y saldo', async () => {
    await g.handleJoin(c);
    expect(s.initGame).toHaveBeenCalledWith('7');
    expect(c.emit).toHaveBeenCalledWith('chickenGameState', {
      balance: 100,
      username: 'ana',
    });
  });
  test('inicio anónimo no llama servicio', async () => {
    c.data = {};
    await g.handleJoin(c);
    expect(s.initGame).not.toHaveBeenCalled();
  });
  test('apuesta aceptada', async () => {
    await g.handleBet({ amount: 10 }, c);
    expect(s.processBet).toHaveBeenCalledWith('7', 10);
    expect(c.emit).toHaveBeenCalledWith('chickenBetAccepted', { balance: 90 });
  });
  test('apuesta rechazada', async () => {
    s.processBet.mockRejectedValue(Error('sin saldo'));
    await g.handleBet({ amount: 10 }, c);
    expect(c.emit).toHaveBeenCalledWith('chickenError', {
      message: 'sin saldo',
    });
  });
  test.each([true, false])(
    'resultado ganado=%s pasa al servicio',
    async (won) => {
      await g.handleResult({ bet: 10, won }, c);
      expect(s.processResult).toHaveBeenCalledWith('7', 10, won);
      expect(c.emit).toHaveBeenCalledWith('chickenGameFinished', {
        balance: 110,
      });
    },
  );
  test('error de liquidación no emite éxito', async () => {
    s.processResult.mockRejectedValue(Error('error liquidando'));
    await g.handleResult({ bet: 10, won: true }, c);
    expect(c.emit).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(
      'Error processing chicken result',
      expect.any(Error),
    );
  });
});
describe('Nebula / acciones de partida', () => {
  let s: any, g: any, c: any;
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    s = { initGame: jest.fn().mockResolvedValue({ balance: 100 }) };
    for (const m of ['placeBet', 'cancelBet', 'startGame', 'cashout'])
      s[m] = jest.fn().mockResolvedValue({ balance: 90 });
    g = new NebulaGateway(s, {} as any);
    c = socket();
    c.data.userId = '7';
  });
  test('inicio publica estado', async () => {
    await g.handleJoin(c);
    expect(s.initGame).toHaveBeenCalledWith('7');
    expect(c.emit).toHaveBeenCalledWith('nebulaGameState', { balance: 100 });
  });
  test('inicio anónimo no llama servicio', async () => {
    c.data = {};
    await g.handleJoin(c);
    expect(s.initGame).not.toHaveBeenCalled();
  });
  test.each([
    ['handleBet', 'placeBet', 'nebulaBetAccepted'],
    ['handleCancel', 'cancelBet', 'nebulaBetCancelled'],
    ['handleStart', 'startGame', 'nebulaGameStarted'],
    ['handleCashout', 'cashout', 'nebulaCashoutSuccess'],
  ])('%s publica resultado y error', async (handler, method, event) => {
    const invoke = () =>
      handler === 'handleBet'
        ? g[handler]({ amount: 10 }, c)
        : handler === 'handleCashout'
          ? g[handler]({ multiplier: 2 }, c)
          : g[handler](c);
    await invoke();
    expect(s[method]).toHaveBeenCalledWith(
      ...(method === 'placeBet'
        ? ['7', 10]
        : method === 'cashout'
          ? ['7', 2]
          : method === 'startGame'
            ? ['7', c]
            : ['7']),
    );
    expect(c.emit).toHaveBeenCalledWith(event, { balance: 90 });
    c.emit.mockClear();
    s[method].mockRejectedValue(Error('operación rechazada'));
    await invoke();
    expect(c.emit).toHaveBeenCalledTimes(1);
    expect(c.emit).toHaveBeenCalledWith('nebulaError', {
      message: 'operación rechazada',
    });
  });
});
