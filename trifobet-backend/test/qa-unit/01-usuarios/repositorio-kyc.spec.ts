import { createClient } from '@supabase/supabase-js';
import { config, database, ok, fail, writes } from '../helpers';
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

import { UsuariosService } from '../../../src/auth/usuarios.service';
import { VerificacionService } from '../../../src/verificacion/verificacion.service';
import { WsJwtGuard } from '../../../src/auth/ws-jwt.guard';
describe('Usuarios / búsquedas KYC y JWT de sockets', () => {
  let db: any, s: UsuariosService, v: VerificacionService, upload: any;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new UsuariosService(config);
    upload = { uploadImage: jest.fn() };
    v = new VerificacionService(config, upload);
  });
  it('[UNI-120] usuario encontrado por nombre no busca correo', async () => {
    db.queue('usuario', ok({ id: 7 }));
    expect(await s.findByIdentifier('qa')).toEqual({
      user: { id: 7 },
      error: null,
    });
    expect(db.from).toHaveBeenCalledTimes(1);
  });
  it('[UNI-121] correo es alternativa cuando nombre no existe', async () => {
    db.queue('usuario', ok(null), ok({ id: 7 }));
    expect((await s.findByIdentifier('qa@example.test')).user.id).toBe(7);
    expect(db.calls[1].ops).toContainEqual(['eq', 'correo', 'qa@example.test']);
  });
  test.each(['findById', 'findByUsername'])(
    '[UNI-122] %s no permite usuario inexistente',
    async (method) => {
      db.queue('usuario', ok(null));
      await expect((s as any)[method](7)).rejects.toThrow(
        'Usuario no encontrado',
      );
    },
  );
  it('[UNI-123] registro persiste hash sin contraseña ni rol suministrados', async () => {
    db.queue('usuario', ok({ id: 7 }));
    await s.createUser(
      {
        nombreUsuario: 'qa',
        correo: 'qa@example.test',
        contrasena: 'texto',
        rol_id: 1,
      } as any,
      'hash-qa',
    );
    const r = writes(db, 'usuario', 'insert')[0];
    expect(r).toMatchObject({ contrasena_hash: 'hash-qa', pais_codigo: 'BO' });
    expect(r).not.toHaveProperty('contrasena');
    expect(r).not.toHaveProperty('rol_id');
  });
  it('[UNI-124] KYC sin documento corresponde a sin_enviar', async () => {
    db.queue('documento', { data: null, error: { code: 'PGRST116' } });
    expect(await v.getEstado(7)).toEqual({ estado: 'sin_enviar' });
  });
  test.each(['pendiente', 'aprobado'])(
    '[UNI-125] KYC %s bloquea nuevo envío',
    async (estado) => {
      db.queue('documento', ok({ estado }));
      await expect(
        v.subirDocumentos(7, {} as any, {} as any),
      ).rejects.toThrow();
      expect(upload.uploadImage).not.toHaveBeenCalled();
    },
  );
  it('[UNI-126] KYC envía ambos lados y crea solicitud pendiente', async () => {
    db.queue('documento', ok(null), ok({ id: 1, estado: 'pendiente' }));
    upload.uploadImage
      .mockResolvedValueOnce('https://example.test/a')
      .mockResolvedValueOnce('https://example.test/b');
    const file: any = { buffer: Buffer.from('qa') };
    await v.subirDocumentos(7, file, file);
    expect(upload.uploadImage).toHaveBeenCalledTimes(2);
    expect(writes(db, 'documento', 'insert')[0]).toEqual({
      usuario_id: 7,
      url_imagen_anverso: 'https://example.test/a',
      url_imagen_reverso: 'https://example.test/b',
      estado: 'pendiente',
    });
  });
  it('[UNI-127] KYC fallo de subida no crea documento', async () => {
    db.queue('documento', ok(null));
    upload.uploadImage.mockRejectedValue(new Error('proveedor'));
    await expect(
      v.subirDocumentos(7, { buffer: Buffer.from('qa') } as any, {} as any),
    ).rejects.toThrow('Error al subir');
    expect(writes(db, 'documento', 'insert')).toEqual([]);
  });
  it('[UNI-128] JWT socket válido adjunta identidad verificada', () => {
    const client = { handshake: { auth: { token: 'qa' } }, data: {} };
    const guard = new WsJwtGuard({
      verify: jest.fn(() => ({ sub: 7 })),
    } as any);
    expect(
      guard.canActivate({
        switchToWs: () => ({ getClient: () => client }),
      } as any),
    ).toBe(true);
    expect(client.data).toEqual({ user: { sub: 7 } });
  });
  it('[UNI-129] JWT socket inválido no asigna identidad', () => {
    const client = { handshake: { auth: { token: 'qa' } }, data: {} };
    const guard = new WsJwtGuard({
      verify: () => {
        throw Error('inválido');
      },
    } as any);
    expect(() =>
      guard.canActivate({
        switchToWs: () => ({ getClient: () => client }),
      } as any),
    ).toThrow('Token inválido');
    expect(client.data).toEqual({});
  });
});
