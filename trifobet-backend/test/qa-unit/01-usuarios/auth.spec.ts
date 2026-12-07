import { AuthService } from '../../../src/auth/auth.service';
describe('Usuarios / autenticación', () => {
  let s: AuthService, u: any, p: any, j: any, user: any;
  beforeEach(() => {
    user = {
      id: 7,
      nombre_usuario: 'qa',
      correo: 'qa@example.test',
      saldo: '100.50',
      habilitado: true,
      contrasena_hash: 'hash',
      rol_id: 2,
    };
    u = {
      checkUserExists: jest.fn().mockResolvedValue(false),
      createUser: jest.fn().mockResolvedValue(user),
      findByIdentifier: jest.fn().mockResolvedValue({ user, error: null }),
      findById: jest.fn().mockResolvedValue(user),
    };
    p = {
      hashPassword: jest.fn().mockResolvedValue('hash'),
      comparePassword: jest.fn().mockResolvedValue(true),
    };
    j = {
      sign: jest.fn().mockReturnValue('token'),
      verify: jest.fn().mockReturnValue({ sub: 7 }),
    };
    s = new AuthService(j, u, p);
  });
  it('[UNI-001] registro duplicado no crea ni firma', async () => {
    u.checkUserExists.mockResolvedValue(true);
    await expect(s.register({} as any)).rejects.toThrow();
    expect(u.createUser).not.toHaveBeenCalled();
    expect(j.sign).not.toHaveBeenCalled();
  });
  it('[UNI-002] contraseña incorrecta no emite token', async () => {
    p.comparePassword.mockResolvedValue(false);
    await expect(s.login('qa', 'bad')).rejects.toThrow('Credenciales');
    expect(j.sign).not.toHaveBeenCalled();
  });
  it('[UNI-003] login devuelve identidad y saldo sin hash', async () => {
    const r = await s.login('qa', 'pass');
    expect(r.access_token).toBe('token');
    expect(r.usuario.id_usuario).toBe(7);
    expect(r.usuario.saldo).toBe(100.5);
    expect(JSON.stringify(r)).not.toContain('hash');
  });
  it('[UNI-015] registro usa hash y devuelve token', async () => {
    const r = await s.register({
      contrasena: 'Qa1234',
      correo: user.correo,
    } as any);
    expect(p.hashPassword).toHaveBeenCalledWith('Qa1234');
    expect(u.createUser).toHaveBeenCalledWith(expect.anything(), 'hash');
    expect(r.token).toBe('token');
    expect(JSON.stringify(r)).not.toContain('hash');
  });
  it('[UNI-016] usuario inexistente rechaza antes de comparar contraseña', async () => {
    u.findByIdentifier.mockResolvedValue({ user: null, error: null });
    await expect(s.login('x', 'y')).rejects.toThrow();
    expect(p.comparePassword).not.toHaveBeenCalled();
  });
  it('[UNI-017] usuario suspendido no autentica', async () => {
    user.habilitado = false;
    await expect(s.login('qa', 'pass')).rejects.toThrow('suspendida');
    expect(j.sign).not.toHaveBeenCalled();
  });
  it('[UNI-018] fallo de consulta no emite token', async () => {
    u.findByIdentifier.mockResolvedValue({
      user: null,
      error: { message: 'db' },
    });
    await expect(s.login('qa', 'pass')).rejects.toThrow();
    expect(j.sign).not.toHaveBeenCalled();
  });
  it('[UNI-019] token inválido no consulta usuario', async () => {
    j.verify.mockImplementation(() => {
      throw Error('jwt');
    });
    await expect(s.validateToken('bad')).rejects.toThrow('Token inválido');
    expect(u.findById).not.toHaveBeenCalled();
  });
  it('[UNI-020] token válido consulta el sujeto verificado', async () => {
    expect(await s.validateToken('valid')).toBe(user);
    expect(u.findById).toHaveBeenCalledWith(7);
  });
  it('[UNI-021] fallo de alta impide token de registro', async () => {
    u.createUser.mockRejectedValue(Error('db'));
    await expect(s.register({} as any)).rejects.toThrow('db');
    expect(j.sign).not.toHaveBeenCalled();
  });
});
