import request from 'supertest';
import { testApp } from '../helpers/test-app';
jest.mock('@supabase/supabase-js');

const routes = [
  '/auth/me', '/perfil/me', '/apuestas-deportivas/historial', '/apuestas-deportivas/estadisticas/resumen', '/apuestas-deportivas/1',
  '/casino-favoritos/me', '/juegos-casino/historial/me', '/recargas/mis-solicitudes', '/recargas/admin', '/recargas/admin/estadisticas',
  '/recargas/admin/notificaciones', '/retiros/cuenta/mis-cuentas', '/retiros/admin/cuentas', '/retiros/admin/solicitudes',
  '/soporte/mis-tickets', '/soporte/ticket/1/mensajes', '/soporte/admin/tickets',
  '/reportes/financieros/cashflow', '/reportes/financieros/ggr', '/reportes/financieros/depositos-metodo', '/reportes/financieros/retiros',
  '/reportes/jugadores/kardex/1', '/reportes/jugadores/top', '/reportes/jugadores/registros', '/reportes/deportes/historial',
  '/reportes/casino/rentabilidad', '/reportes/soporte/eficiencia',
];
describe('Humo: disponibilidad y protección de rutas esenciales', () => {
  let ctx: Awaited<ReturnType<typeof testApp>>;
  beforeAll(async () => { ctx = await testApp(); });
  afterAll(async () => { await ctx.app.close(); });
  test.each(routes)('GET %s existe y exige autenticación', async (route) => {
    await request(ctx.server).get(route).expect(401);
  });
  it('sirve el catálogo de países', async () => {
    ctx.db._setThenResult([{ codigo: 'BO', nombre_es: 'Bolivia' }]);
    const r = await request(ctx.server).get('/pais').expect(200);
    expect(r.body[0].codigo).toBe('BO');
  });
  it('rechaza un registro vacío con error controlado', async () => {
    await request(ctx.server).post('/auth/register').send({}).expect(400);
  });
  it('responde 404 cuando no existe la ruta', async () => {
    await request(ctx.server).get('/ruta-qa-inexistente').expect(404);
  });
});
