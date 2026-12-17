# Bahia HealthData

Painel municipal de arboviroses na Bahia. O backend consulta InfoDengue e IBGE; dados ausentes não são tratados como zero. As respostas podem ser revisadas pelas fontes. O mapa IBGE destaca o município selecionado e não representa a incidência estadual.

## Desenvolvimento local

Use Node.js 20 ou superior. Copie `.env.example` para `backend/.env` e preencha `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` com os valores públicos do seu projeto. Nunca coloque a chave `service_role` no frontend. No diretório `backend`, execute `npm ci`, `npm test` e `npm start`; acesse `http://localhost:3333`. O servidor carrega `.env` a partir do diretório de execução.

Os testes HTTP simulam InfoDengue e IBGE e não comprovam a disponibilidade real dessas fontes. Os caches em memória são temporários e independentes em cada instância; não armazenam informações pessoais.

## Banco e autenticação

1. Execute `supabase/diagnostico.sql` no SQL Editor e examine os resultados: RLS, permissões, políticas, restrições, duplicatas, e a função da trigger de perfil. Verifique especialmente se a função `criar_perfil_usuario` tem `search_path` seguro e se sua ACL é apropriada. A migração não altera essa função.
2. Em projetos em que ela ainda não tenha sido aplicada, revise e execute `supabase/migrations/002_personalizacao_usuario.sql`. Ela é transacional, preserva registros e interrompe a execução ao encontrar favoritos duplicados ou constraints de doença que exigem revisão manual. As restrições adicionadas a perfis usam `NOT VALID`: registros antigos não são validados automaticamente, mas novos valores e atualizações devem obedecer às regras. Investigue e corrija dados legados antes de validá-las.
3. Habilite Google no Supabase Auth e configure no Google o callback indicado pelo Supabase. Em Supabase Auth, configure a URL do site e autorize as origens completas de retorno, incluindo a raiz `/`, para cada ambiente local, preview e produção. Configure também a origem de produção no provedor Google conforme necessário.
4. Teste com duas contas: preferências, favoritos, pesquisas, histórico, exclusões e tentativas de acesso cruzado. Revise políticas e concessões após a migração; a aplicação depende de RLS para proteger dados pessoais. A rota epidemiológica é pública.

O histórico registra `todas` na visão geral. Consultas automáticas não são registradas; o histórico exibido é limitado a 200 registros. Pesquisas de período relativo são recalculadas ao reexecutar. O painel ainda não oferece filtros de histórico, edição completa das pesquisas ou tema escuro.

## Vercel

No projeto existente da Vercel, a raiz do projeto deve ser a pasta que contém `vercel.json` e o preset deve ser Express. Use Node.js 20 ou superior e configure `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` para os ambientes necessários; não configure `SUPABASE_SERVICE_ROLE_KEY` no frontend. O preset detecta `app.js` na raiz, que exporta a aplicação Express; HTML, CSS e JavaScript ficam em `public/`. O arquivo `vercel.json` encaminha `/` para `index.html`; as rotas `/api/*` são atendidas pelo Express. Veja a [documentação do preset Express](https://vercel.com/docs/frameworks/backend/express).

Depois da publicação autorizada, confira `/`, `/css/styles.css`, `/js/app.js`, `/api/health`, `/api/config`, `/api/municipios`, `/api/mapa/bahia` e as três rotas `/api/dados/{doenca}`. Confira login, retorno OAuth e logout em cada origem autorizada. A configuração e a publicação na Vercel não foram verificadas remotamente. O backend usa timeouts de 30–35 segundos nas fontes; ajuste a duração disponível da função conforme o plano e teste indisponibilidades. O cache é apenas uma otimização local de cada instância serverless.

## Comparação municipal

Na seção Municípios, selecione duas cidades, uma doença (ou todas) e o período global. Clique em Comparar. A tabela mostra os totais observados e a cobertura individual; o gráfico usa somente semanas coincidentes por doença. Ausências permanecem indisponíveis e zeros explícitos são preservados. Os números são notificações absolutas, não incidência populacional. O recurso utiliza as rotas existentes e registra as consultas na auditoria da sessão, sem salvar comparações no histórico, favoritos ou pesquisas pessoais.
