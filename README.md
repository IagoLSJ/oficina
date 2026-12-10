# Oficina SaaS

Monorepo npm com aplicações independentes: `apps/api` (NestJS) e `apps/web` (Vue 3). Cada aplicação tem seu próprio manifesto, build e Dockerfile e pode ser publicada separadamente. O pacote `packages/shared` contém definições comuns.

## Requisitos

- Node.js 22 e npm 10+
- Docker com Docker Compose

## Desenvolvimento local

1. Copie `.env.example` para `.env`, configure duas chaves JWT aleatórias com pelo menos 32 caracteres e defina uma senha própria em `SEED_DEMO_PASSWORD` se for criar os dados de demonstração.
2. Execute `npm ci` na raiz (ou `npm install` se estiver alterando dependências).
3. Inicie o PostgreSQL local com `docker compose up -d postgres`.
4. Gere o Prisma Client e aplique a migração inicial: `npm run db:generate -w @oficina/api` e `npm run db:migrate -w @oficina/api`.
5. Para dados de demonstração, ajuste `SEED_DEMO_PASSWORD` no `.env` e rode `npm run db:seed -w @oficina/api`.
6. Inicie a API com `npm run dev:api` e o frontend em outro terminal com `npm run dev:web`.
7. A interface abre em `http://localhost:5173` e a documentação da API em `http://localhost:3000/api/docs`.

O seed cria ou atualiza somente a oficina de demonstração `demo-oficina` e o usuário `dono@oficina.local`, usando a senha definida em `SEED_DEMO_PASSWORD`. O exemplo vem sem senha padrão; não publique credenciais reais.

Para build independente, use `npm run build -w @oficina/api` ou `npm run build -w @oficina/web`. Para publicar em serviços separados, configure cada deployment com o repositório como contexto e selecione `apps/api/Dockerfile` ou `apps/web/Dockerfile`. PostgreSQL, Redis e MinIO são serviços auxiliares; em produção, configure endpoints e credenciais próprios por ambiente.

## Banco de dados

O schema inicial está em `apps/api/prisma/schema.prisma`. Valide-o com `npm run db:validate -w @oficina/api`; crie migrações com `npm run db:migrate -w @oficina/api`.

## Fluxos disponíveis nesta etapa

- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh` e `POST /api/auth/logout`.
- `GET/POST /api/customers`, `PATCH/DELETE /api/customers/:id`, `GET/POST /api/customers/vehicles`.
- `GET/POST /api/catalog/services`, `PATCH /api/catalog/services/:id`, `GET/POST /api/catalog/products` e `POST /api/catalog/products/:id/stock`.
- `GET/POST /api/retail/sales`, `GET/POST /api/retail/purchases` e `GET/POST /api/retail/suppliers` para PDV, compras e fornecedores.
- `GET/POST /api/service-orders`, `PATCH /api/service-orders/:id/status`, criação de links de aprovação e acompanhamento.
- Aprovação pública em `/api/public/quotes/:token` e acompanhamento público em `/api/public/tracking/:token`.
- Gestão inicial de usuários em `GET/POST /api/users`; a oficina do plano Grátis começa limitada a um usuário.
- Caixa em `/api/cash-register/current`, `/open`, `/supply`, `/withdrawal` e `/close`; pagamentos parciais em `/api/service-orders/:id/payments`.
- O PDV aceita leitores de código de barras que enviam os dígitos como teclado e concluem a leitura com Enter. F2 foca o campo e F4 conclui o carrinho.
- O painel inclui telas de vendas, estoque, compras, caixa, equipe e relatórios operacionais.
- Atalho gratuito para preparar mensagem no WhatsApp em `POST /api/service-orders/:id/whatsapp-link`. O endpoint exige consentimento de contato e abre o app para o operador enviar a mensagem.
- O frontend tem manifest e service worker para instalação e cache da interface; os dados da oficina precisam de conexão com a API.

Os acessos aos dados de negócio recebem `tenantId` do token validado e os relacionamentos principais usam chaves compostas por tenant. Tokens públicos são aleatórios e o banco armazena apenas o hash.

Rode os testes com `npm test -w @oficina/api`. Eles cobrem assinatura/validação de tokens, transições de OS e saldo esperado do caixa.

## Próximos itens da Fase 1

Ficam para as próximas partes: upload e exibição de fotos, checklist configurável, contas a pagar/receber, fechamento de comissões, envio Web Push, e-mail SMTP, filas BullMQ, atualizações Socket.io e testes ponta a ponta com PostgreSQL. O deploy ainda requer configurar `WEB_ORIGIN`, `WEB_PUBLIC_URL`, `VITE_API_URL`, `TRUST_PROXY_HOPS` e segredos próprios para o ambiente.
