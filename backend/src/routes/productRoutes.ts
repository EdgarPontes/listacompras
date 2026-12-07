import { Router } from 'express';

import { authMiddleware, AuthRequest } from '../middleware/authMiddleware';
import { rateLimit } from '../middleware/rateLimit';
import { AppError, UnprocessableEntityError } from '../errors';
import { requireString } from '../utils/validation';

const router = Router();

const EAN_PICTURES_BASE = 'https://www.eanpictures.com.br:9000/api/desc';
const MAX_RESPONSE_BYTES = 1_000_000;
const productLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  message: 'Muitas consultas de produto. Aguarde alguns minutos.',
  keyGenerator: req => `product:${(req as AuthRequest).userId ?? req.ip ?? 'unknown'}`,
});

router.use(authMiddleware, productLimiter);

async function readLimitedBody(response: Response): Promise<string> {
  if (!response.body) return '';

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new AppError('Resposta do catálogo muito grande.', 502);
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder().decode(body);
}

// GET /api/products/barcode/:barcode
// Consulta os dados de um produto a partir do código de barras (EAN).
router.get('/barcode/:barcode', async (req, res) => {
  const barcode = requireString(req.params.barcode, 'barcode', { min: 6, max: 20 });

  if (!/^\d{6,20}$/.test(barcode)) {
    throw new UnprocessableEntityError('O código de barras deve conter apenas números.');
  }

  try {
    const response = await fetch(`${EAN_PICTURES_BASE}/${encodeURIComponent(barcode)}`, {
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      return res.status(502).json({ error: 'Não foi possível consultar os dados do produto.' });
    }

    const text = await readLimitedBody(response);
    return res.json(JSON.parse(text));
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Falha ao consultar eanpictures:', (error as Error).message);
    return res.status(502).json({ error: 'Não foi possível consultar os dados do produto.' });
  }
});

export default router;
