import request from 'supertest';
import { testApp } from '../helpers/test-app';
jest.mock('@supabase/supabase-js');
jest.mock('bcrypt', () => ({ compare: jest.fn().mockResolvedValue(true), hash: jest.fn() }));

describe('E2E HTTP: iniciar sesión y usar el JWT emitido', () => {
  let ctx: Awaited<ReturnType<typeof testApp>>;
  beforeAll(async () => { ctx = await testApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const personas = [
    ['usuario normal', { id: 21, nombre_usuario: 'ana', saldo: 0 }],
    ['usuario con saldo decimal', { id: 22, nombre_usuario: 'luis', saldo: '25.50' }],
    ['usuario verificado', { id: 23, nombre_usuario: 'rosa', verificado: true }],
    ['usuario con apellido compuesto', { id: 24, nombre_usuario: 'omar', apellido1: 'De la Cruz' }],
    ['usuario con foto', { id: 25, nombre_usuario: 'maria', foto_perfil_url: 'https://example.test/avatar.png' }],
  ] as const;
  for (const field of ['nombreUsuario', 'correo']) {
    test.each(personas)(`acceso por ${field}: %s y consulta de sesión`, async (_label, user) => {
      ctx.db._setSingleResult({ ...user, habilitado: true, correo: 'qa@example.test', contrasena_hash: 'hash-simulado' });
      const login = await request(ctx.server).post('/auth/login').send({ [field]: field === 'correo' ? 'qa@example.test' : user.nombre_usuario, contrasena: 'Test123!' }).expect(200);
      expect(login.body.access_token).toEqual(expect.any(String));
      expect(login.body.usuario.id_usuario).toBe(user.id);
      expect(login.body.usuario).not.toHaveProperty('contrasena_hash');
      const session = await request(ctx.server).get('/auth/me').set('Authorization', `Bearer ${login.body.access_token}`).expect(200);
      expect(session.body.userId).toBe(user.id);
      expect(session.body.nombre_usuario).toBe(user.nombre_usuario);
    });
  }
});
