import { IsAdultConstraint } from '../../../src/common/validators/is-adult.validator';
import { PasswordService } from '../../../src/auth/password.service';
describe('Usuarios / edad y contraseña', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 1, 12));
  });
  test.each([
    ['2008-12-01T12:00:00', true],
    ['2008-12-02T12:00:00', false],
    ['2008-11-30T12:00:00', true],
    ['2027-01-01', false],
    ['1925-12-01', false],
    ['abc', false],
    ['', false],
  ])('[UNI-076] límite de edad %s → %s', (fecha, valid) =>
    expect(new IsAdultConstraint().validate(fecha as string, {} as any)).toBe(
      valid,
    ),
  );
  it('[UNI-077] hash real no guarda texto plano y diferencia contraseñas', async () => {
    jest.useRealTimers();
    const s = new PasswordService();
    const hash = await s.hashPassword('Qa-only-789!');
    expect(hash).not.toBe('Qa-only-789!');
    expect(hash).toMatch(/^\$2[aby]\$10\$/);
    expect(await s.comparePassword('Qa-only-789!', hash)).toBe(true);
    expect(await s.comparePassword('incorrecta', hash)).toBe(false);
  });
  it('[UNI-078] sal aleatoria produce hashes diferentes', async () => {
    jest.useRealTimers();
    const s = new PasswordService();
    expect(await s.hashPassword('qa-test')).not.toBe(
      await s.hashPassword('qa-test'),
    );
  });
});
