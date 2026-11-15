# HopFlow — Mini ERP Cervejeiro

Mini ERP para cervejaria caseira, sem modulo fiscal, com foco em estoque, receitas, brassagens simples, custo real e dashboard.

## Status

- Escopo aprovado.
- Fase 2 concluida.
- Supabase criado.
- Banco inicial executado no Supabase.
- Fase atual: Fase 9 - Custos, dashboard e relatórios.
- Fase 10 em andamento: finalização e preparação do MVP para publicação.
- Fase 11 em andamento: experiência móvel e instalação como PWA.
- Módulo de notas de entrada: Fase 5 concluída (histórico, auditoria e estorno transacional).
- Auth por email e senha configurado com sessões SSR e rotas protegidas.
- Painel inicial autenticado lendo estoque e brassagens do Supabase.

## Documentos principais

- `outputs/mini_erp_escopo/mini_erp_escopo_cervejaria_fase3.xlsx`: escopo aprovado e acompanhamento por fases atualizado.
- `docs/fase-1-arquitetura.md`: decisoes iniciais de arquitetura, stack, ambientes e padrao de implementacao.
- `docs/fase-2-modelo-dados.md`: modelo de dados inicial e regras de estoque/custo.
- `docs/fase-3-base-sistema.md`: status da base web e proximos passos da Fase 3.
- `docs/fase-7-receitas.md`: cadastro de receitas, versões e composição de insumos.
- `docs/fase-8-brassagem.md`: abertura, acompanhamento e finalização de brassagens.
- `docs/fase-9-custos-dashboard.md`: indicadores, custos reais e relatórios operacionais.
- `docs/fase-10-finalizacao-mvp.md`: checklist de segurança, performance e publicação.
- `docs/fase-11-pwa-mobile.md`: instalação no celular e experiência móvel.
- `docs/fase-1-notas-entrada.md`: modelo de dados e regras do módulo de notas de entrada.
- `docs/fase-2-notas-entrada.md`: importação, validação e armazenamento privado do XML da NF-e.
- `docs/fase-3-notas-entrada.md`: conferência do fornecedor, itens e unidades da NF-e.
- `docs/fase-4-notas-entrada.md`: confirmação da nota, criação dos lotes e entrada no estoque.
- `docs/fase-5-notas-entrada.md`: histórico, rastreabilidade e estorno seguro de entradas confirmadas.
- `docs/supabase-conexao.md`: passo a passo para executar e validar o banco no Supabase.
- `database/migrations/001_initial_schema.sql`: primeira versao do schema PostgreSQL.
- `database/migrations/002_supabase_advisor_fixes.sql`: ajustes recomendados pelo Supabase Advisor.
- `database/migrations/008_imagens_itens.sql`: coluna de imagem dos itens e bucket do catálogo no Storage.
- `database/migrations/009_fase8_brassagem_backfill.sql`: prepara consumos de brassagens demonstrativas antigas.
- `database/seed/001_seed_demo.sql`: dados de exemplo para validar o modelo.
- `database/verification/001_check_schema.sql`: consultas para validar se o schema e o seed foram criados corretamente.
- `supabase/migrations/20261111135949_notas_entrada_fase1.sql`: tabelas, vínculos, validações e RLS das notas de entrada.
- `supabase/migrations/20261115134949_confirmar_notas_entrada_fase4.sql`: confirmação transacional, idempotência, lotes e movimentos de compra.
- `supabase/migrations/20261115145117_reverter_notas_entrada_fase5.sql`: estorno transacional, auditoria e proteção contra saldo negativo.
- `supabase/migrations/20261111160000_notas_entrada_fase2.sql`: bucket privado e proteção contra XML duplicado.

## Como rodar localmente

1. Instalar as dependencias:

```bash
pnpm install
```

2. Criar o arquivo `.env.local` com as variaveis do Supabase:

```text
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

3. Rodar o app:

```bash
pnpm dev
```

O arquivo `.env.local` nao deve ser enviado ao GitHub.

### Integração com Brewfather

Para habilitar a importação de insumos, gere uma API key do Brewfather com
`inventory.read` e adicione ao `.env.local` (somente servidor):

```text
BREWFATHER_USER_ID=
BREWFATHER_API_KEY=
```

Depois, acesse **Cadastros → Brewfather**. O fluxo mostra uma prévia,
identifica duplicidades e permite escolher se o saldo atual será importado.
Veja detalhes em `docs/fase-12-integracao-brewfather.md`.

## Autenticacao

- `/login` permite entrar ou criar uma conta com email e senha.
- `/` e as demais rotas do app exigem uma sessão válida.
- O Proxy renova os cookies de autenticação e valida o JWT com `getClaims()`.
- `POST /auth/signout` encerra a sessão e retorna ao login.
- A home autenticada consulta `vw_saldos_estoque` e `brassagens`.

Se a confirmação de email estiver habilitada no Supabase, o usuário precisa
confirmar o cadastro antes do primeiro acesso. O link retorna para
`/auth/confirm`, que troca o código PKCE por uma sessão SSR.

## Repositorio

Repositorio GitHub: https://github.com/jmolinas86/mini-erp-cervejaria

## Regras do projeto

- Nao subir arquivos `.env` nem chaves do Supabase.
- Usar `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` no navegador.
- Nao usar `service_role` ou `secret key` no frontend.
- Comecar pelo MVP aprovado na planilha.
- Manter vendas e modulo fiscal fora do primeiro ciclo.
- Priorizar uso no celular para operacoes de estoque e brassagem.
