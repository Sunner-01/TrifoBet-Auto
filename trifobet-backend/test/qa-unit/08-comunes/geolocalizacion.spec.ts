import { createClient } from '@supabase/supabase-js';
import { config, database, ok, fail, writes } from '../helpers';
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

import { GeolocalizacionService } from '../../../src/geolocalizacion/geolocalizacion.service';
describe('Geolocalización / algoritmo y fallos', () => {
  let db: any, s: GeolocalizacionService;
  beforeEach(() => {
    db = database();
    (createClient as jest.Mock).mockReturnValue(db);
    s = new GeolocalizacionService(config);
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  const poligono = [
    { lat: 0, lng: 0 },
    { lat: 0, lng: 10 },
    { lat: 10, lng: 10 },
    { lat: 10, lng: 0 },
  ];
  test.each([
    [5, 5, true],
    [15, 5, false],
    [5, -5, false],
    [NaN, 5, false],
  ])(
    '[UNI-105] punto %s,%s en polígono controlado → %s',
    async (lat, lng, expected) => {
      db.queue('zonas_permitidas', ok({ poligono }));
      expect(
        await s.verificarDentroDeBolivia(lat as number, lng as number),
      ).toBe(expected);
    },
  );
  test.each([ok(null), fail(), ok({ poligono: null }), ok({ poligono: [] })])(
    '[UNI-106] falla de zona deniega autorización %#',
    async (response) => {
      db.queue('zonas_permitidas', response);
      expect(await s.verificarDentroDeBolivia(5, 5)).toBe(false);
    },
  );
});
