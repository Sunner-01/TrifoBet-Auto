// Se importa el código real del cliente; no se replica su implementación.
import { getGameImage } from '../../../../trifobet-casino (4)/lib/casino-utils';
import {
  getMarketLabel,
  groupBets,
} from '../../../../trifobet-casino (4)/components/bet-slip/utils';
describe('Web cliente / funciones puras', () => {
  it('[UNI-177] imagen configurada tiene prioridad sobre miniatura', () =>
    expect(
      getGameImage({
        nombre: 'Blackjack',
        imagen_url: 'https://example.test/qa.png',
      }),
    ).toBe('https://example.test/qa.png'));
  test.each([
    ['BLACKJACK', '/juegos/Blackjack.png'],
    ['Plinko', '/juegos/Plinko_Game.png'],
    ['Chicken Road', '/juegos/ChickenRoad.png'],
    ['desconocido', '/juegos/Blackjack.png'],
  ])('[UNI-178] imagen local para %s', (nombre, path) =>
    expect(getGameImage({ nombre })).toBe(path),
  );
  test.each([
    ['1x2', 'Resultado Final'],
    ['1X2', 'Resultado Final'],
    ['overunder', 'Total de Goles'],
    ['ambos', 'Ambos Marcan'],
    ['otro', 'otro'],
    ['', 'Mercado'],
  ])('[UNI-179] etiqueta mercado %s', (key, label) =>
    expect(getMarketLabel(key)).toBe(label),
  );
  it('[UNI-180] agrupación conserva selecciones y separa partidos', () => {
    const bets = [
      { id: 1, match: 'A-B' },
      { id: 2, match: 'A-B' },
      { id: 3, league: 'Liga QA' },
    ];
    const original = JSON.stringify(bets);
    expect(groupBets(bets)).toEqual([
      { matchName: 'A-B', id: 1, bets: [bets[0], bets[1]] },
      { matchName: 'Liga QA', id: 3, bets: [bets[2]] },
    ]);
    expect(JSON.stringify(bets)).toBe(original);
    expect(groupBets([])).toEqual([]);
  });
});
