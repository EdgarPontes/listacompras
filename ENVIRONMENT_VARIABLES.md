# Variáveis de Ambiente

Este documento descreve as variáveis de ambiente usadas no projeto e como configurá-las.

## Arquivos de ambiente

| Arquivo | Uso |
| --- | --- |
| `backend/.env` | Configuração do backend |
| `frontend/.env.local` | Configuração do frontend |
| `.env.example` | Template com todas as variáveis |

Os arquivos `.env` e `.env.local` são ignorados pelo Git. Nunca versione credenciais reais.

## Backend (`backend/.env`)

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `DATABASE_URL` | Sim | String de conexão do PostgreSQL |
| `JWT_SECRET` | Sim | Chave usada para assinar os tokens JWT (mínimo 32 bytes) |
| `JWT_ISSUER` | Não | Emissor esperado no JWT (padrão `lista-compras-api`) |
| `JWT_AUDIENCE` | Não | Audiência esperada no JWT (padrão `lista-compras-web`) |
| `PORT` | Não | Porta do servidor (padrão `3001`) |
| `CORS_ORIGINS` | Não | Origens permitidas para CORS, separadas por vírgula, sem `*` (padrão `http://localhost:3000`) |
| `TRUST_PROXY` | Não | Proxies confiáveis para `X-Forwarded-For` (padrão `loopback, linklocal, uniquelocal`) |

### `DATABASE_URL`

- Desenvolvimento: `postgresql://user:password@localhost:5432/smart_shopping_list?schema=public`
- Produção: use credenciais seguras e conexão SSL, ex.:
  `postgresql://user:pass@host:5432/db?sslmode=require`

### `JWT_SECRET`

Use uma string aleatória com pelo menos 32 bytes. O backend encerra a
inicialização se a chave for menor. Gere com:

```bash
openssl rand -hex 32
# ou
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

> O backend encerra a inicialização se `JWT_SECRET` estiver ausente ou ainda for o valor de exemplo.

### `CORS_ORIGINS`

Lista de origens autorizadas a chamar a API diretamente. O valor `*` é rejeitado
e somente as origens exatas são aceitas. O frontend normalmente usa o proxy
interno do Next.js (`/api/forward`), então em desenvolvimento o padrão já funciona.

Em produção, inclua o domínio do frontend:

```env
CORS_ORIGINS=https://app.seudominio.com
```

### `TRUST_PROXY`

O padrão confia em `X-Forwarded-For` apenas quando a conexão vem de loopback ou
de uma rede privada, como o container do Next.js. Isso permite rate limiting por
IP real sem aceitar cabeçalhos falsificados de clientes públicos. Use `false`
para desabilitar ou informe os IPs/redes dos seus proxies.

O proxy público (Traefik, Nginx etc.) deve **substituir** o cabeçalho
`X-Forwarded-For` recebido do cliente pelo IP real, e não apenas anexá-lo. O
backend nunca deve ser publicado diretamente na internet.

## Frontend (`frontend/.env.local`)

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `BACKEND_URL` | Sim | URL base do backend, usada apenas no servidor |

```env
BACKEND_URL=http://localhost:3001
```

> `NEXT_PUBLIC_BACKEND_URL` ainda é aceita por compatibilidade, mas não é
> recomendada. A precedência é `BACKEND_URL` → `NEXT_PUBLIC_BACKEND_URL` →
> `http://localhost:3001`.

## Configuração automatizada

```bash
npm run setup
```

O script `scripts/setup-env.js`:

- orienta a configuração passo a passo;
- gera automaticamente um `JWT_SECRET` seguro;
- configura permissões restritas no arquivo do backend;
- cria `frontend/.env.local`.

## Configuração manual

```bash
cp .env.example backend/.env
# edite backend/.env com seus dados

cat > frontend/.env.local <<'EOF'
BACKEND_URL=http://localhost:3001
EOF
chmod 600 frontend/.env.local
```

## Deploy

- Configure as variáveis no painel do serviço de hospedagem (Railway, Render, Vercel, etc.).
- Nunca faça commit de arquivos `.env` com dados reais.
- Use `JWT_SECRET` diferente por ambiente, com pelo menos 32 bytes.
- Use conexão SSL no banco de produção.
- Defina `CORS_ORIGINS` com os domínios de produção.
- Não publique o backend diretamente; mantenha-o em rede privada atrás do frontend/proxy.
- Garanta que o proxy substitua `X-Forwarded-For`.
- Use Node.js 24 LTS ou outra versão ainda suportada.

## Troubleshooting

| Problema | Verificação |
| --- | --- |
| `Connection refused` | `BACKEND_URL` correto e backend rodando |
| `Authentication failed` | `JWT_SECRET` consistente; token/sessão não expirados |
| `Database connection failed` | `DATABASE_URL` válida e banco acessível |
| `CORS` bloqueando | Origem exata incluída em `CORS_ORIGINS` |
| `JWT_SECRET deve ter pelo menos 32 bytes` | Gere uma chave com `openssl rand -hex 32` |
