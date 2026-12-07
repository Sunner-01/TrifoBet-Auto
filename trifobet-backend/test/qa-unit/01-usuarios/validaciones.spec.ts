import { validateSync } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { RegisterDto } from '../../../src/auth/dto/register.dto';
import { CrearApuestaDto } from '../../../src/apuestas-deportivas/dto/crear-apuesta.dto';
const valid: any = {
  nombre: 'Ana',
  apellido1: 'Prueba',
  ci: '12345678',
  fechaNacimiento: '1990-01-01',
  nombreUsuario: 'qa_1234',
  correo: 'qa@example.test',
  contrasena: 'Qa1234',
  telefono: '+59170000001',
};
describe('Validación de entradas sin HTTP', () => {
  it('[UNI-022] registro válido', () =>
    expect(validateSync(plainToInstance(RegisterDto, valid))).toHaveLength(0));
  test.each([
    ['nombre', 'A'],
    ['nombre', 'Ana1'],
    ['apellido1', ''],
    ['ci', '12A45'],
    ['ci', '1234'],
    ['nombreUsuario', 'abc'],
    ['nombreUsuario', 'a'.repeat(21)],
    ['nombreUsuario', 'qa space'],
    ['correo', 'invalido'],
    ['contrasena', 'Qa12'],
    ['contrasena', 'a'.repeat(51)],
    ['telefono', '70000001'],
    ['fechaNacimiento', '2020-01-01'],
  ])('[UNI-023] registro rechaza %s=%s', (field, value) => {
    const errors = validateSync(
      plainToInstance(RegisterDto, { ...valid, [field]: value }),
    );
    expect(errors.some((e) => e.property === field)).toBe(true);
  });
  const sel = { eventoId: 1, mercado: 'main.1X2', seleccion: '1', cuota: 2 };
  const bet = { tipo: 'simple', monto: 10, selecciones: [sel] };
  test.each([2, 10000])('[UNI-024] monto límite permitido %s', (monto) =>
    expect(
      validateSync(plainToInstance(CrearApuestaDto, { ...bet, monto })),
    ).toHaveLength(0),
  );
  test.each([0, -1, 1.99, 10000.01, NaN, Infinity])(
    '[UNI-025] monto inválido %s',
    (monto) =>
      expect(
        validateSync(plainToInstance(CrearApuestaDto, { ...bet, monto })).some(
          (e) => e.property === 'monto',
        ),
      ).toBe(true),
  );
  test.each([[[]], [Array.from({ length: 21 }, () => sel)]])(
    '[UNI-026] cardinalidad de selecciones inválida %#',
    (selecciones) =>
      expect(
        validateSync(
          plainToInstance(CrearApuestaDto, { ...bet, selecciones }),
        ).some((e) => e.property === 'selecciones'),
      ).toBe(true),
  );
  test.each([1, 500.01])('[UNI-027] cuota fuera de límites %s', (cuota) =>
    expect(
      validateSync(
        plainToInstance(CrearApuestaDto, {
          ...bet,
          selecciones: [{ ...sel, cuota }],
        }),
      ),
    ).not.toHaveLength(0),
  );
});
