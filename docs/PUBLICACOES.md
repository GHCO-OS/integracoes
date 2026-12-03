# Publicações

## Estado migrado

| Serviço | Worker | Domínio | Estado observado em 2026-08-19 |
|---|---|---|---|
| Google Ads MCP | `google-ads-mcp` | `google-ads-mcp.cuiabar.com` | endpoint público saudável |
| Meta Ads Actions | `meta-ads-actions` | `meta-ads-actions.cuiabar.com` | endpoint público saudável |

## Regra de registro

Cada deploy deve acrescentar data, commit, serviço, ambiente, responsável, resultado do health check e eventual rollback.

O código migrado ainda precisa ser reconciliado com as versões ativas do Cloudflare assim que a autenticação Wrangler for renovada.

## Alteração preparada em 2026-08-29

- Google Ads MCP atualizado para modo `read-write-controlled`.
- Adicionadas mutações genéricas para criação, atualização e remoção.
- Deploy realizado na conta `Cuiabar | GHCO`.
- Worker: `google-ads-mcp`.
- Domínio: `https://google-ads-mcp.cuiabar.com`.
- Cloudflare Version ID: `0475a568-676e-4a4c-886b-64c2231e6286`.
- Health: `ok=true`, modo `read-write-controlled`, API Google Ads `v24`.
- OpenAPI: versão `0.2.0` com `POST /actions/mutate` ativo.
- Segurança: chamada não autenticada de mutação retorna `401`.

## Customer Match e CRM publicado em 2026-08-29

- Customer Match ativado por `OfflineUserDataJob`, com criação, lotes de inclusão/remoção e execução do job.
- Identificadores de email e telefone são normalizados e recebem SHA-256 no Worker; PII em claro não é registrada.
- Cargas de CRM grandes usam chamadas sucessivas de até 10.000 identificadores por lote.
- Upload de conversões offline de clique ativado, com `validateOnly=true` por padrão.
- Escrita exige `CONFIRM_GOOGLE_ADS_WRITE`; remoção exige `CONFIRM_GOOGLE_ADS_DELETE`.
- Worker: `google-ads-mcp`; domínio: `https://google-ads-mcp.cuiabar.com`.
- Cloudflare Version ID: `1ed7bab4-8025-404b-aebf-2b3e5e8d29db`.
- Health após o deploy: `ok=true`, sem secrets ausentes, API Google Ads `v24`.

## Merchant Center preparado em 2026-08-29

- Merchant API adicionada ao mesmo MCP Google Ads.
- Ferramentas de produtos, fontes de dados e relatórios registradas.
- Escrita e exclusão usam confirmações específicas do Merchant.
- Autorização real depende do secret `GOOGLE_MERCHANT_REFRESH_TOKEN` com escopo `content`.
- O Business Profile não foi incluído porque requer aprovação separada do Google.
- Cloudflare Version ID: `b1917c4b-66f9-447d-967f-63aa0f0d3c9e`.
- Health: `ok=true`; `merchantConfigured=false` até concluir o OAuth Merchant.

## Business Profile preparado em 2026-08-29

- Projeto Google Cloud auditado: `meucuiabar`.
- Escopo `business.manage` já cadastrado no consentimento OAuth.
- APIs ativas observadas: Account Management, Business Information, Performance, Google My Business, Notifications, Q&A e Verifications.
- Ferramenta MCP adicionada para fichas, SEO local, horários, categorias, posts, mídia, avaliações, perguntas e performance.
- Administradores e convites são bloqueados pelo conector.
- Autorização operacional depende do secret `GOOGLE_BUSINESS_REFRESH_TOKEN`.
- Cloudflare Version ID: `14a5cca7-85a4-4b5a-98ba-488958283629`.

## Meta autônoma não financeira publicada em 2026-09-07

- Worker `meta-ads-actions` atualizado para modo `autonomous-non-financial`.
- Pages, Instagram, Business, mensagens, comentários, leads, catálogos e fallback Graph executam sem confirmação adicional.
- Única confirmação funcional mantida: `CONFIRM_META_FINANCIAL` para orçamento, lance, cobrança, pagamento, limite de gasto e ativação de entrega de anúncios.
- OpenAPI `0.3.0`, com 46 caminhos e endpoints dedicados para leads e operações sociais.
- Cloudflare Version ID: `4ccb0363-5fa5-49c6-a97c-d9c1fefbeec5`.
- Health: `ok=true`, API Graph `v25.0`, sem secrets obrigatórios ausentes.

## Módulo Social Content da Meta preparado em 2026-09-07

- OpenAPI atualizado para `0.4.0` com operações explícitas para a biblioteca orgânica.
- Facebook: posts, fotos, vídeos, Reels, detalhes, insights e exclusões suportadas.
- Instagram profissional: mídia, detalhes, carrosséis, insights e comentários.
- Paginação por cursor e filtros `since`/`until` disponíveis para auditorias históricas.
- Nenhum conteúdo real foi alterado ou excluído durante a validação.
- Worker: `meta-ads-actions`; domínio: `https://meta-ads-actions.cuiabar.com`.
- Cloudflare Version ID: `09aa1a34-9e32-4934-9667-5318b02d2184`.
- Health: `ok=true`, modo `autonomous-non-financial`; OpenAPI `0.4.0` publicado.

## Meta Pub publicado em 2026-09-07

- Novo Worker independente `meta-pub`, focado exclusivamente na presença pública de Facebook e Instagram.
- Domínio: `https://meta-pub.cuiabar.com`; OpenAPI: `https://meta-pub.cuiabar.com/openapi.json`.
- Biblioteca orgânica, publicação, edição, exclusão Facebook, respostas, moderação, desempenho e Instagram Discovery por hashtags.
- Conexão interna ao Worker `meta-ads-actions`; o mesmo Bearer do GPT é encaminhado sem duplicar secrets.
- Cloudflare Version ID: `3dcf3673-9837-437f-a765-f47cae73fcf1`.
- Health: `ok=true`; OpenAPI `0.1.0`; chamadas sociais sem autenticação retornam `401`.

## Merchant e Business Profile ampliados em 2026-09-12

- Worker `google-ads-mcp` ampliado com acesso controlado às sub-APIs Merchant de contas, produtos, fontes, inventários, promoções, diagnósticos, relatórios, conversões, notificações, regiões, avaliações e Product Studio.
- Business Profile recebeu ferramentas dedicadas para leitura e atualização integral de cardápios (`FoodMenus`), incluindo seções, itens, preços, descrições, nutrição, porções e fotos por `mediaKey`.
- Escritas genéricas simulam por padrão; confirmações específicas continuam obrigatórias para alterações e exclusões reais.
- 12 testes automatizados aprovados, incluindo simulação de produto/cardápio e bloqueios contra caminhos externos, travessia e gestão de administradores.
- Cloudflare Version ID: `8fc3a0b5-5270-4f43-91ba-f8a1817d4230`.
- Sonda publicada: Business Profile configurado e alcançável; Merchant aguarda autorização do refresh token com escopo `content`.

## Merchant operacional em 2026-09-12

- Merchant API ativada no projeto Google Cloud `meucuiabar`.
- Projeto registrado oficialmente como desenvolvedor da conta Merchant, condição exigida pela API v1.
- Cliente OAuth exclusivo do Merchant configurado no Worker, sem substituir as credenciais existentes de Ads e Business Profile.
- Conta Merchant padrão configurada como secret; nenhum token ou client secret foi gravado no repositório.
- Sonda real após a publicação: Merchant e Business Profile configurados e alcançáveis.
- 12 testes automatizados aprovados, incluindo criação simulada de produto e atualização simulada de cardápio.
- Cloudflare Version ID: `fee292f5-fef5-40f7-a676-b6b79cdef454`.

## GHCO Data MCP publicado em 2026-10-01

- Novo Worker `ghco-data-mcp` para substituir planilhas operacionais por uma base central no BigQuery.
- Domínio MCP: `https://data-mcp.cuiabar.com/mcp`.
- Projeto Google Cloud: `meucuiabar`; dataset inicial: `ghco_operacao`, região `southamerica-east1`.
- BigQuery, Google Drive somente leitura e Data Studio/Looker Studio autorizados por OAuth dedicado.
- Ferramentas de consulta, criação de datasets/tabelas/views, importação JSON, migração de Google Sheets, catálogo de fontes e administração limitada de ativos do Looker Studio.
- Escritas simulam por padrão e exigem `CONFIRM_GHCO_DATA_WRITE`; exclusões exigem `CONFIRM_GHCO_DATA_DELETE`.
- Testes reais aprovados: autenticação MCP, listagem de ferramentas, criação do dataset, consulta SQL, listagem de ativos Looker Studio e simulações de catálogo/importação.
- Health final: `ok=true`, BigQuery e Looker Studio alcançáveis, sem secrets ausentes.
- Cloudflare Version ID: `7e804c97-789f-44b1-a9c4-2f9e031b4df9`.

## GHCO Data MCP migrado para Cloudflare em 2026-10-01

- Armazenamento principal migrado de BigQuery para Cloudflare, sem alterar o endpoint MCP já cadastrado.
- D1 `ghco-operacao` criado com coleções flexíveis, registros JSON, catálogo de fontes e auditoria.
- R2 `ghco-data-files` criado para arquivos, imagens, documentos e importações.
- Basin Catalog ativado no bucket R2; nenhuma expiração automática de snapshots foi configurada.
- Upload e download em partes habilitados para arquivos pesados.
- BigQuery e Looker Studio preservados como integrações opcionais e origem de migração.
- 35 ferramentas publicadas; testes reais de escrita/leitura D1 e R2 aprovados.
- Health final: D1, R2 e Basin alcançáveis, sem secrets ausentes.
- Cloudflare Version ID: `b22075a8-41e1-44d0-9080-90ff9f5c1ebf`.

## Acesso Claude ao Google Ads MCP em 2026-12-01

- Novo endpoint Streamable HTTP: `https://google-ads-mcp.cuiabar.com/claude/mcp`.
- Descoberta OAuth especifica do recurso, login por senha com hash PBKDF2 no secret `MCP_LOGIN_PASSWORD_HASH` e limite de 10 tentativas por minuto por IP.
- Chave e endpoints anteriores preservados para o ChatGPT.
- 16 testes locais aprovados; typecheck, simulacao de deploy e varredura de segredos aprovados.
- Teste em producao: senha errada rejeitada, senha correta autorizada, troca PKCE, renovacao de token, inicializacao MCP, 28 ferramentas e consulta real de contas Ads aprovados.
- Nenhuma campanha ou recurso comercial alterado. Cadastro final na interface Claude depende do usuario.
- Cloudflare Version ID: `d5b5d79c-30da-4435-b25a-be80faac265b`.

## Search Console e Planejador adicionados ao MCP Google Ads em 2026-12-01

- 45 ferramentas nos acessos GPT e Claude: 28 anteriores, 8 de planejamento de palavras-chave e 9 de Search Console.
- Planejador: ideias por termos/URL/site, historico, previsoes, agrupamento em adGroups existentes, localidades, idiomas e administracao de planos nos servicos dedicados.
- Search Console: desempenho, propriedades, sitemaps e inspecao de URL; mutacoes simulam por padrao e exigem confirmacao especifica.
- Autorizacao Search Console preparada com escopo `webmasters`, PKCE, sessao assinada de 30 minutos, callback local e instalacao do secret `GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN` sem arquivo local.
- 20 testes aprovados e typecheck aprovado; nenhum anuncio, plano ou sitemap real foi criado, editado ou excluido durante os testes.
- Testes reais: localidades e listagem de planos aprovadas. Ideias e volumes recusados pelo Google com `DEVELOPER_TOKEN_NOT_APPROVED`: nivel Explorer nao permite planejamento, sendo necessario Basic ou Standard no projeto Google Cloud.
- Search Console ainda aguarda consentimento Google; ativacao da API e leitura das propriedades ainda nao verificadas. Google Cloud exigiu confirmacao de identidade por chave de acesso.
- Cloudflare Version ID: `03114ab2-7f99-4605-8b77-c2a690cfd5f4`.

## Search Console autorizado e validado em 2026-12-02

- Consentimento `webmasters` concluido apos autorizacao explicita do usuario para operar a tela Google.
- Secret `GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN` instalado no Cloudflare pelo helper sem arquivo local e sem exposicao do valor.
- Leitura real confirmou seis propriedades com permissao de proprietario.
- Search Analytics testado pelo endpoint GPT `/sse`; listagem de sitemaps e inspecao URL testadas pelo endpoint Claude `/claude/mcp`, todas sem erro de API.
- Nenhuma propriedade, sitemap ou anuncio alterado durante os testes.
- Health confirma `searchConsoleConfigured=true`; nenhuma nova versao de codigo foi necessaria.
- Planejador segue condicionado ao acesso Basic/Standard. O Google Cloud exige senha ou chave de acesso para confirmar identidade antes da solicitacao; a sessao gcloud tambem exige reautenticacao.

## Google Marketing ampliado em 2026-12-02

- Worker `google-ads-mcp` 0.7.0 publicado, preservando os endpoints GPT e Claude, autenticação e secrets anteriores.
- 86 ferramentas verificadas em produção nos dois clientes (41 novas): criativos/políticas/recomendações Ads, diagnósticos e inteligência Merchant, avaliações/posts/mídia/desempenho Business, GA4, GTM, Data Manager, PageSpeed/CrUX, Places, YouTube e imagens Gemini.
- Leituras reais aprovadas de Ads, Search Console, Merchant e Business Profile. Consultas reais de cardápio, avaliações, posts, fotos e desempenho local responderam sem erro.
- GA4/GTM/Data Manager/YouTube autorizados após confirmação explícita do usuário na pergunta de consentimento. Secret `GOOGLE_MARKETING_REFRESH_TOKEN` instalado diretamente no Cloudflare pelo helper, sem arquivo local. Leituras GA4 (propriedades, metadados, relatório, tempo real) e GTM (contas/containers) aprovadas; YouTube Data, YouTube Analytics e Data Manager bloqueados por `SERVICE_DISABLED`. Cloud Console voltou a exigir chave de acesso pessoal para habilitar APIs.
- PageSpeed alcançou a API Google, mas retornou `429 RESOURCE_EXHAUSTED` na quota compartilhada sem chave; chave restrita/quota própria continuam pendentes.
- PageSpeed/CrUX/Places/Gemini exigem chave/quota/faturamento conforme serviço; Product Studio depende de elegibilidade. Não foram apresentados como operacionais sem teste real.
- Merchant de produtos/fontes passou a ter simulação por padrão; escrita e exclusão reais exigem `validateOnly=false` e frase específica. Q&A Business descontinuado removido dos caminhos permitidos.
- 33 testes automatizados, typecheck, deploy e varredura de segredos aprovados. Nenhum anúncio, produto, publicação ou cardápio real foi alterado durante os testes.
- Primeiro deploy: `9bfedff7-5017-425d-bb5b-921893dc5785`; simulação Merchant dedicada: `c61e310e-7b52-4550-8fd2-9c07af4d7e83`. Deploy final com correção de compatibilidade fetch/redirect Cloudflare: `54833eff-372b-40f4-96e4-ac889b542a39`.
- Continuidade: `docs/GOOGLE_MARKETING_PENDENCIAS.md`, com evidências, consentimento instalado e dependências externas.
- Instalação limpa validada; SDK MCP 1.32.2, Zod 4.6.7 e correções transitivas aplicadas. Auditoria das dependências de produção: zero vulnerabilidades. Quatro avisos permanecem apenas na cadeia de desenvolvimento (esbuild/Wrangler/Miniflare/ws), registrados nas pendências.
- Deploy final após atualização de dependências: `e49e2fb2-3d14-4d52-9765-349d9c13f358` (Wrangler 4.170.0). O secret de Marketing foi preservado.

## Google Cloud autenticado e requisitos de acesso conferidos em 2026-12-03

- Sessão autenticada no projeto GHCO OS (`meucuiabar`) confirmada após o retorno do usuário. Analytics Admin e Google Ads API constam como ativadas.
- Painel de acesso Ads confirmado em Exploração. O upgrade Basic exige verificação da marca cadastrada.
- Cadastro OAuth CRM Cuiabar está Externo/Testando. Página inicial, política de privacidade e termos estão vazios; Publicar app está desativado até completar Branding.
- Solicitadas confirmações específicas para termos/ativação das APIs pendentes, envio do pedido Basic e preparação/fornecimento das páginas do app. Nenhum termo foi aceito e nenhum público OAuth foi alterado durante a inspeção.
- Typecheck e 33 testes executados novamente e aprovados. Sem alteração de código ou novo deploy nesta etapa de diagnóstico/configuração.

## APIs adicionais ativadas e pedido Basic enviado em 2026-12-03

- Após autorização específica do usuário, ativadas `youtube.googleapis.com`, `youtubeanalytics.googleapis.com` e `datamanager.googleapis.com` no projeto GHCO OS (`meucuiabar`), com status Ativado confirmado no Console.
- Testes de produção: 86 ferramentas iguais para GPT e Claude, todas as leituras anteriores preservadas; YouTube canal e Analytics responderam sem erro.
- Data Manager passou a responder à validação remota. O lote vazio de teste, com `validateOnly=true`, foi recusado com `400 INVALID_ARGUMENT` por campo obrigatório ausente. Isso comprova acesso à validação, não uma carga válida ou ingestão de dados. Nenhum cliente foi enviado.
- Pedido Basic enviado e recebido para análise. Resultado posterior: não aprovado. E-mail oficial Google Ads confirmou falta de verificação da marca OAuth; acesso Exploração permanece em vigor.
- Preparadas página inicial, política de privacidade e termos em `docs/google-oauth-drafts/`, somente para revisão local, sem publicação. Incluídas notas sobre identidade do operador, logs, exclusão, clientes de IA e escopos mínimos. URLs propostas ainda não foram criadas nem cadastradas no Google.
- Sem novo deploy Worker: as ativações no Google passaram a funcionar com o código 0.7.0 já publicado. Nenhum token ou senha salvo nos rascunhos ou na documentação.
