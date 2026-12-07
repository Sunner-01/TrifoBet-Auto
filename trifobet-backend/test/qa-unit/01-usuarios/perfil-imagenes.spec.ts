jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
jest.mock('cloudinary', () => ({
  v2: {
    config: jest.fn(),
    uploader: { upload_stream: jest.fn(), destroy: jest.fn() },
  },
}));
import { createClient } from '@supabase/supabase-js';
import { v2 as cloudinary } from 'cloudinary';
import { PerfilService } from '../../../src/perfil/perfil.service';
import { config, database, ok, fail, writes } from '../helpers';
describe('Perfil / imágenes y actualización de identidad', () => {
  let s: PerfilService, db: any, end: any;
  const file: any = { buffer: Buffer.from('avatar') };
  const custom =
    'https://res.cloudinary.com/qa/image/upload/v12/trifobet/avatars/old.jpg';
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new PerfilService(config);
    end = jest.fn();
    (cloudinary.uploader.destroy as jest.Mock).mockResolvedValue({
      result: 'ok',
    });
    (cloudinary.uploader.upload_stream as jest.Mock).mockImplementation(
      (_options, cb) => {
        end.mockImplementation(() =>
          cb(null, { secure_url: 'https://qa.test/nueva.jpg' }),
        );
        return { end };
      },
    );
  });
  test.each([custom, 'https://qa.test/default-avatar.png', null])(
    'actualiza imagen anterior %#',
    async (old) => {
      db.queue('usuario', ok({ foto_perfil_url: old }), ok());
      expect(await s.updateProfilePhoto(7, file)).toEqual({
        foto_perfil_url: 'https://qa.test/nueva.jpg',
      });
      expect(writes(db, 'usuario')).toEqual([
        { foto_perfil_url: 'https://qa.test/nueva.jpg' },
      ]);
      expect(end).toHaveBeenCalledWith(file.buffer);
      if (old === custom)
        expect(cloudinary.uploader.destroy).toHaveBeenCalledWith(
          'trifobet/avatars/old',
        );
      else expect(cloudinary.uploader.destroy).not.toHaveBeenCalled();
    },
  );
  test('fallo del proveedor no escribe URL', async () => {
    (cloudinary.uploader.upload_stream as jest.Mock).mockImplementation(
      (_o, cb) => ({ end: () => cb(Error('subida')) }),
    );
    await expect(s.updateProfilePhoto(7, file)).rejects.toThrow('subida');
    expect(db.from).not.toHaveBeenCalled();
  });
  test('error eliminando foto vieja no impide guardar nueva', async () => {
    (cloudinary.uploader.destroy as jest.Mock).mockRejectedValue(
      Error('borrado'),
    );
    db.queue('usuario', ok({ foto_perfil_url: custom }), ok());
    expect(await s.updateProfilePhoto(7, file)).toEqual({
      foto_perfil_url: 'https://qa.test/nueva.jpg',
    });
  });
  test('fallo DB al guardar foto se informa', async () => {
    db.queue('usuario', ok({ foto_perfil_url: null }), fail('persistencia'));
    await expect(s.updateProfilePhoto(7, file)).rejects.toThrow('persistencia');
  });
  test.each([true, false])(
    'eliminar foto con proveedor disponible=%s restaura predeterminada',
    async (available) => {
      if (!available)
        (cloudinary.uploader.destroy as jest.Mock).mockRejectedValue(
          Error('proveedor'),
        );
      db.queue('usuario', ok({ foto_perfil_url: custom }), ok());
      expect(await s.deleteProfilePhoto(7)).toMatchObject({
        foto_perfil_url: 'qa-placeholder',
      });
      expect(cloudinary.uploader.destroy).toHaveBeenCalledWith(
        'trifobet/avatars/old',
      );
      expect(writes(db, 'usuario')).toEqual([
        { foto_perfil_url: 'qa-placeholder' },
      ]);
    },
  );
  test('error restaurando foto predeterminada se informa', async () => {
    db.queue('usuario', ok({ foto_perfil_url: custom }), fail('restauración'));
    await expect(s.deleteProfilePhoto(7)).rejects.toThrow('restauración');
  });
  test('actualización mapea campos de identidad válidos', async () => {
    jest.spyOn(s, 'getProfile').mockResolvedValue({ verificado: false } as any);
    db.queue('usuario', ok());
    await s.updateProfile(7, {
      nombre: 'Ana',
      apellido1: 'Perez',
      apellido2: 'Lopez',
      correo: 'qa@example.test',
      telefono: '+59176543210',
      paisCodigo: 'BO',
      ci: '1234567',
      fechaNacimiento: '1995-06-15',
    });
    expect(writes(db, 'usuario')).toEqual([
      {
        nombre: 'Ana',
        apellido1: 'Perez',
        apellido2: 'Lopez',
        correo: 'qa@example.test',
        telefono: '+59176543210',
        pais_codigo: 'BO',
        ci: '1234567',
        fecha_nacimiento: '1995-06-15',
      },
    ]);
    expect(s.getProfile).toHaveBeenCalledTimes(2);
  });
  test('error guardando perfil no devuelve éxito', async () => {
    jest.spyOn(s, 'getProfile').mockResolvedValue({ verificado: false } as any);
    db.queue('usuario', fail('perfil'));
    await expect(s.updateProfile(7, { nombre: 'Ana' })).rejects.toThrow(
      'perfil',
    );
    expect(s.getProfile).toHaveBeenCalledTimes(1);
  });
});
