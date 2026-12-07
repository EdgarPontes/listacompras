import { Router } from 'express';
import { NfceParserService } from '../services/nfceParserService';
import { BadRequestError } from '../errors';
import { optionalString } from '../utils/validation';
import { authMiddleware, AuthRequest } from '../middleware/authMiddleware';
import { rateLimit } from '../middleware/rateLimit';

const router = Router();
const parser = new NfceParserService();

const MAX_HTML_BYTES = 1_000_000;
const nfceLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Muitas importações de cupom. Aguarde alguns minutos.',
  keyGenerator: req => `nfce:${(req as AuthRequest).userId ?? req.ip ?? 'unknown'}`,
});

router.use(authMiddleware, nfceLimiter);

// POST /api/nfce/parse-nfce
// Body: { html?: string, url?: string }
router.post('/parse-nfce', async (req, res) => {
  const html = optionalString(req.body?.html, 'html', { max: 5_000_000 });
  const url = optionalString(req.body?.url, 'url', { max: 2_048 });

  if (!html && !url) {
    throw new BadRequestError('Envie "html" ou "url" no corpo da requisição.');
  }

  if (html && Buffer.byteLength(html, 'utf8') > MAX_HTML_BYTES) {
    throw new BadRequestError('HTML muito grande (limite de 1 MB).');
  }

  const result = html
    ? await parser.parseFromHtml(html)
    : await parser.parseFromUrl(url!);

  // Validação básica de aceite dos campos numéricos.
  const numericOk =
    Array.isArray(result.produtos) &&
    result.produtos.every(
      produto =>
        (produto.quantidade == null || typeof produto.quantidade === 'number') &&
        (produto.valor_unitario == null || typeof produto.valor_unitario === 'number') &&
        (produto.valor_total == null || typeof produto.valor_total === 'number')
    );

  if (!numericOk) {
    return res.status(422).json({
      error: 'Falha na conversão numérica de um ou mais produtos.',
    });
  }

  return res.json(result);
});

export default router;
