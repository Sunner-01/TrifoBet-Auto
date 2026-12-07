import request from 'supertest';
import { testApp } from '../helpers/test-app';
jest.mock('@supabase/supabase-js');

const valid = { nombre: 'Ana', apellido1: 'Perez', ci: '1234567', fechaNacimiento: '1990-01-01', nombreUsuario: 'ana_qa', correo: 'ana@example.test', contrasena: 'Clave123!', telefono: '+59171234567' };
const cases: [string, string, unknown][] = [
  ['nombre vacío', 'nombre', ''], ['nombre corto', 'nombre', 'A'], ['nombre numérico', 'nombre', 'Ana1'], ['nombre como objeto', 'nombre', {}],
  ['apellido vacío', 'apellido1', ''], ['apellido corto', 'apellido1', 'P'], ['apellido numérico', 'apellido1', 'P3rez'], ['apellido como arreglo', 'apellido1', []],
  ['CI vacío', 'ci', ''], ['CI corto', 'ci', '1234'], ['CI con letras', 'ci', 'abc123'], ['CI numérico', 'ci', 1234567],
  ['menor de edad', 'fechaNacimiento', '2020-01-01'], ['fecha inválida', 'fechaNacimiento', 'incorrecta'], ['fecha futura', 'fechaNacimiento', '2099-01-01'],
  ['usuario corto', 'nombreUsuario', 'abc'], ['usuario largo', 'nombreUsuario', 'a'.repeat(21)], ['usuario con espacios', 'nombreUsuario', 'ana qa'], ['usuario con símbolo', 'nombreUsuario', 'ana@qa'],
  ['correo vacío', 'correo', ''], ['correo sin arroba', 'correo', 'anatest'], ['correo sin dominio', 'correo', 'ana@'], ['correo numérico', 'correo', 123],
  ['clave corta', 'contrasena', 'Aa1'], ['clave sin mayúscula', 'contrasena', 'abc12345'], ['clave sin minúscula', 'contrasena', 'ABC12345'], ['clave larga', 'contrasena', 'Aa1'.repeat(20)],
  ['teléfono sin prefijo', 'telefono', '71234567'], ['teléfono corto', 'telefono', '+5917123'], ['teléfono fijo', 'telefono', '+59121234567'],
];
describe('Funcionales: reglas del registro por HTTP', () => {
  let ctx: Awaited<ReturnType<typeof testApp>>;
  beforeAll(async () => { ctx = await testApp(); });
  afterAll(async () => { await ctx.app.close(); });
  test.each(cases)('%s', async (_title, field, value) => {
    const result = await request(ctx.server).post('/auth/register').send({ ...valid, [field]: value });
    expect(result.status).toBe(400);
    expect(result.body.message).toEqual(expect.any(Array));
    expect(result.body).not.toHaveProperty('token');
  });
});
