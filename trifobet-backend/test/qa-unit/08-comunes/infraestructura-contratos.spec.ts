jest.mock('cloudinary', () => ({ v2: { config: jest.fn() } }));
import { v2 as cloudinary } from 'cloudinary';
import { ConfigService } from '@nestjs/config';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { SocketIOAdapter } from '../../../src/socket-io.adapter';
import { CloudinaryProvider } from '../../../src/config/cloudinary.config';
import { JwtStrategy } from '../../../src/auth/jwt.strategy';
import { Usuario } from '../../../src/auth/entities/usuario.entity';
import { getMetadataArgsStorage } from 'typeorm';
import { BlackjackController } from '../../../src/blackjack/blackjack.controller';
import { PATH_METADATA } from '@nestjs/common/constants';

describe('Infraestructura / contratos de configuración', () => {
  test.each([undefined, { path: '/qa-socket', pingTimeout: 4000 }])(
    'adaptador conserva opciones y configura transportes %#',
    (options) => {
      jest.spyOn(console, 'log').mockImplementation(() => {});
      const server = { id: 'servidor simulado' };
      const parent = jest
        .spyOn(IoAdapter.prototype, 'createIOServer')
        .mockReturnValue(server);
      const adapter = new SocketIOAdapter({} as any);
      expect(adapter.createIOServer(3100, options as any)).toBe(server);
      expect(parent).toHaveBeenCalledWith(3100, {
        ...options,
        cors: { origin: '*', methods: ['GET', 'POST'], credentials: true },
        transports: ['websocket', 'polling'],
      });
    },
  );
  test('proveedor usa configuración inyectada y devuelve cliente', () => {
    const values = {
      CLOUDINARY_CLOUD_NAME: 'qa-cloud',
      CLOUDINARY_API_KEY: 'qa-key',
      CLOUDINARY_API_SECRET: 'qa-secret',
    };
    const config = { get: jest.fn((key) => values[key]) };
    expect(CloudinaryProvider.useFactory(config as any)).toBe(cloudinary);
    expect(cloudinary.config).toHaveBeenCalledWith({
      cloud_name: 'qa-cloud',
      api_key: 'qa-key',
      api_secret: 'qa-secret',
    });
    expect(CloudinaryProvider.inject).toEqual([ConfigService]);
    expect(CloudinaryProvider.provide).toBe('CLOUDINARY');
  });
  test('controlador Blackjack declara su ruta base', () => {
    const controller = new BlackjackController();
    expect(Reflect.getMetadata(PATH_METADATA, controller.constructor)).toBe(
      'blackjack',
    );
  });
});
describe('Autenticación / estrategia JWT', () => {
  let s: JwtStrategy;
  beforeEach(() => {
    s = new JwtStrategy({
      get: jest.fn().mockReturnValue('clave-ficticia-unitaria'),
    } as any);
  });
  test.each(['sub', 'userId', 'id_usuario', 'id'])(
    'mapea identidad %s',
    async (field) => {
      expect(
        await s.validate({
          [field]: 7,
          correo: 'qa@example.test',
          nombre_usuario: 'Ana',
          rol: 3,
        }),
      ).toEqual({
        userId: 7,
        correo: 'qa@example.test',
        nombre_usuario: 'Ana',
        rol: 3,
      });
    },
  );
  test('sub tiene prioridad y username es alternativa', async () => {
    expect(
      await s.validate({
        sub: 7,
        userId: 8,
        id_usuario: 9,
        id: 10,
        username: 'Ana',
        rol: 2,
      }),
    ).toEqual({ userId: 7, correo: undefined, nombre_usuario: 'Ana', rol: 2 });
  });
  test('no inventa identidad ausente', async () => {
    expect(await s.validate({})).toEqual({
      userId: undefined,
      correo: undefined,
      nombre_usuario: undefined,
      rol: undefined,
    });
  });
  test('configura extracción Bearer y verificación de expiración', () => {
    expect(
      (s as any)._jwtFromRequest({
        headers: { authorization: 'Bearer token-qa' },
      }),
    ).toBe('token-qa');
    expect((s as any)._jwtFromRequest({ headers: {} })).toBeNull();
    expect((s as any)._verifOpts.ignoreExpiration).toBe(false);
  });
});
describe('Usuario / contrato de persistencia TypeORM', () => {
  test('mapea tabla, identidad y columnas sensibles', () => {
    const usuario = new Usuario();
    const metadata = getMetadataArgsStorage();
    expect(
      metadata.tables.find((t) => t.target === usuario.constructor)?.name,
    ).toBe('usuario');
    const columns = metadata.columns.filter((c) => c.target === Usuario);
    const col = (name: string) => columns.find((c) => c.propertyName === name)!;
    expect(col('id').options.primary).toBe(true);
    expect(col('nombreUsuario').options).toMatchObject({
      name: 'nombre_usuario',
      unique: true,
    });
    expect(col('correo').options.unique).toBe(true);
    expect(col('contrasenaHash').options.name).toBe('contrasena_hash');
    expect(col('ci').options).toMatchObject({ nullable: true, unique: true });
    expect(col('saldo').options).toMatchObject({
      type: 'decimal',
      precision: 12,
      scale: 2,
      default: 0,
    });
    expect(col('rolId').options).toMatchObject({ name: 'rol_id', default: 2 });
    expect(col('habilitado').options.default).toBe(true);
    expect(col('verificado').options.default).toBe(false);
    expect(col('paisCodigo').options).toMatchObject({
      name: 'pais_codigo',
      length: 2,
      default: 'BO',
    });
    expect(col('fechaNacimiento').options).toMatchObject({
      name: 'fecha_nacimiento',
      type: 'date',
      nullable: true,
    });
    expect(col('fotoPerfilUrl').options).toMatchObject({
      name: 'foto_perfil_url',
      nullable: true,
    });
    expect(col('createdAt').mode).toBe('createDate');
    for (const name of ['nombre', 'apellido1', 'apellido2', 'telefono'])
      expect(col(name).options.nullable).toBe(true);
  });
});
