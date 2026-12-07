import { ApuestasCuponesService } from '../../../src/apuestas-deportivas/services/apuestas-cupones.service';
import * as fs from 'fs';
jest.mock('fs', () => ({
  ...jest.requireActual('fs'),
  existsSync: jest.fn(() => true),
  readFileSync: jest.fn(),
  writeFileSync: jest.fn(),
  mkdirSync: jest.fn(),
}));
describe('Apuestas / cupones compartidos con archivos simulados', () => {
  let s: ApuestasCuponesService;
  beforeEach(() => {
    s = new ApuestasCuponesService();
    (fs.readFileSync as jest.Mock).mockReturnValue('{}');
  });
  it('[UNI-172] cupón vacío no escribe archivo', async () => {
    await expect(s.compartirCupon([])).rejects.toThrow('al menos una');
    expect(fs.writeFileSync).not.toHaveBeenCalled();
  });
  it('[UNI-173] compartir conserva selecciones y cupones anteriores', async () => {
    (fs.readFileSync as jest.Mock).mockReturnValue(
      '{"ANTERIOR":{"selecciones":[1]}}',
    );
    const selections = [{ eventoId: 1, cuota: 2 }];
    const result = await s.compartirCupon(selections);
    expect(result.codigo).toMatch(/^[A-F0-9]{6}$/);
    const saved = JSON.parse((fs.writeFileSync as jest.Mock).mock.calls[0][1]);
    expect(saved.ANTERIOR).toEqual({ selecciones: [1] });
    expect(saved[result.codigo].selecciones).toEqual(selections);
  });
  it('[UNI-174] recuperar código ignora mayúsculas/minúsculas', async () => {
    (fs.readFileSync as jest.Mock).mockReturnValue(
      '{"ABC123":{"selecciones":[{"eventoId":1}]}}',
    );
    expect(await s.obtenerCupon('abc123')).toEqual([{ eventoId: 1 }]);
  });
  test.each(['', 'desconocido'])(
    '[UNI-175] código vacío o inexistente %s falla',
    async (code) => {
      await expect(s.obtenerCupon(code)).rejects.toThrow();
    },
  );
  it('[UNI-176] archivo corrupto produce error controlado', async () => {
    (fs.readFileSync as jest.Mock).mockReturnValue('NO JSON');
    await expect(s.obtenerCupon('ABC123')).rejects.toThrow('Error al cargar');
  });
});
