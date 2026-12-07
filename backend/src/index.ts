import express from 'express';
import dotenv from 'dotenv';
import authRoutes from './routes/authRoutes';
import shoppingListRoutes from './routes/shoppingListRoutes';
import listItemRoutes from './routes/listItemRoutes';
import shareRoutes from './routes/shareRoutes';
import nfceRoutes from './routes/nfceRoutes';
import productRoutes from './routes/productRoutes';
import { corsMiddleware } from './middleware/cors';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { csrfProtection, securityHeaders } from './middleware/security';
import { rateLimit } from './middleware/rateLimit';
import { assertJwtConfiguration } from './lib/jwt';

dotenv.config({ quiet: true });

// Validação das variáveis de ambiente obrigatórias
const requiredEnvVars = ['DATABASE_URL', 'JWT_SECRET'];
const missingEnvVars = requiredEnvVars.filter((envVar) => !process.env[envVar]);

if (missingEnvVars.length > 0) {
  console.error('❌ Variáveis de ambiente obrigatórias não configuradas:');
  missingEnvVars.forEach((envVar) => console.error(`   - ${envVar}`));
  console.error('\n📖 Consulte a documentação em ENVIRONMENT_VARIABLES.md');
  process.exit(1);
}

try {
  assertJwtConfiguration();
} catch (error) {
  console.error(`❌ ${(error as Error).message}`);
  console.error('💡 Gere uma nova chave com pelo menos 32 bytes: openssl rand -hex 32');
  process.exit(1);
}

console.log('✅ Variáveis de ambiente validadas com sucesso');

const app = express();

// Confia em X-Forwarded-For apenas quando a conexão vem de redes privadas
// (por exemplo, o container do Next.js). Um cliente público não consegue
// falsificar o próprio IP diretamente.
const trustProxySetting = process.env.TRUST_PROXY ?? 'loopback, linklocal, uniquelocal';
app.set(
  'trust proxy',
  trustProxySetting === 'false'
    ? false
    : /^\d+$/.test(trustProxySetting)
      ? Number(trustProxySetting)
      : trustProxySetting
);
app.disable('x-powered-by');

app.use(securityHeaders);
app.use(express.json({ limit: '1mb', strict: true }));

const allowedOrigins = (process.env.CORS_ORIGINS ?? 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

for (const origin of allowedOrigins) {
  try {
    if (new URL(origin).origin !== origin) throw new Error('origin inválida');
  } catch {
    console.error(`❌ Origem CORS inválida: ${origin}`);
    process.exit(1);
  }
}

app.use(corsMiddleware(allowedOrigins));
app.use(csrfProtection(allowedOrigins));
app.use(
  '/api',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 600,
    message: 'Muitas requisições. Aguarde alguns minutos.',
  })
);

app.get('/', (_req, res) => {
  res.json({ status: 'ok', service: 'lista-compras-api' });
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
// Monta as rotas de itens antes das rotas de listas para evitar
// passar o authMiddleware duas vezes em /api/lists/:listId/items.
app.use('/api/lists/:listId/items', listItemRoutes);
app.use('/api/lists', shoppingListRoutes);
app.use('/api/share', shareRoutes);
app.use('/api/nfce', nfceRoutes);
app.use('/api/products', productRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

const port = Number(process.env.PORT) || 3001;

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('❌ PORT inválida.');
  process.exit(1);
}

const server = app.listen(port, () => {
  console.log(`Backend listening at http://localhost:${port}`);
});

server.requestTimeout = 30_000;
server.headersTimeout = 15_000;
server.keepAliveTimeout = 5_000;
server.maxRequestsPerSocket = 1_000;
