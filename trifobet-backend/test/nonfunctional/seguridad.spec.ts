import request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import { testApp } from '../helpers/test-app';
jest.mock('@supabase/supabase-js');

describe('No funcionales: seguridad, límites y respuesta concurrente', () => {
  let ctx: Awaited<ReturnType<typeof testApp>>;
  beforeAll(async () => {
    ctx = await testApp();
    // Un servidor compartido evita cierres entre peticiones concurrentes.
    await ctx.app.listen(0, '127.0.0.1');
  });
  afterAll(async () => { await ctx.app.close(); });
  const jwt = new JwtService({ secret: 'test-secret-for-jest' });
  const headers = [
    ['sin cabecera', ''], ['Bearer vacío', 'Bearer '], ['token sin segmentos', 'Bearer texto'], ['segmentos inválidos', 'Bearer a.b.c'],
    ['esquema Basic', 'Basic YTpi'], ['esquema Token', 'Token abc'],
    ['firma ajena', 'Bearer ' + jwt.sign({ sub: 1 }, { secret: 'otra-clave' })],
    ['token vencido', 'Bearer ' + jwt.sign({ sub: 1, exp: 1 })],
    ['token futuro', 'Bearer ' + jwt.sign({ sub: 1, nbf: 4102444800 })],
    ['algoritmo none', 'Bearer eyJhbGciOiJub25lIn0.eyJzdWIiOjF9.'],
  ];
  for (const route of ['/auth/me', '/perfil/me']) {
    test.each(headers)(`${route}: rechaza %s`, async (_label, header) => {
      const r = await request(ctx.server).get(route).set('Authorization', header);
      expect(r.status).toBe(401);
      expect(r.body).not.toHaveProperty('stack');
      expect(JSON.stringify(r.body)).not.toContain('test-secret-for-jest');
    });
  }
  test.each(['/auth/login', '/auth/register', '/geolocalizacion/verificar', '/cupon/compartir', '/recargas/solicitud'])('limita tamaño JSON en %s', async (route) => {
    await request(ctx.server).post(route).send({ payload: 'x'.repeat(150000) }).expect(413);
  });
  test.each(['/retiros/admin/cuentas', '/soporte/mis-tickets', '/recargas/mis-solicitudes', '/casino-favoritos/me', '/apuestas-deportivas/historial'])('atiende diez peticiones concurrentes a %s sin errores 500', async (route) => {
    const start = performance.now();
    const results = await Promise.all(Array.from({ length: 10 }, () => request(ctx.server).get(route)));
    expect(results.map(r => r.status)).toEqual(Array(10).fill(401));
    expect(performance.now() - start).toBeLessThan(10000);
  });
});
