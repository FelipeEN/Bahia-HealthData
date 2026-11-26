# Bahia HealthData — Arboviroses
Node.js 20+ e npm. Extraia, abra o terminal na pasta backend, execute `npm install` e `npm run dev`. Abra http://localhost:3333.
A consulta automática começa por Salvador. O seletor usa a lista de municípios da Bahia do IBGE. O recorte é municipal, não estadual agregado. A API InfoDengue fornece notificações semanais, não casos confirmados ou óbitos. Semanas ausentes não são zeros. Os dados podem ser revisados retrospectivamente.
Fontes: https://info.dengue.mat.br/services/api/doc e https://info.dengue.mat.br/services/api
Não precisa de chave para o endpoint documentado. A disponibilidade real depende da rede e do serviço.
GET /api/dados/dengue?cidade=2927408&inicio=2025-01-01&fim=2025-12-31 (também chikungunya e zika).
Não foram adicionados dados de demonstração. O mapa permanece indisponível sem coordenadas. Testes locais não confirmam acesso externo.

Correção: datas JSON em timestamp Unix (milissegundos) e datas ISO são aceitas; auditoria distingue registros recebidos de inválidos. Testes locais com exemplos de formato, não dados de produção.

## Histórico
Filtros de 3 e 5 anos, desde 2010 (limite de consulta, não garantia de cobertura) e intervalo personalizado. Auditoria informa registros recebidos, inválidos e fora do período e datas recebidas. Não mistura períodos. Fonte alternativa, mapa e total estadual continuam pendentes.

## Tema visual
Tema verde-marinho responsivo, navegação superior em desktop e menu lateral móvel. Os cartões usam somente registros reais retornados.

## Mapa e tema clínico
A rota /api/mapa/bahia carrega a malha municipal do IBGE. O mapa destaca o município selecionado; não representa incidência estadual. Depende da disponibilidade do IBGE e Leaflet.
