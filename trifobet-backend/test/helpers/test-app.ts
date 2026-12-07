import { Test } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import { createClient } from '@supabase/supabase-js';
import { AppModule } from '../../src/app.module';
import { createMockSupabaseClient } from './supabase.mock';

export async function testApp() {
  const db = createMockSupabaseClient();
  (createClient as jest.Mock).mockReturnValue(db);
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = module.createNestApplication();
  app.useLogger(false);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
  await app.init();
  return { app, db, server: app.getHttpServer() };
}
