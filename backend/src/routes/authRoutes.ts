import { Router } from 'express';
import { AuthService } from '../services/authService';
import { authMiddleware, AuthRequest } from '../middleware/authMiddleware';
import { rateLimit } from '../middleware/rateLimit';
import { requireString } from '../utils/validation';

const router = Router();
const authService = new AuthService();

const authIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  message: 'Muitas tentativas de autenticação. Aguarde alguns minutos.',
  keyGenerator: req => `ip:${req.ip ?? 'unknown'}`,
});

const loginAccountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Muitas tentativas para esta conta. Aguarde alguns minutos.',
  keyGenerator: req => {
    const email =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return email ? `login:${email}` : `login-ip:${req.ip ?? 'unknown'}`;
  },
  skipSuccessfulRequests: true,
});

const registerIpLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: 'Muitos cadastros deste IP. Aguarde antes de tentar novamente.',
  keyGenerator: req => `register-ip:${req.ip ?? 'unknown'}`,
});

const registerAccountLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: 'Muitos cadastros para este e-mail. Aguarde antes de tentar novamente.',
  keyGenerator: req => {
    const email =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return email ? `register:${email}` : `register-ip-account:${req.ip ?? 'unknown'}`;
  },
});

const userLookupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: 'Muitas consultas de usuário. Aguarde alguns minutos.',
  keyGenerator: req => `user-lookup:${(req as AuthRequest).userId ?? req.ip ?? 'unknown'}`,
});

router.post(
  '/register',
  authIpLimiter,
  registerIpLimiter,
  registerAccountLimiter,
  async (req, res) => {
    const email = requireString(req.body?.email, 'email', { email: true, max: 254 });
    const password = requireString(req.body?.password, 'password', {
      min: 12,
      max: 128,
      maxBytes: 72,
    });

    const user = await authService.register(email, password);
    res.status(201).json(user);
  }
);

router.post('/login', authIpLimiter, loginAccountLimiter, async (req, res) => {
  const email = requireString(req.body?.email, 'email', { email: true, max: 254 });
  // Mantém compatibilidade com contas antigas: o bcrypt compara apenas os
  // primeiros 72 bytes, mas não rejeitamos senhas legadas mais longas no login.
  const password = requireString(req.body?.password, 'password', {
    min: 1,
    max: 128,
  });

  const { user, token } = await authService.login(email, password);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ user, token });
});

// Revoga no servidor a sessão do token atual.
router.post('/logout', authMiddleware, async (req: AuthRequest, res) => {
  await authService.logout(req.userId!, req.sessionId!);
  res.setHeader('Cache-Control', 'no-store');
  return res.sendStatus(204);
});

// Retorna apenas o usuário autenticado. Usado para validar a sessão de fato.
router.get('/me', authMiddleware, async (req: AuthRequest, res) => {
  const user = await authService.getUserById(req.userId!);

  if (!user) {
    return res.status(401).json({ error: 'Sessão inválida.' });
  }

  res.setHeader('Cache-Control', 'no-store');
  return res.json(user);
});

// Busca usada pelo fluxo de compartilhamento. Requer autenticação,
// possui rate limit e retorna apenas dados públicos do usuário.
router.get('/users', authMiddleware, userLookupLimiter, async (req, res) => {
  const email = requireString(req.query.email, 'email', { email: true, max: 254 });
  const user = await authService.getUserByEmail(email);

  if (!user) {
    return res.status(404).json({ error: 'Usuário não encontrado.' });
  }

  return res.json(user);
});

export default router;
