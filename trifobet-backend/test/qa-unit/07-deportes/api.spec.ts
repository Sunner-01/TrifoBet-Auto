import axios from 'axios';
import { FootballApiService } from '../../../src/deportes/football-api.service';
import { config } from '../helpers';
jest.mock('axios', () => ({ __esModule: true, default: { get: jest.fn() } }));
describe('Deportes / adaptador API con proveedor simulado', () => {
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
  it('[UNI-142] consulta fecha exacta usando cabecera de API', async () => {
    (axios.get as jest.Mock).mockResolvedValue({
      data: { response: [{ id: 1 }] },
    });
    expect(
      await new FootballApiService(config).fetchFixturesByDate('2026-12-01'),
    ).toEqual([{ id: 1 }]);
    expect(axios.get).toHaveBeenCalledWith(
      'https://v3.football.api-sports.io/fixtures',
      expect.objectContaining({
        params: { date: '2026-12-01' },
        headers: expect.objectContaining({
          'x-rapidapi-key': 'qa-placeholder',
        }),
      }),
    );
  });
  it('[UNI-143] respuesta sin partidos retorna lista vacía', async () => {
    (axios.get as jest.Mock).mockResolvedValue({ data: {} });
    expect(
      await new FootballApiService(config).fetchFixturesByDate('2026-12-01'),
    ).toEqual([]);
  });
  it('[UNI-144] caída del proveedor no propaga datos inexistentes', async () => {
    (axios.get as jest.Mock).mockRejectedValue(new Error('timeout'));
    expect(
      await new FootballApiService(config).fetchFixturesByDate('2026-12-01'),
    ).toEqual([]);
  });
});
