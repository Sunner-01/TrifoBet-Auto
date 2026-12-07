import { createClient } from '@supabase/supabase-js';
import { config, database, ok, fail, writes } from '../helpers';
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

import { PerfilService } from '../../../src/perfil/perfil.service';
describe('Cliente / perfil', () => {
  let db: any, s: PerfilService;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new PerfilService(config);
  });
  it('[UNI-098] perfil inexistente genera error', async () => {
    db.queue('usuario', ok(null));
    await expect(s.getProfile(7)).rejects.toThrow('Usuario no encontrado');
  });
  it('[UNI-099] perfil calcula saldo retenido y estadísticas con importes textuales', async () => {
    db.queue(
      'usuario',
      ok({ id: 7, saldo: '100.25', contrasena_hash: 'NO EXPONER' }),
    );
    db.queue(
      'transaccion',
      ok([{ monto: '10' }, { monto: 20 }]),
      ok([
        { tipo: 'recarga', monto: '100', fecha_creacion: '2026-01-01' },
        { tipo: 'retiro', monto: '30', fecha_creacion: '2026-01-02' },
      ]),
    );
    db.queue(
      'apuesta',
      ok([
        { monto: 10, estado: 'ganada', fecha_creacion: '2026-01-03' },
        { monto: 5, estado: 'perdida', fecha_creacion: '2026-01-04' },
      ]),
    );
    const r = await s.getProfile(7);
    expect(r).toMatchObject({
      saldo: 100.25,
      saldo_retenido: 30,
      stats: {
        totalDeposits: '100.00',
        totalWithdrawals: '30.00',
        totalBets: 2,
        winRate: 50,
      },
    });
    expect(r).not.toHaveProperty('contrasena_hash');
    expect(r.actividad_reciente[0].time).toBe('2026-01-04');
  });
  test.each([{ ci: '12345' }, { fechaNacimiento: '1990-01-01' }])(
    '[UNI-100] identidad verificada no se modifica %#',
    async (dto) => {
      jest
        .spyOn(s, 'getProfile')
        .mockResolvedValue({ verificado: true } as any);
      await expect(s.updateProfile(7, dto)).rejects.toThrow(
        'ya ha sido verificada',
      );
      expect(db.from).not.toHaveBeenCalled();
    },
  );
  it('[UNI-101] actualizar perfil ignora saldo rol y estado enviados por cliente', async () => {
    jest.spyOn(s, 'getProfile').mockResolvedValue({ verificado: false } as any);
    db.queue('usuario', ok());
    await s.updateProfile(7, {
      nombre: 'QA',
      saldo: 9999,
      rol_id: 1,
      habilitado: true,
      verificado: true,
    });
    expect(writes(db, 'usuario')).toEqual([{ nombre: 'QA' }]);
  });
  test.each(['2020-01-01', '1900-01-01'])(
    '[UNI-102] edad inválida %s impide modificación',
    async (fechaNacimiento) => {
      jest
        .spyOn(s, 'getProfile')
        .mockResolvedValue({ verificado: false } as any);
      await expect(s.updateProfile(7, { fechaNacimiento })).rejects.toThrow();
      expect(db.from).not.toHaveBeenCalled();
    },
  );
  it('[UNI-103] foto predeterminada no se borra del proveedor', async () => {
    db.queue(
      'usuario',
      ok({ foto_perfil_url: 'https://example.test/default-avatar.png' }),
    );
    expect(await s.deleteProfilePhoto(7)).toMatchObject({
      mensaje: 'Ya tienes la imagen predeterminada',
    });
    expect(writes(db, 'usuario')).toEqual([]);
  });
  it('[UNI-104] eliminar foto inexistente da error controlado', async () => {
    db.queue('usuario', ok(null));
    await expect(s.deleteProfilePhoto(7)).rejects.toThrow('no tiene foto');
  });
});
