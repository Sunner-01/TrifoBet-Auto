import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { createClient } from '@supabase/supabase-js';
import { AppModule } from '../../src/app.module';
import { createMockSupabaseClient } from '../helpers/supabase.mock';

jest.mock('@supabase/supabase-js');

describe('Humo de arranque y rutas esenciales (BD simulada)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const db = createMockSupabaseClient();
    (createClient as jest.Mock).mockReturnValue(db);
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
    await app.init();
  });
  afterAll(async () => { await app.close(); });
  it('levanta la API y protege la sesión', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);
  });
  it('protege el perfil sin token', async () => {
    await request(app.getHttpServer()).get('/perfil/me').expect(401);
  });
  it('rechaza un inicio de sesión sin credenciales', async () => {
    await request(app.getHttpServer()).post('/auth/login').send({}).expect(400);
  });
  it('responde 404 a una ruta inexistente', async () => {
    await request(app.getHttpServer()).get('/ruta-inexistente-qa').expect(404);
  });
});
