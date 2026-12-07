jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
import { createClient } from '@supabase/supabase-js';
import { SoporteService } from '../../../src/soporte/soporte.service';
import { config, database, ok, fail, writes } from '../helpers';
describe('Soporte / persistencia de tickets y mensajes', () => {
  let db: any, s: SoporteService;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new SoporteService(config);
  });
  test('crear ticket guarda estado abierto y mensaje inicial', async () => {
    db.queue('ticket_soporte', ok({ id: 42 }));
    db.queue('ticket_soporte_mensaje', ok({ id: 1 }));
    expect(await s.createTicket(7, 'Retiro pendiente', 'pagos')).toEqual({
      id: 42,
    });
    expect(writes(db, 'ticket_soporte', 'insert')).toEqual([
      [
        {
          usuario_id: 7,
          asunto: 'Retiro pendiente',
          categoria: 'pagos',
          estado: 'abierto',
        },
      ],
    ]);
    expect(writes(db, 'ticket_soporte_mensaje', 'insert')).toEqual([
      [
        {
          ticket_id: 42,
          usuario_id: 7,
          remitente_tipo: 'usuario',
          contenido: 'Retiro pendiente',
          imagen_url: null,
        },
      ],
    ]);
  });
  test('fallo creando ticket no crea mensaje', async () => {
    db.queue('ticket_soporte', fail('ticket'));
    await expect(s.createTicket(7, 'Pago', 'pagos')).rejects.toEqual({
      message: 'ticket',
    });
    expect(writes(db, 'ticket_soporte_mensaje', 'insert')).toHaveLength(0);
  });
  test.each([
    ['getUserTickets', 'ticket_soporte'],
    ['getAllTickets', 'ticket_soporte'],
    ['getTicketMessages', 'ticket_soporte_mensaje'],
  ] as const)(
    '%s devuelve registros y propaga errores',
    async (method, table) => {
      db.queue(table, ok([{ id: 42 }]), fail('consulta'));
      expect(await (s as any)[method](7)).toEqual([{ id: 42 }]);
      await expect((s as any)[method](7)).rejects.toEqual({
        message: 'consulta',
      });
      if (method === 'getUserTickets')
        expect(db.calls[0].ops).toContainEqual(['eq', 'usuario_id', 7]);
      if (method === 'getTicketMessages')
        expect(db.calls[0].ops).toEqual(
          expect.arrayContaining([
            ['eq', 'ticket_id', 7],
            ['order', 'fecha_creacion', { ascending: true }],
          ]),
        );
    },
  );
  test('guardar mensaje adjunta imagen y remitente', async () => {
    db.queue('ticket_soporte_mensaje', ok({ id: 9 }));
    expect(
      await s.saveMessage(42, 3, 'admin', 'Respuesta', 'https://qa.test/a'),
    ).toEqual({ id: 9 });
    expect(writes(db, 'ticket_soporte_mensaje', 'insert')).toEqual([
      [
        {
          ticket_id: 42,
          usuario_id: 3,
          remitente_tipo: 'admin',
          contenido: 'Respuesta',
          imagen_url: 'https://qa.test/a',
        },
      ],
    ]);
  });
  test('fallo guardando mensaje se propaga', async () => {
    db.queue('ticket_soporte_mensaje', fail('mensaje'));
    await expect(s.saveMessage(42, 7, 'usuario', 'Hola')).rejects.toEqual({
      message: 'mensaje',
    });
  });
  test.each(['abierto', 'cerrado'])(
    'actualizar estado a %s filtra ticket',
    async (estado) => {
      db.queue('ticket_soporte', ok({ id: 42, estado }));
      expect(await s.updateTicketStatus(42, estado)).toEqual({
        id: 42,
        estado,
      });
      expect(writes(db, 'ticket_soporte')).toEqual([{ estado }]);
      expect(db.calls[0].ops).toContainEqual(['eq', 'id', 42]);
    },
  );
  test('error cambiando estado se propaga', async () => {
    db.queue('ticket_soporte', fail('estado'));
    await expect(s.updateTicketStatus(42, 'cerrado')).rejects.toEqual({
      message: 'estado',
    });
  });
  test('consulta rol del usuario seleccionado', async () => {
    db.queue('usuario', ok({ rol_id: 3 }));
    expect(await s.getUserRole(7)).toBe(3);
    expect(db.calls[0].ops).toContainEqual(['eq', 'id', 7]);
  });
  test('error consultando rol no concede rol administrativo', async () => {
    db.queue('usuario', fail('rol'));
    expect(await s.getUserRole(7)).toBe(2);
  });
});
