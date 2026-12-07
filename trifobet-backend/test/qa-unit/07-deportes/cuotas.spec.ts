import { CuotasGeneratorService } from '../../../src/deportes/cuotas-generator.service';
describe('Deportes / cuotas', () => {
  test.each([0, 0.5, 0.999999])(
    '[UNI-074] RNG=%s produce cuotas finitas y ≥1.01',
    (rng) => {
      jest.spyOn(Math, 'random').mockReturnValue(rng);
      const result = new CuotasGeneratorService().generarCuotasProfesionales(
        {},
      );
      const numbers: any[] = [];
      const walk = (o: any) =>
        Object.values(o).forEach((v) =>
          typeof v === 'object' ? walk(v) : numbers.push(v),
        );
      walk(result);
      expect(numbers.length).toBeGreaterThan(20);
      for (const n of numbers) {
        expect(Number.isFinite(n)).toBe(true);
        expect(n).toBeGreaterThanOrEqual(1.01);
      }
    },
  );
  it('[UNI-075] RNG fijo hace reproducible 1X2', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.5);
    const r = new CuotasGeneratorService().generarCuotasProfesionales({});
    expect(r.main['1X2']).toEqual({ '1': 1.89, X: 3.77, '2': 3.77 });
  });
});
