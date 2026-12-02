# Google Ads MCP e GPT Actions

Servidor MCP remoto e API para consultar, criar, atualizar e remover recursos Google Ads com confirmação explícita.

## Acesso pelo Claude

- URL do conector personalizado: `https://google-ads-mcp.cuiabar.com/claude/mcp`.
- Autenticacao OAuth com tela de senha; nao e necessario cadastrar credenciais Google no Claude.
- A senha e conferida usando PBKDF2-SHA256 (100.000 iteracoes e salt aleatorio), armazenado no secret `MCP_LOGIN_PASSWORD_HASH`. Nunca versionar a senha ou o hash.
- A chave `MCP_BEARER_TOKEN` continua assinando tokens e autenticando clientes existentes. Sua troca revoga as sessoes assinadas anteriormente.
- `LOGIN_RATE_LIMITER` limita o formulario a 10 tentativas por minuto por IP.
- Para trocar a senha: derivar novo hash no formato `salt_hex:hash_hex` usando o texto UTF-8 de `salt_hex` como salt do PBKDF2 e salvar com `wrangler secret put MCP_LOGIN_PASSWORD_HASH`. Nao colocar valores no historico do Git.
- Os mesmos 28 recursos de Google Ads, Merchant e Business Profile permanecem disponiveis, com as confirmacoes existentes para escrita/exclusao.

## Search Console e Planejador (v0.6.0)

Os endpoints `/mcp`, `/sse` e `/claude/mcp` publicam as mesmas 45 ferramentas: 28 anteriores, 8 do Planejador e 9 do Search Console. Atualize a lista de ferramentas no cliente depois do deploy.

### Planejador de Palavras-chave

- `keyword_generate_ideas`: sementes por palavras, URL, palavras + URL ou site inteiro; filtros de local, idioma, rede, adulto e periodo; paginacao.
- `keyword_historical_metrics`: volume, sazonalidade, concorrencia e lances/CPC.
- `keyword_forecast_metrics`: previsao por campanha inline (schema v24+), grupo, estrategia de lance e periodo futuro. Nao cria campanha ativa.
- `keyword_ad_group_themes`: distribui termos em grupos existentes da conta.
- `keyword_suggest_locations` e `keyword_list_languages`: parametros de segmentacao.
- `keyword_list_plans` e `keyword_plan_mutate`: administracao de planos, campanhas planejadas, grupos e palavras positivas/negativas. Escrita/exclusao com as confirmacoes Ads existentes.
- Valores de dinheiro das APIs Ads sao em micros; previsoes sao estimativas.

O escopo OAuth Ads existente e suficiente, mas o nivel Explorer bloqueia os servicos de planejamento. Em teste real, ideias e volumes retornaram `DEVELOPER_TOKEN_NOT_APPROVED`, com a mensagem de restricao Explorer. Conforme a documentacao atual, o nivel e administrado no projeto Google Cloud; upgrade para Basic/Standard e verificacao de marca podem ser necessarios. Nao prometer funcionamento antes da aprovacao Google.

### Search Console

- Lista/consulta propriedades; consulta Search Analytics com filtros, dimensoes, paginacao e dados horarios; inspeciona URLs; lista/consulta/envia/remove sitemaps; adiciona/remove propriedades da conta.
- Escopo completo: `https://www.googleapis.com/auth/webmasters`.
- Secret dedicado `GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN`, sem substituir refresh tokens de Ads, Merchant ou Business Profile.
- Ativar `searchconsole.googleapis.com` no projeto `meucuiabar` e conceder acesso as propriedades desejadas no Search Console.
- `search_console_submit_sitemap` e adicao de propriedade exigem `CONFIRM_GOOGLE_SEARCH_CONSOLE_WRITE`; remocoes exigem `CONFIRM_GOOGLE_SEARCH_CONSOLE_DELETE`. `validateOnly=true` e o padrao de escrita.
- A API nao oferece solicitacao geral de indexacao, teste de URL ao vivo, edicao do conteudo do site, controle de ranking ou garantia de retornar todas as linhas de desempenho.

### Autorizar Search Console sem copiar secrets Google

Defina `MCP_SETUP_PASSWORD` no ambiente local e execute `npm run oauth:search-console` na pasta deste servico. O helper autentica no MCP, recebe sessao PKCE de 30 minutos e abre um callback local em `127.0.0.1:8787`. O usuario autoriza a conta no Google pelo link exibido. A troca do codigo usa as credenciais ja existentes dentro do Worker. O helper envia o refresh token ao secret do Cloudflare via stdin, sem gravar arquivo e sem imprimir o valor.

Rotas administrativas `POST /setup/search-console/start` e `/complete` exigem autenticacao MCP. A sessao assinada inclui estado, PKCE e vencimento; o escopo e o callback sao fixos. Tokens retornados pela conclusao sao destinados ao helper autenticado, nunca ao navegador.

## Link MCP

Local:

```text
http://localhost:8788/sse
```

Publico, apos deploy em HTTPS:

```text
https://google-ads-mcp.cuiabar.com/sse
```

Alternativo Streamable HTTP:

```text
https://google-ads-mcp.cuiabar.com/mcp
```

O ChatGPT precisa de uma URL HTTPS acessivel pela internet. O link local serve para validar com um cliente MCP local, mas nao funciona direto na nuvem do ChatGPT.

## Variaveis

Copie `.env.example` para `.env` e preencha:

- `GOOGLE_ADS_CLIENT_ID`
- `GOOGLE_ADS_CLIENT_SECRET`
- `GOOGLE_ADS_REFRESH_TOKEN`
- `GOOGLE_ADS_DEVELOPER_TOKEN`
- `GOOGLE_ADS_CUSTOMER_ID`
- `GOOGLE_ADS_LOGIN_CUSTOMER_ID`, se a conta estiver abaixo de MCC
- `MCP_BEARER_TOKEN`, recomendado ao publicar

O refresh token precisa do escopo OAuth:

```text
https://www.googleapis.com/auth/adwords
```

## Rodar

```bash
npm install
npm run build
npm start
```

Deploy Cloudflare Worker:

```bash
npm run deploy
```

Health check:

```bash
curl http://localhost:8788/health
```

## Ferramentas

- `get_accessible_customers`
- `list_campaigns`
- `get_campaign_metrics`
- `get_ad_groups`
- `get_ads`
- `get_keywords`
- `get_search_terms`
- `get_geo_performance`
- `get_budget_status`
- `run_readonly_gaql`
- `mutate_google_ads`
- `create_customer_match_job`
- `add_customer_match_users`
- `run_customer_match_job`
- `upload_crm_click_conversions`
- `merchant_list_products`
- `merchant_list_data_sources`
- `merchant_upsert_product`
- `merchant_patch_product`
- `merchant_delete_product`
- `merchant_manage_data_source`
- `merchant_delete_data_source`
- `merchant_search_reports`
- `merchant_get_product`
- `merchant_api_request` — cobertura das sub-APIs oficiais de contas, produtos, fontes, estoques local/regional, promoções, diagnósticos, relatórios, conversões, notificações, regiões, avaliações e Product Studio
- `business_profile_request`
- `business_get_food_menus`
- `business_update_food_menus`

## Google Business Profile

O projeto Google Cloud precisa das APIs Business Profile e do escopo `https://www.googleapis.com/auth/business.manage`. Configure `GOOGLE_BUSINESS_REFRESH_TOKEN` após o consentimento OAuth.

Cardápios usam `accounts/{accountId}/locations/{locationId}/foodMenus`. A ficha precisa retornar `canHaveFoodMenus=true`. Itens podem conter nome, preço/moeda, descrição, nutrição, porção, rendimento e `mediaKeys` de fotos previamente enviadas à ficha.

A ferramenta cobre contas, fichas, categorias, descrição, horários, posts, mídia, avaliações e métricas de pesquisa/performance. Perguntas/respostas (Q&A) e chat Google foram descontinuados e não são disponibilizados. Alteração exige `CONFIRM_GOOGLE_BUSINESS_WRITE`; exclusão exige `CONFIRM_GOOGLE_BUSINESS_DELETE`. Gestão de administradores e convites é bloqueada.

## Merchant Center

O Merchant usa a API atual `merchantapi.googleapis.com` e o escopo OAuth `https://www.googleapis.com/auth/content`. Configure `GOOGLE_MERCHANT_REFRESH_TOKEN` e, opcionalmente, `GOOGLE_MERCHANT_ACCOUNT_ID`. Para manter Ads e Business Profile independentes, podem ser usados `GOOGLE_MERCHANT_CLIENT_ID` e `GOOGLE_MERCHANT_CLIENT_SECRET`; na ausência deles, o conector usa o cliente OAuth do Google Ads. Não exige a aprovação especial do Business Profile.

Além de ativar `merchantapi.googleapis.com`, o projeto Google Cloud deve ser registrado como desenvolvedor na conta Merchant por `developerRegistration:registerGcp`. A conta precisa ser de produção e possuir site verificado.

As operações genéricas de escrita usam `validateOnly=true` por padrão. Execução real exige `CONFIRM_GOOGLE_MERCHANT_WRITE` ou `CONFIRM_GOOGLE_MERCHANT_DELETE`; no Business Profile, `CONFIRM_GOOGLE_BUSINESS_WRITE` ou `CONFIRM_GOOGLE_BUSINESS_DELETE`.

- Escrita: `CONFIRM_GOOGLE_MERCHANT_WRITE`.
- Exclusão: `CONFIRM_GOOGLE_MERCHANT_DELETE`.
- Produtos só podem ser gravados em fontes do tipo API.

## Customer Match, CRM e cargas grandes

- O fluxo legado Customer Match usa `OfflineUserDataJob`: crie o job, envie lotes e depois execute o job. A disponibilidade para novos projetos foi restringida pelo Google; prefira as novas ferramentas Data Manager quando autorizado.
- Cada chamada aceita ate 10.000 registros. Arquivos grandes devem ser lidos pelo CRM e enviados em chamadas sucessivas; o job pode acumular varios lotes.
- Email e telefone sao normalizados e transformados em SHA-256 dentro do Worker; PII em claro nao e registrada.
- Telefone deve usar E.164. Consentimento `adUserData` e `adPersonalization` e obrigatorio ao criar o job.
- Inclusao exige `CONFIRM_GOOGLE_ADS_WRITE`; remocao exige `CONFIRM_GOOGLE_ADS_DELETE`.
- Conversoes offline do CRM usam validacao por padrao e suportam ate 2.000 conversoes por chamada.
- A conta Google Ads ainda precisa estar elegivel para Customer Match. Upload arbitrario de midia pesada nao faz parte desse fluxo e continua sujeito aos limites de assets da API.

## Escrita e exclusão

A ferramenta `mutate_google_ads` e o endpoint `POST /actions/mutate` usam `GoogleAdsService.Mutate` e aceitam qualquer `MutateOperation` suportada pela versão configurada da API.

- `validateOnly` assume `true` e valida sem executar.
- Criação e atualização reais exigem `confirmWrite=CONFIRM_GOOGLE_ADS_WRITE`.
- Qualquer operação contendo `remove` exige `confirmWrite=CONFIRM_GOOGLE_ADS_DELETE`.
- Cada requisição aceita de 1 a 1000 operações e payload de até 1 MB.
- `partialFailure` assume `false`.

## Expansão Google Marketing — 0.7.0

O mesmo servidor fornece 86 ferramentas MCP nos endpoints GPT `/sse` e Claude `/claude/mcp`. A lista MCP é a referência completa; o OpenAPI legado de Actions não representa todos os módulos novos.

- Ads: biblioteca, desempenho e políticas de criativos; recomendações; experimentos; upload PNG/JPEG até 5 MiB e associação de assets. O limite geral de mutate permanece 1 MB.
- Merchant: diagnósticos de conta/produto, resumo do catálogo, relatórios e notificações. Product Studio é preparado, mas exige elegibilidade/alpha Google.
- Business Profile: ferramentas dedicadas de avaliações/respostas, posts, mídia e métricas locais; configuração Pub/Sub e place actions via ferramenta genérica. Configurar um tópico não implementa um consumidor de eventos.
- GA4: contas/propriedades, relatórios, tempo real e metadados.
- GTM: contas, containers, workspaces, tags, gatilhos, variáveis e versões. Publicação tem confirmação separada.
- Data Manager: ingestão/remoção de audiência e eventos CRM; acompanhamento de processamento. O chamador deve fornecer consentimento e identificadores conforme schema oficial; não há sincronização CRM automática.
- YouTube: canal, busca de vídeos próprios, metadados/agendamento, comentários/respostas e Analytics. Upload binário de vídeo ainda não foi implementado.
- PageSpeed/CrUX, Places e geração/edição de imagens Gemini: wrappers preparados; chave, quota, faturamento e habilitação de APIs são exigidos conforme serviço. Não há promessa de posição exata no Google Maps.

### Autorizar o pacote adicional

Execute `npm run oauth:marketing` com `MCP_SETUP_PASSWORD` no ambiente do processo (não em arquivo). O helper abre um callback local em `127.0.0.1:8787`, solicita consentimento Google com PKCE e instala `GOOGLE_MARKETING_REFRESH_TOKEN` diretamente no Cloudflare. Não altera os refresh tokens independentes de Ads, Merchant, Business Profile ou Search Console. Sem novo consentimento, as ferramentas do pacote retornam erro de autorização pendente.

Secrets opcionais (somente nomes, nunca valores):

| Secret | Finalidade / origem | Rotação |
| --- | --- | --- |
| `GOOGLE_MARKETING_REFRESH_TOKEN` | Consentimento Google: GA4, GTM, Data Manager, YouTube | Reexecutar helper e revogar concessão antiga quando aplicável |
| `GOOGLE_PUBLIC_API_KEY` | Google Cloud: PageSpeed/CrUX | Criar chave restrita às APIs, substituir secret e revogar anterior |
| `GOOGLE_MAPS_API_KEY` | Google Cloud: Places com billing | Restringir às APIs necessárias, substituir e revogar anterior |
| `GOOGLE_GENAI_API_KEY` | Google AI Studio/Cloud: imagem Gemini | Substituir por chave restrita e revogar anterior; controlar orçamento |

Simulação local significa que nenhuma chamada de validação foi feita no Google. `validateOnly` de Ads mutate, planos e conversões utiliza validação Google; Data Manager só valida remotamente com `validateOnGoogle=true`. Execuções reais exigem as frases de confirmação indicadas em cada ferramenta. Nenhum teste de publicação real em ficha, produto ou anúncio deve ser executado apenas para verificar conectividade.

Pendências e evidências operacionais: [Google Marketing](../../../docs/GOOGLE_MARKETING_PENDENCIAS.md).
