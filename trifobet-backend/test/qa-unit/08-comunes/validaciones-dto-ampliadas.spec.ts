import { validateSync } from 'class-validator';
import { LoginDto } from '../../../src/auth/dto/login.dto';
import { UpdateProfileDto } from '../../../src/perfil/dto/update-profile.dto';
import { DepositoDto } from '../../../src/transacciones/dto/deposito.dto';
import { RetiroDto } from '../../../src/transacciones/dto/retiro.dto';
import { CrearSolicitudDto } from '../../../src/recargas/dto/crear-solicitud.dto';
import { YapeNotificacionDto } from '../../../src/recargas/dto/yape-notificacion.dto';
import { VerificarUbicacionDto } from '../../../src/geolocalizacion/dto/verificar-ubicacion.dto';

// Ejecuta los decoradores reales; los servicios y la base no intervienen.
const errors = (Dto: new () => any, data: any) =>
  validateSync(Object.assign(new Dto(), data));
const invalid = (
  Dto: new () => any,
  data: any,
  property: string,
  constraint: string,
) => {
  const error = errors(Dto, data).find((e) => e.property === property);
  expect(error?.constraints).toHaveProperty(constraint);
};
describe('Validación DTO / acceso', () => {
  test.each([
    { correo: 'qa@example.test', contrasena: 'ClaveQA123' },
    { nombreUsuario: 'jugador', contrasena: 'ClaveQA123' },
  ])('admite identificador textual %#', (data) =>
    expect(errors(LoginDto, data)).toEqual([]),
  );
  test.each(['nombreUsuario', 'correo', 'contrasena'])(
    'rechaza tipo no textual: %s',
    (field) =>
      invalid(
        LoginDto,
        { correo: 'qa@example.test', contrasena: 'clave', [field]: 123 },
        field,
        'isString',
      ),
  );
  test('contraseña ausente no es válida', () =>
    invalid(LoginDto, { correo: 'qa@example.test' }, 'contrasena', 'isString'));
});
describe('Validación DTO / perfil', () => {
  const valid = {
    nombre: 'Ángela',
    apellido1: 'Quiroga',
    apellido2: '',
    ci: '1234567',
    fechaNacimiento: '1995-06-15',
    correo: 'qa@example.test',
    telefono: '76543210',
    paisCodigo: 'BO',
  };
  test('admite perfil completo con acentos y segundo apellido vacío', () =>
    expect(errors(UpdateProfileDto, valid)).toEqual([]));
  test('admite actualización parcial y sin campos opcionales', () => {
    expect(errors(UpdateProfileDto, { telefono: '61234567' })).toEqual([]);
    expect(errors(UpdateProfileDto, {})).toEqual([]);
  });
  test.each(['nombre', 'apellido1'])(
    '%s valida límites de longitud y caracteres',
    (field) => {
      for (const value of ['Ab', 'A'.repeat(51)])
        invalid(UpdateProfileDto, { [field]: value }, field, 'isLength');
      for (const value of ['Ana123', 'Ana@'])
        invalid(UpdateProfileDto, { [field]: value }, field, 'matches');
      for (const value of ['Ana', 'A'.repeat(50)])
        expect(errors(UpdateProfileDto, { [field]: value })).toEqual([]);
    },
  );
  test.each([
    'nombre',
    'apellido1',
    'apellido2',
    'ci',
    'telefono',
    'paisCodigo',
  ])('%s rechaza objeto', (field) =>
    invalid(UpdateProfileDto, { [field]: {} }, field, 'isString'),
  );
  test('segundo apellido rechaza números', () =>
    invalid(UpdateProfileDto, { apellido2: 'Perez1' }, 'apellido2', 'matches'));
  test.each(['1234', '1'.repeat(16)])('CI fuera de longitud %s', (ci) =>
    invalid(UpdateProfileDto, { ci }, 'ci', 'isLength'),
  );
  test.each(['12345', '1'.repeat(15)])('CI en límite permitido %s', (ci) =>
    expect(errors(UpdateProfileDto, { ci })).toEqual([]),
  );
  test('CI debe ser numérico', () =>
    invalid(UpdateProfileDto, { ci: '12ABC' }, 'ci', 'matches'));
  test('fecha mal formada se rechaza', () =>
    invalid(
      UpdateProfileDto,
      { fechaNacimiento: 'no-es-fecha' },
      'fechaNacimiento',
      'isDateString',
    ));
  test('correo mal formado se rechaza', () =>
    invalid(UpdateProfileDto, { correo: 'sin-arroba' }, 'correo', 'isEmail'));
  test.each(['51234567', '7123456', '712345678', '+59171234567', '7abc4567'])(
    'teléfono inválido %s',
    (telefono) =>
      invalid(UpdateProfileDto, { telefono }, 'telefono', 'matches'),
  );
  test.each(['B', 'BOL'])('país requiere dos caracteres %s', (paisCodigo) =>
    invalid(UpdateProfileDto, { paisCodigo }, 'paisCodigo', 'isLength'),
  );
});
describe.each([
  ['depósito', DepositoDto],
  ['retiro', RetiroDto],
] as const)('Validación DTO / %s', (_name, Dto) => {
  const valid = {
    monto: 0.01,
    entidadFinancieraId: 1,
    metodoPagoId: 2,
    datosPago: { cuenta: '123456' },
  };
  test('importe mínimo válido', () => expect(errors(Dto, valid)).toEqual([]));
  test.each([0, -1, 0.009])('monto inferior al mínimo %s', (monto) =>
    invalid(Dto, { ...valid, monto }, 'monto', 'min'),
  );
  test.each([NaN, Infinity, '10'])('monto no numérico/finito %#', (monto) =>
    invalid(Dto, { ...valid, monto }, 'monto', 'isNumber'),
  );
  test.each(['monto', 'entidadFinancieraId', 'metodoPagoId'])(
    'campo requerido %s',
    (field) => {
      const data: any = { ...valid };
      delete data[field];
      invalid(Dto, data, field, 'isNotEmpty');
    },
  );
  test.each(['entidadFinancieraId', 'metodoPagoId'])(
    'identificador textual %s se rechaza',
    (field) => invalid(Dto, { ...valid, [field]: '1' }, field, 'isNumber'),
  );
  test.each(['texto', []])('datosPago requiere objeto %#', (datosPago) =>
    invalid(Dto, { ...valid, datosPago }, 'datosPago', 'isObject'),
  );
});
describe('Validación DTO / datos específicos de pago', () => {
  test('depósito admite omitir datos opcionales', () =>
    expect(
      errors(DepositoDto, {
        monto: 10,
        entidadFinancieraId: 1,
        metodoPagoId: 2,
      }),
    ).toEqual([]));
  test('número de operación debe ser textual', () =>
    invalid(
      DepositoDto,
      {
        monto: 10,
        entidadFinancieraId: 1,
        metodoPagoId: 2,
        numeroOperacion: 123,
      },
      'numeroOperacion',
      'isString',
    ));
  test('número de operación válido', () =>
    expect(
      errors(DepositoDto, {
        monto: 10,
        entidadFinancieraId: 1,
        metodoPagoId: 2,
        numeroOperacion: 'OP123',
      }),
    ).toEqual([]));
  test('retiro exige datos de pago', () =>
    invalid(
      RetiroDto,
      { monto: 10, entidadFinancieraId: 1, metodoPagoId: 2 },
      'datosPago',
      'isNotEmpty',
    ));
  test('solicitud de recarga admite monto mínimo', () =>
    expect(
      errors(CrearSolicitudDto, { monto: 1, aceptaTitular: true }),
    ).toEqual([]));
  test.each([0, 0.99, -10])('solicitud rechaza monto %s', (monto) =>
    invalid(CrearSolicitudDto, { monto, aceptaTitular: true }, 'monto', 'min'),
  );
  test('solicitud exige importe numérico', () =>
    invalid(
      CrearSolicitudDto,
      { monto: '20', aceptaTitular: true },
      'monto',
      'isNumber',
    ));
  test('solicitud exige titular booleano', () =>
    invalid(
      CrearSolicitudDto,
      { monto: 10, aceptaTitular: 'si' },
      'aceptaTitular',
      'isBoolean',
    ));
  test('solicitud exige campos obligatorios', () => {
    invalid(CrearSolicitudDto, {}, 'monto', 'isNotEmpty');
    invalid(CrearSolicitudDto, {}, 'aceptaTitular', 'isNotEmpty');
  });
});
describe('Validación DTO / notificación y ubicación', () => {
  test('notificación admite texto y metadatos', () =>
    expect(
      errors(YapeNotificacionDto, {
        textoRaw: 'Pago recibido',
        fechaHora: '2026-12-03T12:00:00Z',
        title: 'Yape',
        content: 'Bs 10',
        packageName: 'qa.app',
      }),
    ).toEqual([]));
  test('notificación admite omitir metadatos', () =>
    expect(errors(YapeNotificacionDto, { textoRaw: 'Pago recibido' })).toEqual(
      [],
    ));
  test.each(['textoRaw', 'fechaHora', 'title', 'content', 'packageName'])(
    '%s debe ser textual',
    (field) =>
      invalid(
        YapeNotificacionDto,
        { textoRaw: 'Pago', [field]: 123 },
        field,
        'isString',
      ),
  );
  test.each([undefined, ''])('notificación vacía %#', (textoRaw) =>
    invalid(YapeNotificacionDto, { textoRaw }, 'textoRaw', 'isNotEmpty'),
  );
  test.each([
    [-90, -180],
    [90, 180],
    [-16.5, -68.1],
  ])('coordenadas válidas %s %s', (lat, lng) =>
    expect(errors(VerificarUbicacionDto, { lat, lng })).toEqual([]),
  );
  test.each([
    ['lat', -90.1, 'min'],
    ['lat', 90.1, 'max'],
    ['lng', -180.1, 'min'],
    ['lng', 180.1, 'max'],
  ] as const)('límite de %s: %s', (field, value, constraint) =>
    invalid(
      VerificarUbicacionDto,
      { lat: 0, lng: 0, [field]: value },
      field,
      constraint,
    ),
  );
  test.each(['lat', 'lng'])('%s requiere número finito', (field) => {
    for (const value of ['0', NaN, Infinity, undefined])
      invalid(
        VerificarUbicacionDto,
        { lat: 0, lng: 0, [field]: value },
        field,
        'isNumber',
      );
  });
});
