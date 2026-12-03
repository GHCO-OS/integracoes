# Google Marketing MCP — entrega e pendências

Atualizado em 2026-12-03. Serviço `google-ads-mcp`, versão 0.7.0.

## Publicado e verificado

- Mesmo domínio e autenticação existentes. GPT: `https://google-ads-mcp.cuiabar.com/sse`; Claude: `https://google-ads-mcp.cuiabar.com/claude/mcp`.
- 86 ferramentas em ambos os endpoints, contra 45 anteriores; não é necessário excluir o conector. Atualizar/reconectar a conexão cliente pode ser necessário para carregar a lista nova.
- Ads: leitura real de campanhas, assets, métricas de assets, políticas, recomendações e experimentos (nenhum experimento na consulta de teste).
- Merchant: contas, diagnóstico da conta, resumo de status, relatório de produtos e assinaturas de notificações responderam sem erro.
- Business Profile: contas/fichas, avaliações, posts, mídia, desempenho diário, cardápios e configuração de notificações responderam sem erro.
- Search Console: propriedades e Search Analytics responderam pelo MCP; funcionalidades anteriormente autorizadas preservadas.
- GA4: propriedades, metadados, relatório de sessões e tempo real responderam; GTM: contas e containers responderam. OAuth adicional instalado após confirmação explícita.
- 33 testes automatizados, typecheck e varredura de segredos aprovados. Escritas e exclusões verificadas por simulação/bloqueio; nenhum anúncio, produto, post ou cardápio real foi alterado para testar.
- Ferramentas antigas de produto/fonte Merchant agora simulam por padrão. Para executar: `validateOnly=false` e confirmação específica de escrita/exclusão. Integrações que antes enviavam somente a frase precisam incluir `validateOnly=false` explicitamente.

## Próximo ponto de intervenção do usuário

Identidade Google Cloud confirmada em 2026-12-03. O projeto GHCO OS (`meucuiabar`) já está acessível; Analytics Admin e Google Ads aparecem como APIs ativadas.

Foram solicitadas confirmações ao usuário para: (1) ativar YouTube Data/Analytics e Data Manager com seus termos; (2) enviar o pedido Basic usando a marca cadastrada; (3) fornecer as URLs legais existentes do app ou autorizar a preparação de páginas para revisão. Não aceitar termos, alterar o público OAuth ou publicar documentos legais sem a confirmação aplicável.

O painel Ads continua em **Exploração**. O formulário Basic informa que a verificação de marca é pré-requisito. O Branding de **CRM Cuiabar** tem nome, e-mail de suporte e domínios, mas os campos página inicial, política de privacidade e termos estão vazios. A página Público está em **Externo / Testando**, com **Publicar app** desativado até concluir o Branding. Não foi alterada nenhuma dessas configurações durante a inspeção.

Risco de continuidade: em Externo/Testando, refresh tokens com escopos de dados podem expirar em sete dias, salvo exceções/políticas administrativas aplicáveis. Concluir corretamente a publicação OAuth e reautorizar quando necessário é parte da estabilização; a autenticação atual não comprova longevidade do token. [Regras OAuth oficiais](https://developers.google.com/identity/protocols/oauth2).

O pacote adicional **CRM Cuiabar** já foi autorizado após confirmação explícita do usuário. O secret `GOOGLE_MARKETING_REFRESH_TOKEN` foi instalado diretamente no Cloudflare. GA4 Admin/Data e Tag Manager responderam a leituras reais. YouTube Data, YouTube Analytics e Data Manager retornaram `SERVICE_DISABLED`, portanto consentimento não equivale a serviço já habilitado.

O novo token é independente e preserva Ads, Merchant, Business Profile e Search Console. Para renovar/reautorizar, executar `npm run oauth:marketing` no serviço, com `MCP_SETUP_PASSWORD` apenas no ambiente do processo. O helper usa PKCE, callback local de 30 minutos e envia o refresh token ao Cloudflare, sem arquivo de credencial.

## Pendências externas, por prioridade

| Prioridade | Recurso | O que falta | Situação atual |
| --- | --- | --- | --- |
| 1 | GA4/GTM | Conferir permissões específicas para mudanças reais | OAuth e leituras reais operacionais; sessões/tempo real GA4 e containers GTM testados |
| 1 | YouTube / Data Manager | Habilitar `youtube.googleapis.com`, `youtubeanalytics.googleapis.com`, `datamanager.googleapis.com`; conferir permissões/eligibilidade nos ativos | As três APIs retornaram `403 SERVICE_DISABLED`; ingestão tentada somente com `validateOnly=true`, sem envio efetivo de clientes |
| 1 | Planejador: ideias/volumes/previsões | Completar Branding/publicação/verificação e solicitar Basic | Painel confirmado em Exploração; formulário Basic disponível, condicionado à marca |
| 1 | Estabilizar OAuth | Página inicial e documentos reais do app; aprovação de publicação/verificação | Externo/Testando; campos legais vazios; Publicar app desativado |
| Concluído | Identidade Google Cloud | Nenhuma intervenção pessoal adicional identificada nesta inspeção | Sessão autenticada confirmada em 2026-12-03; gcloud não foi reautenticado |
| 2 | PageSpeed/CrUX | Chave restrita `GOOGLE_PUBLIC_API_KEY`, APIs e quota | PageSpeed testado: `429 RESOURCE_EXHAUSTED` sem chave; CrUX exige chave |
| 2 | Places/Maps | Places API, faturamento e chave restrita `GOOGLE_MAPS_API_KEY` | Wrapper pronto, sem requisições faturadas executadas |
| 2 | Imagens Gemini | Escolher modelo habilitado, orçamento e configurar `GOOGLE_GENAI_API_KEY` | Wrapper com retorno de imagem nativa e simulação; nenhuma geração cobrada executada |
| 2 | Product Studio Merchant | Elegibilidade/alpha da conta para geração de imagem/texto | Rotas preparadas; geração real não validada |
| 3 | Eventos automáticos | Receptor HTTPS autenticado para Merchant; tópico Pub/Sub/IAM/assinante para Business | Listagem/configuração disponíveis; nenhum consumidor ou monitoramento automático implantado |
| 3 | Arquivos grandes/vídeo YouTube | Implementar transferência binária/resumable a partir do R2, autorização e controles de quota | Não implementado neste release. Upload Ads de imagem limitado a 5 MiB; R2 geral continua no Data MCP |
| 3 | Versão Ads | Homologar migração v24 → versão atual com todos os relatórios/serviços | v24 preservada neste release; não houve troca silenciosa de contrato |
| 3 | Trends / RCS / reservas integradas | Aprovações, elegibilidade e/ou parceria específicas do Google | Não expostos como integrações operacionais |

APIs do pacote: `analyticsadmin.googleapis.com`, `analyticsdata.googleapis.com`, `tagmanager.googleapis.com`, `datamanager.googleapis.com`, `youtube.googleapis.com`, `youtubeanalytics.googleapis.com`. A autorização OAuth por si só não habilita APIs nem concede propriedade de contas.

## Manutenção técnica

- SDK MCP atualizado para 1.32.2 e Zod para 4.6.7; lockfile do serviço sincronizado, com correções transitivas compatíveis. Não foi usado `npm audit fix --force` nem downgrade principal do Wrangler.
- Instalação limpa pelo lockfile, typecheck e 33 testes aprovados novamente; `npm audit --omit=dev --workspaces=false` encontrou **zero vulnerabilidades** nas dependências de produção.
- O auditor npm ainda indicou avisos de desenvolvimento em esbuild e na cadeia Wrangler/Miniflare/ws. Não fazem parte do bundle de execução no Worker; não expor servidores locais de desenvolvimento. Resolver com versões corrigidas homologadas do fornecedor, sem downgrade forçado para Wrangler 3.
- CI usa instalação isolada do serviço (`npm ci --workspaces=false`), typecheck e testes. Alterações preexistentes no lockfile raiz e no projeto Meta Pub não foram incluídas nesta entrega.

## Limitações importantes

- Search Console fornece posição média de consultas do site; Places e Business Performance não fornecem uma grade oficial de posição por bairro. Não prometer resultado igual a um rastreador de SERP local.
- Business Profile não possui mais chat e Q&A utilizáveis neste conector. As rotas Q&A foram retiradas, não simuladas como funcionais.
- Novas contas/projetos podem não ter acesso aos fluxos legados de Customer Match/conversões. Data Manager é o caminho preparado, condicionado à autorização, consentimento dos titulares, schema oficial e elegibilidade.
- Nenhuma sincronização CRM periódica ou disparo de mensagens foi configurado nesta entrega.
- As ferramentas genéricas e de mídia mantêm controles de escrita/exclusão. A instalação não concede autonomia financeira irrestrita nem remove confirmações das plataformas clientes.
- Rotação: substituir cada secret por credencial nova do provedor e revogar a antiga; executar helper novamente para refresh tokens. Nunca publicar valores em código, issues, logs ou documentação.

## Reproduzir a verificação

No diretório `services/google/google-ads-mcp`, executar `npm run typecheck`, `npm test` e, com a senha MCP somente no ambiente, `node scripts/verify-marketing.mjs`. O último script usa somente leituras e simulações e não imprime credenciais. `MCP_TEST_PAGESPEED=1` inclui a sonda PageSpeed, sujeita a quota.

Referências oficiais: [acessos Google Ads](https://developers.google.com/google-ads/api/docs/api-policy/access-levels), [relatórios Merchant](https://developers.google.com/merchant/api/guides/reports/evaluate-products), [Data Manager — acompanhamento](https://developers.google.com/data-manager/api/reference/rest/v1/requestStatus/retrieve).
