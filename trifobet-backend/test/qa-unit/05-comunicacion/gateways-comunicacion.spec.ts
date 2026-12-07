import { ChatGateway } from '../../../src/chat/chat.gateway';
import { SoporteGateway } from '../../../src/soporte/soporte.gateway';
const socket = (): any => ({
  id: 'qa',
  data: {},
  handshake: { auth: { token: 'Bearer qa' }, headers: {} },
  emit: jest.fn(),
  disconnect: jest.fn(),
  join: jest.fn(),
  leave: jest.fn(),
});
describe('Chat global / mensajes, edición y reacciones', () => {
  let s: any, g: ChatGateway, jwt: any, c: any, server: any;
  beforeEach(() => {
    s = {
      getRecentMessages: jest.fn().mockResolvedValue([{ id: 1 }]),
      saveMessage: jest.fn().mockResolvedValue({ id: 2 }),
      editMessage: jest.fn().mockResolvedValue({ id: 2, text: 'editado' }),
      reactMessage: jest.fn().mockResolvedValue({ id: 2, reactions: ['like'] }),
    };
    jwt = {
      verify: jest.fn().mockReturnValue({ sub: 7, nombre_usuario: 'Ana' }),
    };
    g = new ChatGateway(s, jwt, {
      get: jest.fn().mockReturnValue('secret'),
    } as any);
    server = { emit: jest.fn() };
    g.server = server;
    c = socket();
  });
  test.each(['sub', 'userId', 'id_usuario', 'id'])(
    'conexión identidad %s y entrega historial',
    async (key) => {
      jwt.verify.mockReturnValue({ [key]: 7, username: 'Ana' });
      await g.handleConnection(c);
      expect(c.emit).toHaveBeenCalledWith('chat_history', [{ id: 1 }]);
      await g.handleMessage(c, { text: ' hola ', replyTo: { id: 1 } });
      expect(s.saveMessage).toHaveBeenCalledWith(7, 'Ana', 'hola', { id: 1 });
      expect(server.emit).toHaveBeenCalledWith('new_message', { id: 2 });
    },
  );
  test('nombre predeterminado', async () => {
    jwt.verify.mockReturnValue({ sub: 7 });
    await g.handleConnection(c);
    await g.handleMessage(c, { text: 'hola' });
    expect(s.saveMessage).toHaveBeenCalledWith(7, 'Usuario', 'hola', undefined);
  });
  test('sin token desconecta', async () => {
    c.handshake.auth = {};
    await g.handleConnection(c);
    expect(c.disconnect).toHaveBeenCalled();
    expect(jwt.verify).not.toHaveBeenCalled();
  });
  test('JWT inválido no permite mensajes', async () => {
    jwt.verify.mockImplementation(() => {
      throw Error('JWT');
    });
    await g.handleConnection(c);
    await g.handleMessage(c, { text: 'hola' });
    expect(c.disconnect).toHaveBeenCalled();
    expect(s.saveMessage).not.toHaveBeenCalled();
  });
  test('desconectado no publica ni modifica', async () => {
    await g.handleConnection(c);
    g.handleDisconnect(c);
    await g.handleMessage(c, { text: 'hola' });
    await g.handleEditMessage(c, { messageId: 2, text: 'hola' });
    await g.handleReactMessage(c, { messageId: 2, reaction: 'like' });
    expect(s.saveMessage).not.toHaveBeenCalled();
    expect(s.editMessage).not.toHaveBeenCalled();
    expect(s.reactMessage).not.toHaveBeenCalled();
  });
  test.each(['', '   '])('mensaje vacío se ignora %#', async (text) => {
    await g.handleConnection(c);
    await g.handleMessage(c, { text });
    expect(s.saveMessage).not.toHaveBeenCalled();
  });
  test('error guardando no difunde éxito', async () => {
    await g.handleConnection(c);
    s.saveMessage.mockRejectedValue(Error('DB'));
    await g.handleMessage(c, { text: 'hola' });
    expect(server.emit).not.toHaveBeenCalled();
    expect(c.emit).toHaveBeenCalledWith('error', {
      message: 'No se pudo enviar el mensaje',
    });
  });
  test('edición recorta espacios y difunde resultado', async () => {
    await g.handleConnection(c);
    await g.handleEditMessage(c, { messageId: 2, text: ' editado ' });
    expect(s.editMessage).toHaveBeenCalledWith(2, 7, 'editado');
    expect(server.emit).toHaveBeenCalledWith('message_edited', {
      id: 2,
      text: 'editado',
    });
  });
  test.each([
    { messageId: 0, text: 'hola' },
    { messageId: 2, text: '' },
    { messageId: 2, text: ' ' },
  ])('edición inválida se ignora %#', async (payload) => {
    await g.handleConnection(c);
    await g.handleEditMessage(c, payload);
    expect(s.editMessage).not.toHaveBeenCalled();
  });
  test('edición rechazada informa error', async () => {
    await g.handleConnection(c);
    s.editMessage.mockRejectedValue(Error('no propietario'));
    await g.handleEditMessage(c, { messageId: 2, text: 'hola' });
    expect(c.emit).toHaveBeenCalledWith('error', {
      message: 'No se pudo editar el mensaje',
    });
    expect(server.emit).not.toHaveBeenCalled();
  });
  test('reacción difunde mensaje actualizado', async () => {
    await g.handleConnection(c);
    await g.handleReactMessage(c, { messageId: 2, reaction: 'like' });
    expect(s.reactMessage).toHaveBeenCalledWith(2, 7, 'like');
    expect(server.emit).toHaveBeenCalledWith('message_reacted', {
      id: 2,
      reactions: ['like'],
    });
  });
  test('reacción sin actualización no difunde', async () => {
    await g.handleConnection(c);
    s.reactMessage.mockResolvedValue(null);
    await g.handleReactMessage(c, { messageId: 2, reaction: 'like' });
    expect(server.emit).not.toHaveBeenCalled();
  });
  test.each([
    { messageId: 0, reaction: 'like' },
    { messageId: 2, reaction: '' },
  ])('reacción inválida se ignora %#', async (payload) => {
    await g.handleConnection(c);
    await g.handleReactMessage(c, payload);
    expect(s.reactMessage).not.toHaveBeenCalled();
  });
  test('reacción fallida informa error', async () => {
    await g.handleConnection(c);
    s.reactMessage.mockRejectedValue(Error('DB'));
    await g.handleReactMessage(c, { messageId: 2, reaction: 'like' });
    expect(c.emit).toHaveBeenCalledWith('error', {
      message: 'No se pudo reaccionar al mensaje',
    });
  });
});
describe('Soporte / eventos de tickets', () => {
  let s: any, g: SoporteGateway, jwt: any, c: any, room: any, server: any;
  beforeEach(() => {
    s = { saveMessage: jest.fn().mockResolvedValue({ id: 9 }) };
    jwt = { verify: jest.fn().mockReturnValue({ sub: 7 }) };
    g = new SoporteGateway(s, jwt, {
      get: jest.fn().mockReturnValue('secret'),
    } as any);
    room = { emit: jest.fn() };
    server = { to: jest.fn().mockReturnValue(room) };
    g.server = server;
    c = socket();
  });
  test.each(['sub', 'userId', 'id_usuario', 'id'])(
    'autentica identidad %s',
    async (key) => {
      jwt.verify.mockReturnValue({ [key]: 7 });
      await g.handleConnection(c);
      expect(c.data.user).toEqual({ userId: 7 });
      expect(jwt.verify).toHaveBeenCalledWith('qa', { secret: 'secret' });
    },
  );
  test('token de cabecera', async () => {
    c.handshake.auth = {};
    c.handshake.headers.authorization = 'Bearer qa';
    await g.handleConnection(c);
    expect(c.data.user).toEqual({ userId: 7 });
  });
  test('sin token desconecta', async () => {
    c.handshake.auth = {};
    await g.handleConnection(c);
    expect(c.disconnect).toHaveBeenCalled();
  });
  test('token inválido desconecta', async () => {
    jwt.verify.mockImplementation(() => {
      throw Error('JWT');
    });
    await g.handleConnection(c);
    expect(c.disconnect).toHaveBeenCalled();
  });
  test('entrada y salida usan sala del ticket', () => {
    expect(g.handleJoinTicket({ ticketId: 42 }, c)).toEqual({
      event: 'joined',
      data: 'ticket_42',
    });
    expect(c.join).toHaveBeenCalledWith('ticket_42');
    g.handleLeaveTicket({ ticketId: 42 }, c);
    expect(c.leave).toHaveBeenCalledWith('ticket_42');
    g.handleDisconnect(c);
  });
  test.each([undefined, 'admin'])(
    'mensaje remitente %s se difunde solo al ticket',
    async (tipo) => {
      await g.handleConnection(c);
      expect(
        await g.handleSendMessage(
          {
            ticketId: 42,
            contenido: 'hola',
            imagenUrl: 'https://qa.test/a',
            remitenteTipo: tipo,
          },
          c,
        ),
      ).toEqual({ status: 'success' });
      expect(s.saveMessage).toHaveBeenCalledWith(
        42,
        7,
        tipo || 'usuario',
        'hola',
        'https://qa.test/a',
      );
      expect(server.to).toHaveBeenCalledWith('ticket_42');
      expect(room.emit).toHaveBeenCalledWith('newMessage', { id: 9 });
    },
  );
  test('error de persistencia no difunde éxito', async () => {
    await g.handleConnection(c);
    s.saveMessage.mockRejectedValue(Error('persistencia'));
    expect(
      await g.handleSendMessage({ ticketId: 42, contenido: 'hola' }, c),
    ).toEqual({ status: 'error', message: 'persistencia' });
    expect(server.to).not.toHaveBeenCalled();
  });
});
