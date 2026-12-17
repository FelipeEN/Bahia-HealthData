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

## Comparação entre municípios

Em **Municípios**, pesquise pelo nome (com ou sem acentos), selecione duas cidades da lista do IBGE e escolha uma doença ou todas. Use o filtro de período acima, inclusive **Personalizado**, e clique em **Comparar municípios**. **Limpar comparação** cancela consultas e remove resultados, mantendo os filtros.

A tabela apresenta totais observados, semanas disponíveis, período dos registros utilizáveis, totais em semanas comuns e status por cidade/doença. As diferenças usam exclusivamente a interseção das semanas de cada doença. O município B é a referência percentual: 100 × (A − B) / B. A diferença absoluta é |A − B|. Com referência zero ou sem semanas comuns, o percentual não é calculado. Coberturas distintas entre doenças não são somadas. Zero casos só vem de um registro válido; indisponibilidade aparece como “Dados não disponíveis”.

As barras usam semanas comuns; as linhas mostram semanas observadas, com lacunas explícitas. Verde e roxo identificam as cidades nos gráficos e no mapa IBGE; estilos de linha distinguem doenças. As cores não representam incidência. Municípios não consultados permanecem neutros. A tabela permite rolagem horizontal em telas pequenas.

### Arquitetura e limites

- [comparison.js](public/js/comparison.js) concentra validação, fila de consultas, agregação, diferenças, renderização e ciclo de vida. Funções puras são exportadas para testes Node. Coleções permitem ampliar a comparação; controles, paleta e diferenças ainda são apresentados para duas cidades.
- Reutiliza GET /api/municipios, GET /api/dados/:doenca e GET /api/mapa/bahia; nenhuma rota nova. Até três consultas simultâneas por comparação, tarefas duplicadas eliminadas, cache e deduplicação do backend preservados. Timeout: 45 segundos no navegador e 35 segundos por chamada de fonte no backend.
- Alterar cidades, doença, período, sair da seção ou limpar aborta a comparação. A identidade do controlador impede resultados antigos de substituir os atuais. Chamadas iniciadas são auditadas individualmente, inclusive cancelamentos; tarefas ainda na fila não são chamadas. Cancelar no navegador não interrompe uma consulta compartilhada já iniciada no backend.
- Falhas individuais não descartam resultados válidos. Datas devem existir no calendário e representar início de semana epidemiológica (domingo). Identificadores presentes na resposta precisam coincidir com a consulta; quando ausentes, a identidade provém do endpoint municipal do InfoDengue. Duplicatas idênticas contam uma vez; conflitos tornam aquela série indisponível.
- Comparações não escrevem em favoritos, histórico, pesquisas salvas ou preferências. Autenticação, banco e deploy mantêm a configuração existente; nenhuma migração foi executada.
- A malha usa o mesmo carregamento/cache do mapa original. Chart.js e Leaflet continuam vindo dos CDNs existentes.

### Testar localmente

Na raiz, execute `npm ci`, `npm test` e `npm start`. Configure as variáveis do Supabase no ambiente ou em um arquivo .env na raiz. Alternativamente, mantenha o fluxo pelo diretório backend descrito acima. Acesse http://localhost:3333, entre com Google e abra Municípios.

A suíte cobre seleção e períodos inválidos, todas/uma doença, ausência parcial/total, zero real, semanas diferentes, duplicatas/conflitos, validação de registros, concorrência, falhas HTTP, timeout, cancelamento e respostas obsoletas. Dados simulados ficam exclusivamente nos testes automatizados.

Em 17/12/2026, consulta real de Salvador e Feira de Santana entre 01/01/2025 e 31/03/2025 retornou 13 semanas comuns: Dengue 1.420/758 e Chikungunya 109/10; Zika indisponível no período. Esses valores documentam a verificação e não são utilizados pela interface. IBGE retornou 417 municípios e a malha municipal. Foram verificados gráficos, tabela, mapa, pesquisa sem acentos, seleção duplicada, limpeza e layout em 390 e 1400 pixels.

Sem credenciais locais do Supabase, o fluxo completo Google/Supabase e operações pessoais reais não foi validado. A inspeção do painel no navegador foi feita iniciando sua interface apenas naquela sessão de teste, sem alterar a autenticação do projeto. Próximos passos possíveis: testes autenticados com contas de homologação, seletor para mais cidades e exportação com metadados de cobertura.
