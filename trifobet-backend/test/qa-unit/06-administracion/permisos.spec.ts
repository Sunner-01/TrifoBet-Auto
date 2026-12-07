jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
import { createClient } from '@supabase/supabase-js';
import { AdminGuard } from '../../../src/admin/guards/admin.guard';
import { AdminVerificacionService } from '../../../src/admin/admin-verificacion.service';
import { database, ok, writes, config } from '../helpers';
describe('Administración / permisos y verificación', () => {
  let db: any, j: any, g: any;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    j = { verify: jest.fn(() => ({ sub: 7 })) };
    g = new AdminGuard(j, config);
  });
  const ctx = (authorization?: string) => ({
    switchToHttp: () => ({
      getRequest: () => ({ headers: { authorization } }),
    }),
  });
  test.each([undefined, 'invalid', 'Basic abc'])(
    '[UNI-061] falta Bearer válido %s',
    async (header) => {
      await expect(g.canActivate(ctx(header))).rejects.toThrow();
      expect(db.from).not.toHaveBeenCalled();
    },
  );
  it('[UNI-062] JWT inválido no consulta permisos', async () => {
    j.verify.mockImplementation(() => {
      throw Error('jwt');
    });
    await expect(g.canActivate(ctx('Bearer bad'))).rejects.toThrow();
    expect(db.from).not.toHaveBeenCalled();
  });
  test.each([2, 3, 5, 6])(
    '[UNI-063] rol %s no es administrador',
    async (rol_id) => {
      db.queue('usuario', ok({ id: 7, rol_id, habilitado: true }));
      await expect(g.canActivate(ctx('Bearer qa'))).rejects.toThrow(
        'administrador',
      );
    },
  );
  it('[UNI-064] administrador habilitado permite acceso', async () => {
    db.queue('usuario', ok({ id: 7, rol_id: 1, habilitado: true }));
    expect(await g.canActivate(ctx('Bearer qa'))).toBe(true);
  });
  it('[UNI-065] administrador suspendido rechaza acceso', async () => {
    db.queue('usuario', ok({ id: 7, rol_id: 1, habilitado: false }));
    await expect(g.canActivate(ctx('Bearer qa'))).rejects.toThrow('suspendido');
  });
  test.each(['aprobado', 'rechazado'])(
    '[UNI-066] no reprocesa documento %s',
    async (estado) => {
      db.queue('documento', ok({ id: 9, estado }));
      await expect(
        new AdminVerificacionService(config).procesarVerificacion(9, 7, {
          accion: 'aprobar',
        }),
      ).rejects.toThrow();
      expect(writes(db, 'usuario')).toHaveLength(0);
    },
  );
  test.each(['aprobar', 'rechazar'])(
    '[UNI-067] transición de verificación %s',
    async (accion) => {
      db.queue(
        'documento',
        ok({ id: 9, estado: 'pendiente', usuario_id: 8 }),
        ok(),
      );
      db.queue('usuario', ok());
      await new AdminVerificacionService(config).procesarVerificacion(9, 7, {
        accion: accion as any,
        motivo: 'QA',
      });
      expect(writes(db, 'documento')[0]).toMatchObject({
        estado: accion === 'aprobar' ? 'aprobado' : 'rechazado',
        revisado_por: 7,
      });
      expect(writes(db, 'usuario')).toEqual(
        accion === 'aprobar' ? [{ verificado: true }] : [],
      );
    },
  );
});
