import jwt from 'jsonwebtoken';
import { getJwtSecret, signSessionToken, verifySessionToken } from './jwt';

describe('JWT de sessão', () => {
  const previousSecret = process.env.JWT_SECRET;

  beforeAll(() => {
    process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef';
  });

  afterAll(() => {
    if (previousSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = previousSecret;
    }
  });

  it('assina e valida usuário e sessão', () => {
    const token = signSessionToken('user-1', 'session-1');

    expect(verifySessionToken(token)).toEqual({
      userId: 'user-1',
      sessionId: 'session-1',
    });
  });

  it('rejeita token adulterado', () => {
    const token = signSessionToken('user-1', 'session-1');
    const tampered = `${token.slice(0, -1)}${token.endsWith('a') ? 'b' : 'a'}`;

    expect(() => verifySessionToken(tampered)).toThrow();
  });

  it('rejeita emissor ou audiência diferentes', () => {
    const token = jwt.sign({ userId: 'user-1' }, getJwtSecret(), {
      algorithm: 'HS256',
      issuer: 'outro-emissor',
      audience: 'lista-compras-web',
      subject: 'user-1',
      jwtid: 'session-1',
    });

    expect(() => verifySessionToken(token)).toThrow();
  });

  it('exige segredo com pelo menos 32 bytes', () => {
    process.env.JWT_SECRET = 'curto';

    expect(() => getJwtSecret()).toThrow();

    process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef';
  });
});
