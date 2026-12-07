# Política de segurança

## Versões suportadas

A versão em `main` recebe correções de segurança. O projeto requer Node.js
22.12+ e recomenda Node.js 24 LTS.

## Como reportar

Não abra uma issue pública para vulnerabilidades. Envie ao mantenedor do
repositório um relato privado contendo:

- versão/commit afetado;
- passos de reprodução;
- impacto;
- sugestão de correção, se houver.

Não inclua segredos, dados pessoais ou tokens reais no relato.

## Práticas obrigatórias

- Nunca versione `.env`, chaves, tokens ou credenciais.
- Use `JWT_SECRET` aleatório com pelo menos 32 bytes e diferente por ambiente.
- Publique apenas o frontend; o backend deve permanecer em rede privada.
- Configure `CORS_ORIGINS` com origens exatas, sem `*`.
- Faça o proxy público substituir `X-Forwarded-For`.
- Execute `npm audit`, testes, lint e build antes de publicar.
- Mantenha Node.js, dependências e imagens Docker atualizados.
