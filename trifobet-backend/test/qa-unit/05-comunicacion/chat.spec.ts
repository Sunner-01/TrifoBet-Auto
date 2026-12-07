jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
import { createClient } from '@supabase/supabase-js';
import { ChatService } from '../../../src/chat/chat.service';
import { ChatGateway } from '../../../src/chat/chat.gateway';
import { SoporteService } from '../../../src/soporte/soporte.service';
import { database, ok, fail, writes, config } from '../helpers';
describe('Comunicación / Chat Global y soporte', () => {
  let db: any, s: any;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new ChatService(config);
  });
  it('[UNI-013] mensaje vacío no guarda ni emite', async () => {
    const service: any = { saveMessage: jest.fn() };
    const g: any = new ChatGateway(service, {} as any, config);
    g.server = { emit: jest.fn() };
    g.connectedUsers.set('sock', { userId: 7, username: 'qa' });
    await g.handleMessage({ id: 'sock' }, { text: '   ' });
    expect(service.saveMessage).not.toHaveBeenCalled();
    expect(g.server.emit).not.toHaveBeenCalled();
  });
  it('[UNI-014] repetir reacción la retira sin duplicarla', async () => {
    db.queue('chat_messages', ok({ reactions: { like: [7] } }), ok({}));
    await s.reactMessage(1, 7, 'like');
    expect(writes(db, 'chat_messages')).toEqual([{ reactions: {} }]);
  });
  it('[UNI-052] agrega reacción preservando otros usuarios', async () => {
    db.queue('chat_messages', ok({ reactions: { like: [8] } }), ok({}));
    await s.reactMessage(1, 7, 'like');
    expect(writes(db, 'chat_messages')).toEqual([
      { reactions: { like: [8, 7] } },
    ]);
  });
  it('[UNI-053] mensaje inexistente no reacciona', async () => {
    db.queue('chat_messages', ok(null));
    expect(await s.reactMessage(1, 7, 'like')).toBeNull();
    expect(writes(db, 'chat_messages')).toHaveLength(0);
  });
  it('[UNI-054] edición filtra propietario e ID', async () => {
    db.queue('chat_messages', ok({ id: 1, message: 'nuevo' }));
    await s.editMessage(1, 7, 'nuevo');
    expect(db.calls[0].ops).toContainEqual(['eq', 'user_id', 7]);
    expect(db.calls[0].ops).toContainEqual(['eq', 'id', 1]);
    expect(writes(db, 'chat_messages')[0]).toEqual({
      message: 'nuevo',
      is_edited: true,
    });
  });
  it('[UNI-055] historial se devuelve cronológico con avatar actualizado', async () => {
    db.queue(
      'chat_messages',
      ok([
        { id: 2, avatar_url: 'old', usuario: { foto_perfil_url: 'new' } },
        { id: 1, avatar_url: 'first' },
      ]),
    );
    const r = await s.getRecentMessages();
    expect(r.map((x: any) => x.id)).toEqual([1, 2]);
    expect(r[1].avatar_url).toBe('new');
    expect(db.calls[0].ops).toContainEqual(['limit', 50]);
  });
  it('[UNI-056] error de historial devuelve lista vacía', async () => {
    db.queue('chat_messages', fail());
    expect(await s.getRecentMessages()).toEqual([]);
  });
  it('[UNI-057] guardar conserva autor y respuesta', async () => {
    db.queue('usuario', ok({ foto_perfil_url: 'avatar' }));
    db.queue('chat_messages', ok({ id: 1 }));
    await s.saveMessage(7, 'qa', 'hola', { id: 9 });
    expect(writes(db, 'chat_messages', 'insert')[0][0]).toMatchObject({
      user_id: 7,
      username: 'qa',
      message: 'hola',
      reply_to: { id: 9 },
      avatar_url: 'avatar',
    });
  });
  it('[UNI-058] crear ticket agrega mensaje inicial', async () => {
    db.queue('ticket_soporte', ok({ id: 9 }));
    const support = new SoporteService(config);
    const spy = jest.spyOn(support, 'saveMessage').mockResolvedValue({} as any);
    await support.createTicket(7, 'Ayuda', 'general');
    expect(writes(db, 'ticket_soporte', 'insert')[0][0]).toMatchObject({
      usuario_id: 7,
      estado: 'abierto',
    });
    expect(spy).toHaveBeenCalledWith(9, 7, 'usuario', 'Ayuda');
  });
  it('[UNI-059] tickets se filtran por usuario', async () => {
    db.queue('ticket_soporte', ok([]));
    await new SoporteService(config).getUserTickets(7);
    expect(db.calls[0].ops).toContainEqual(['eq', 'usuario_id', 7]);
  });
  it('[UNI-060] fallo de consulta de rol no eleva privilegios', async () => {
    db.queue('usuario', fail());
    expect(await new SoporteService(config).getUserRole(7)).toBe(2);
  });
});
