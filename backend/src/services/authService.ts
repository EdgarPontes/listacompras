import bcrypt from 'bcrypt';
import { prisma } from '../lib/prisma';
import { ConflictError, UnauthorizedError } from '../errors';
import { signSessionToken } from '../lib/jwt';

// Nunca expor password_hash nas respostas.
const SAFE_USER_SELECT = {
  id: true,
  email: true,
  created_at: true,
} as const;

// Hash válido usado para manter o custo do bcrypt mesmo quando o e-mail não existe.
const DUMMY_PASSWORD_HASH = '$2b$12$9MpiUXrSKC3gNgopQ6D1k.A9iUUbQL4.Lf0xV3S.XOkidAYrfg/v.';
const BCRYPT_COST = 12;
const SESSION_TTL_MS = 60 * 60 * 1000;

export class AuthService {
  async register(email: string, password: string) {
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictError('Já existe uma conta com este e-mail.');
    }

    const password_hash = await bcrypt.hash(password, BCRYPT_COST);

    return prisma.user.create({
      data: { email, password_hash },
      select: SAFE_USER_SELECT,
    });
  }

  async login(email: string, password: string) {
    const user = await prisma.user.findUnique({ where: { email } });

    const passwordMatch = await bcrypt.compare(
      password,
      user?.password_hash ?? DUMMY_PASSWORD_HASH
    );

    // Mensagem e fluxo genéricos para não revelar se o e-mail existe.
    if (!user || !passwordMatch) {
      throw new UnauthorizedError('E-mail ou senha inválidos.');
    }

    await prisma.session.deleteMany({
      where: {
        userId: user.id,
        OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { not: null } }],
      },
    });

    const session = await prisma.session.create({
      data: {
        userId: user.id,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      },
      select: { id: true },
    });

    return {
      user: { id: user.id, email: user.email, created_at: user.created_at },
      token: signSessionToken(user.id, session.id),
    };
  }

  async logout(userId: string, sessionId: string) {
    await prisma.session.deleteMany({ where: { id: sessionId, userId } });
  }

  async getUserByEmail(email: string) {
    return prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true },
    });
  }

  async getUserById(id: string) {
    return prisma.user.findUnique({
      where: { id },
      select: SAFE_USER_SELECT,
    });
  }
}
