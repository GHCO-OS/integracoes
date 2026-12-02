import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { GoogleAdsClient } from "./googleAdsClient.js";
import { MerchantClient } from "./merchantClient.js";
import { BusinessProfileClient } from "./businessProfileClient.js";
import { MarketingClient } from "./marketingClient.js";
import { assertMutationConfirmed } from "./mutationGuard.js";

type Args = Record<string, unknown>;
const obj = z.record(z.string(), z.unknown());
const customer = { customerId: z.string().optional() };
const limits = { limit: z.number().int().min(1).max(1000).default(100) };
const write = { validateOnly: z.boolean().default(true), confirmWrite: z.string().optional() };
const resource = z.string().regex(/^customers\/\d+\/[A-Za-z]+\/\d+$/);
const location = z.string().regex(/^accounts\/[^/]+\/locations\/[^/]+$/);
const page = { pageSize: z.number().int().min(1).max(100).default(50), pageToken: z.string().optional() };

export function registerMarketingTools(server: McpServer, ads: GoogleAdsClient, suite: MarketingClient, merchant?: MerchantClient, business?: BusinessProfileClient): void {
  const tool = (name: string, title: string, description: string, schema: Record<string, z.ZodType>, action: (args: Args) => Promise<unknown>) => {
    server.registerTool(name, { title, description, inputSchema: schema }, async args => result(await action(args)));
  };
  const query = (a: Args, sql: string) => ads.searchStream(sql, a.customerId as string | undefined);
  const mc = () => { if (!merchant) throw new Error("Merchant indisponivel."); return merchant; };
  const bp = () => { if (!business) throw new Error("Business Profile indisponivel."); return business; };

  tool("marketing_capabilities", "Diagnostico das integracoes de marketing", "Informa credenciais configuradas e passos pendentes. Configurado nao significa que todas as APIs ou contas estao autorizadas.", {}, async () => suite.status());
  tool("ads_list_assets", "Biblioteca de criativos Ads", "Lista imagens, videos YouTube, textos e tipos de assets existentes na conta.", { ...customer, ...limits }, a => query(a, `SELECT asset.resource_name, asset.id, asset.name, asset.type, asset.image_asset.full_size.url, asset.youtube_video_asset.youtube_video_id, asset.text_asset.text FROM asset LIMIT ${a.limit}`));
  tool("ads_asset_performance", "Desempenho de criativos", "Metricas de assets associados a campanhas no periodo; recursos de video/imagem podem ter cobertura diferente por tipo de campanha.", { ...customer, ...limits, startDate: date(), endDate: date() }, a => query(a, `SELECT campaign.id, campaign.name, asset.id, asset.name, campaign_asset.field_type, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM campaign_asset WHERE segments.date BETWEEN '${a.startDate}' AND '${a.endDate}' LIMIT ${a.limit}`));
  tool("ads_policy_diagnostics", "Triagem de anuncios reprovados", "Retorna estado de revisao, aprovacao e politicas por anuncio para diagnostico pelo LLM.", { ...customer, ...limits }, a => query(a, `SELECT campaign.name, ad_group.name, ad_group_ad.resource_name, ad_group_ad.status, ad_group_ad.policy_summary.approval_status, ad_group_ad.policy_summary.review_status, ad_group_ad.policy_summary.policy_topic_entries FROM ad_group_ad LIMIT ${a.limit}`));
  tool("ads_list_recommendations", "Recomendacoes do Google Ads", "Consulta recomendacoes; nao aplica nem altera orcamentos.", { ...customer, ...limits }, a => query(a, `SELECT recommendation.resource_name, recommendation.type, recommendation.dismissed, recommendation.campaign, recommendation.impact FROM recommendation LIMIT ${a.limit}`));
  tool("ads_apply_recommendations", "Aplicar ou dispensar recomendacoes", "Aplica/dispensa recomendacoes com operacoes da API. Simulacao local por padrao, nao validacao Google. Aplicar pode mudar lances e orcamentos; revise operacoes antes de executar.", { ...customer, ...write, action: z.enum(["apply", "dismiss"]), operations: z.array(obj).min(1).max(100) }, async a => {
    const operations = a.operations as Args[]; assertMutationConfirmed(operations, Boolean(a.validateOnly), a.confirmWrite as string | undefined);
    if (a.validateOnly) return simulation("recommendations", a);
    return ads.marketingAction(a.action === "apply" ? "recommendations:apply" : "recommendations:dismiss", { operations }, a.customerId as string | undefined);
  });
  tool("ads_list_experiments", "Experimentos de publicidade", "Lista experimentos, status e tipo; criacao de experiment/experimentArm usa mutate_google_ads com validacao padrao.", { ...customer, ...limits }, a => query(a, `SELECT experiment.resource_name, experiment.name, experiment.status, experiment.type FROM experiment LIMIT ${a.limit}`));
  tool("ads_upload_image", "Enviar imagem para anuncios", "Cria ImageAsset de PNG/JPEG Base64 ate 5 MiB. Nao publica anuncio. Simula por padrao; nao e possivel editar imagem imutavel ja enviada.", { ...customer, ...write, name: z.string().min(1).max(128), mimeType: z.enum(["image/jpeg", "image/png"]), data: z.string().max(7_000_000) }, async a => {
    const binary = atob(String(a.data));
    if (binary.length > 5 * 1024 * 1024 || binary.length < 8) throw new Error("Imagem deve ter entre 8 bytes e 5 MiB.");
    const png = binary.startsWith("\x89PNG\r\n\x1a\n"); const jpeg = binary.charCodeAt(0) === 255 && binary.charCodeAt(1) === 216;
    if (a.mimeType === "image/png" ? !png : !jpeg) throw new Error("Conteudo nao corresponde ao mimeType.");
    const operations = [{ assetOperation: { create: { name: a.name, imageAsset: { data: a.data } } } }];
    assertMutationConfirmed(operations, Boolean(a.validateOnly), a.confirmWrite as string | undefined);
    if (a.validateOnly) return { ...simulation("upload_image", { name: a.name, mimeType: a.mimeType }), bytes: binary.length };
    return ads.mutate(operations, { customerId: a.customerId as string | undefined, validateOnly: false, imageUpload: true });
  });
  tool("ads_link_asset", "Associar criativo a publicidade", "Associa asset a campanha, grupo ou asset group Performance Max. Simula na API por padrao. Nao ativa campanhas.", { ...customer, ...write, level: z.enum(["campaign", "adGroup", "assetGroup"]), parent: resource, asset: resource, fieldType: z.string().regex(/^[A-Z_]+$/) }, async a => {
    const allowedParent = { campaign: "campaigns", adGroup: "adGroups", assetGroup: "assetGroups" }[String(a.level)];
    if (!String(a.parent).includes(`/${allowedParent}/`) || !String(a.asset).includes("/assets/")) throw new Error("Parent ou asset invalido para o nivel.");
    if (String(a.parent).split("/")[1] !== String(a.asset).split("/")[1]) throw new Error("Parent e asset precisam pertencer ao mesmo customer.");
    const operations = [{ [`${a.level}AssetOperation`]: { create: { [String(a.level)]: a.parent, asset: a.asset, fieldType: a.fieldType } } }];
    assertMutationConfirmed(operations, Boolean(a.validateOnly), a.confirmWrite as string | undefined);
    return ads.mutate(operations, { customerId: a.customerId as string | undefined, validateOnly: Boolean(a.validateOnly) });
  });

  tool("merchant_account_diagnostics", "Diagnostico de conta Merchant", "Erros da conta, explicacoes e acoes de resolucao. Leitura POST sem alterar catalogo.", { accountId: z.string().regex(/^\d+$/), languageCode: z.string().default("pt-BR") }, a => mc().rawRequest("POST", `issueresolution/v1/accounts/${a.accountId}:renderaccountissues`, { languageCode: a.languageCode }, {}));
  tool("merchant_product_diagnostics", "Diagnostico de produto Merchant", "Explica problemas de um produto e caminhos de resolucao.", { name: z.string().regex(/^accounts\/\d+\/products\/[A-Za-z0-9_~.-]+$/), languageCode: z.string().default("pt-BR") }, a => mc().rawRequest("POST", `issueresolution/v1/${a.name}:renderproductissues`, { languageCode: a.languageCode }, {}));
  tool("merchant_product_status_summary", "Resumo de aprovacao do catalogo", "Lista estatisticas agregadas de status de produtos.", { accountId: z.string().regex(/^\d+$/), ...page }, a => mc().rawRequest("GET", `issueresolution/v1/accounts/${a.accountId}/aggregateProductStatuses`, { pageSize: a.pageSize, pageToken: a.pageToken }));
  tool("merchant_market_insights", "Inteligencia comercial Merchant", "Consulta produtos, desempenho ou sugestoes de precos. Desempenho exige startDate/endDate. Outros relatorios avancados usam merchant_search_reports com MerchantQL oficial; elegibilidade varia por conta.", { report: z.enum(["product_view", "product_performance_view", "price_insights_product_view"]), accountId: z.string().regex(/^\d+$/).optional(), startDate: date().optional(), endDate: date().optional(), ...limits }, a => mc().searchReports(merchantReportQuery(a), a.accountId as string | undefined));
  tool("merchant_notification_subscriptions", "Assinaturas de eventos Merchant", "Lista assinaturas existentes. Criacao usa merchant_api_request apos configurar receptor HTTPS autenticado.", { accountId: z.string().regex(/^\d+$/), ...page }, a => mc().rawRequest("GET", `notifications/v1/accounts/${a.accountId}/notificationsubscriptions`, { pageSize: a.pageSize, pageToken: a.pageToken }));
  tool("merchant_product_studio", "Product Studio: imagem e texto", "Gera titulos/descricoes, remove fundo, troca cenario ou melhora resolucao de produto. Requer elegibilidade/alpha Google. Simulacao local por padrao; nao altera produto automaticamente.", { ...write, accountId: z.string().regex(/^\d+$/), action: z.enum(["generateProductTextSuggestions", "generateProductImageBackground", "removeProductImageBackground", "upscaleProductImage"]), body: obj }, async a => {
    confirm(Boolean(a.validateOnly), a.confirmWrite, "CONFIRM_GOOGLE_MERCHANT_WRITE");
    const suffix = a.action === "generateProductTextSuggestions" ? `:${a.action}` : `/generatedImages:${a.action}`;
    return mc().rawRequest("POST", `productstudio/v1alpha/accounts/${a.accountId}${suffix}`, {}, a.body, Boolean(a.validateOnly));
  });

  tool("business_list_reviews", "Ler avaliacoes do Perfil da Empresa", "Lista avaliacoes e respostas para triagem e redacao pelo LLM.", { location, ...page }, a => bp().request("business", "GET", `${a.location}/reviews`, { pageSize: a.pageSize, pageToken: a.pageToken }));
  tool("business_reply_review", "Responder avaliacao", "Publica resposta do proprietario. Simula por padrao.", { ...write, reviewName: z.string().regex(/^accounts\/[^/]+\/locations\/[^/]+\/reviews\/[^/]+$/), comment: z.string().min(1).max(4096) }, async a => {
    confirm(Boolean(a.validateOnly), a.confirmWrite, "CONFIRM_GOOGLE_BUSINESS_WRITE");
    return bp().safeRequest("business", "PUT", `${a.reviewName}/reply`, {}, { comment: a.comment }, Boolean(a.validateOnly));
  });
  tool("business_list_posts", "Ler publicacoes da ficha", "Lista ofertas, novidades e eventos da ficha.", { location, ...page }, a => bp().request("business", "GET", `${a.location}/localPosts`, { pageSize: a.pageSize, pageToken: a.pageToken }));
  tool("business_publish_post", "Publicar na ficha Google", "Cria post, oferta ou evento com texto e midia. Simula por padrao.", { ...write, location, post: obj }, async a => {
    confirm(Boolean(a.validateOnly), a.confirmWrite, "CONFIRM_GOOGLE_BUSINESS_WRITE");
    return bp().safeRequest("business", "POST", `${a.location}/localPosts`, {}, a.post as Args, Boolean(a.validateOnly));
  });
  tool("business_list_media", "Ler fotos e videos da ficha", "Lista midia da ficha para auditoria de imagem e marca.", { location, ...page }, a => bp().request("business", "GET", `${a.location}/media`, { pageSize: a.pageSize, pageToken: a.pageToken }));
  tool("business_publish_media", "Adicionar midia na ficha", "Publica foto/video a partir do schema MediaItem da API. Simula por padrao.", { ...write, location, media: obj }, async a => {
    confirm(Boolean(a.validateOnly), a.confirmWrite, "CONFIRM_GOOGLE_BUSINESS_WRITE");
    return bp().safeRequest("business", "POST", `${a.location}/media`, {}, a.media as Args, Boolean(a.validateOnly));
  });
  tool("business_local_performance", "Desempenho local diario", "Le metricas diarias de pesquisa/Maps, cliques, rotas e cardapio. Nao representa ranking por bairro.", { locationId: z.string().regex(/^\d+$/), metric: z.enum(["BUSINESS_IMPRESSIONS_DESKTOP_MAPS", "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", "BUSINESS_IMPRESSIONS_MOBILE_MAPS", "BUSINESS_IMPRESSIONS_MOBILE_SEARCH", "WEBSITE_CLICKS", "CALL_CLICKS", "BUSINESS_DIRECTION_REQUESTS", "BUSINESS_FOOD_MENU_CLICKS"]), startDate: date(), endDate: date() }, a => {
    const from = String(a.startDate).split("-").map(Number); const to = String(a.endDate).split("-").map(Number);
    return bp().request("performance", "GET", `locations/${a.locationId}:getDailyMetricsTimeSeries`, { dailyMetric: a.metric, "dailyRange.startDate.year": from[0], "dailyRange.startDate.month": from[1], "dailyRange.startDate.day": from[2], "dailyRange.endDate.year": to[0], "dailyRange.endDate.month": to[1], "dailyRange.endDate.day": to[2] });
  });
  tool("business_get_notifications", "Ler configuracao de notificacoes locais", "Consulta topico Pub/Sub e tipos de eventos inscritos para novas avaliacoes e atualizacoes.", { accountId: z.string().regex(/^[A-Za-z0-9_-]+$/) }, a => bp().request("notifications", "GET", `accounts/${a.accountId}/notificationSetting`));
  tool("business_set_notifications", "Configurar notificacoes locais", "Vincula um topico Pub/Sub existente. Requer topico, IAM e assinante configurados. Simula por padrao; nao cria infraestrutura Google.", { ...write, accountId: z.string().regex(/^[A-Za-z0-9_-]+$/), topic: z.string().regex(/^projects\/[^/]+\/topics\/[^/]+$/), notificationTypes: z.array(z.enum(["NEW_REVIEW", "UPDATED_REVIEW", "NEW_CUSTOMER_MEDIA", "GOOGLE_UPDATE", "DUPLICATE_LOCATION", "VOICE_OF_MERCHANT_UPDATED"])) }, async a => {
    confirm(Boolean(a.validateOnly), a.confirmWrite, "CONFIRM_GOOGLE_BUSINESS_WRITE");
    return bp().safeRequest("notifications", "PATCH", `accounts/${a.accountId}/notificationSetting`, { updateMask: "pubsubTopic,notificationTypes" }, { name: `accounts/${a.accountId}/notificationSetting`, pubsubTopic: a.topic, notificationTypes: a.notificationTypes }, Boolean(a.validateOnly));
  });

  tool("ga4_list_properties", "GA4: contas e propriedades", "Lista contas/propriedades acessiveis pelo novo consentimento Google Marketing.", { pageSize: z.number().int().min(1).max(200).default(100), pageToken: z.string().optional() }, a => suite.request("analyticsAdmin", "GET", "accountSummaries", undefined, a));
  tool("ga4_report", "GA4: analisar visitas e vendas", "Relatorio GA4 com dimensoes, metricas, filtros, paginacao e ordenacao oficiais. Nao altera eventos.", { propertyId: z.string().regex(/^\d+$/), body: obj }, a => suite.request("analyticsData", "POST", `properties/${a.propertyId}:runReport`, a.body as Args));
  tool("ga4_realtime_report", "GA4: visitantes em tempo real", "Relatorio em tempo real do GA4.", { propertyId: z.string().regex(/^\d+$/), body: obj }, a => suite.request("analyticsData", "POST", `properties/${a.propertyId}:runRealtimeReport`, a.body as Args));
  tool("ga4_metadata", "GA4: dimensoes e metricas", "Lista campos disponiveis para evitar consultas invalidas.", { propertyId: z.string().regex(/^\d+$/) }, a => suite.request("analyticsData", "GET", `properties/${a.propertyId}/metadata`));
  tool("gtm_request", "GTM: auditar e administrar tags", "Contas, containers, workspaces, tags, gatilhos, variaveis e versoes. GET leitura; demais metodos simulam localmente. Publicacao exige CONFIRM_GOOGLE_TAG_MANAGER_PUBLISH.", { ...write, method: z.enum(["GET", "POST", "PUT", "DELETE"]), path: z.string().max(500), query: obj.default({}), body: obj.optional() }, async a => {
    const mutating = a.method !== "GET";
    const phrase = String(a.path).endsWith(":publish") ? "CONFIRM_GOOGLE_TAG_MANAGER_PUBLISH" : a.method === "DELETE" ? "CONFIRM_GOOGLE_TAG_MANAGER_DELETE" : "CONFIRM_GOOGLE_TAG_MANAGER_WRITE";
    if (mutating) confirm(Boolean(a.validateOnly), a.confirmWrite, phrase);
    return suite.request("tagManager", String(a.method), String(a.path), a.body as Args | undefined, a.query as Args, mutating && Boolean(a.validateOnly));
  });
  tool("data_manager_ingest", "Data Manager: publicos e conversoes CRM", "Envia/remove membros de audiencia ou envia eventos. Recebe schema oficial com destinos, consentimento e identificadores normalizados/hasheados. Simulacao local por padrao; validateOnGoogle envia apenas validacao Google.", { ...write, action: z.enum(["audienceMembers:ingest", "audienceMembers:remove", "events:ingest"]), body: obj, validateOnGoogle: z.boolean().default(false) }, async a => {
    confirm(Boolean(a.validateOnly), a.confirmWrite, a.action === "audienceMembers:remove" ? "CONFIRM_GOOGLE_DATA_MANAGER_DELETE" : "CONFIRM_GOOGLE_DATA_MANAGER_WRITE");
    return suite.request("dataManager", "POST", String(a.action), { ...(a.body as Args), validateOnly: Boolean(a.validateOnly) }, {}, Boolean(a.validateOnly) && !a.validateOnGoogle);
  });
  tool("data_manager_request_status", "Data Manager: diagnostico de envio", "Consulta processamento assincrono pelo requestId devolvido pela API; resultado pode demorar.", { requestId: z.string().min(1).max(300) }, a => suite.request("dataManager", "GET", "requestStatus:retrieve", undefined, { requestId: a.requestId }));

  tool("pagespeed_audit", "Auditar pagina de anuncio ou cardapio", "PageSpeed/Lighthouse: performance, SEO, acessibilidade e boas praticas. Pode exigir GOOGLE_PUBLIC_API_KEY por quota.", { url: z.string().url(), strategy: z.enum(["mobile", "desktop"]).default("mobile") }, async a => {
    const raw = await suite.publicApi("pagespeed", a) as { lighthouseResult?: { categories?: unknown; audits?: Record<string, { id: string; title: string; score: number | null; displayValue?: string; description?: string }> }; loadingExperience?: unknown };
    const audits = Object.values(raw.lighthouseResult?.audits ?? {}).filter(x => x.score !== null && x.score < 0.9).slice(0, 40);
    return { categories: raw.lighthouseResult?.categories, issues: audits, fieldData: raw.loadingExperience };
  });
  tool("crux_metrics", "Experiencia real dos visitantes", "Core Web Vitals reais por URL/origin e dispositivo. Requer chave API; sites de baixo trafego podem nao ter dados.", { url: z.string().url(), formFactor: z.enum(["PHONE", "DESKTOP", "TABLET"]).default("PHONE") }, a => suite.publicApi("crux", a));
  tool("maps_search_places", "Pesquisar estabelecimentos locais", "Places Text Search para pesquisa local; nao e ranking exato de SERP. Exige chave Maps/faturamento e respeita atribuicao Google.", { textQuery: z.string().min(1).max(500), languageCode: z.string().default("pt-BR"), regionCode: z.string().default("BR"), pageSize: z.number().int().min(1).max(20).default(10), pageToken: z.string().optional() }, a => suite.publicApi("placesSearch", a));
  tool("maps_place_details", "Detalhes de estabelecimento", "Consulta endereco, horario, nota e link Maps. Dados sujeitos as regras de armazenamento/atribuicao Places.", { placeId: z.string().min(1).max(300) }, a => suite.publicApi("placeDetails", a));
  tool("youtube_list_channel", "YouTube: canal autorizado", "Lista canal do usuario conectado, estatisticas e configuracoes basicas.", {}, () => suite.request("youtube", "GET", "channels", undefined, { part: "snippet,statistics,contentDetails", mine: true }));
  tool("youtube_list_videos", "YouTube: pesquisar videos do canal", "Lista videos do canal autorizado; suporta pesquisa textual e pagina.", { query: z.string().default(""), pageSize: z.number().int().min(1).max(50).default(50), pageToken: z.string().optional() }, a => suite.request("youtube", "GET", "search", undefined, { part: "snippet", forMine: true, type: "video", q: a.query, maxResults: a.pageSize, pageToken: a.pageToken }));
  tool("youtube_update_video", "YouTube: editar ou agendar video", "Atualiza snippet/status de video existente. Agendamento exige status privado e publishAt futuro. Simula por padrao.", { ...write, video: obj, part: z.string().default("snippet,status") }, async a => {
    confirm(Boolean(a.validateOnly), a.confirmWrite, "CONFIRM_GOOGLE_YOUTUBE_WRITE");
    return suite.request("youtube", "PUT", "videos", a.video as Args, { part: a.part }, Boolean(a.validateOnly));
  });
  tool("youtube_comments", "YouTube: comentarios e respostas", "Lista comentarios de video ou responde a comentario. Simulacao local nas escritas.", { ...write, action: z.enum(["list", "reply"]), videoId: z.string().optional(), parentId: z.string().optional(), text: z.string().max(10000).optional(), ...page }, a => {
    if (a.action === "list") return suite.request("youtube", "GET", "commentThreads", undefined, { part: "snippet", videoId: a.videoId, maxResults: a.pageSize, pageToken: a.pageToken });
    if (!a.parentId || !a.text) throw new Error("parentId e text obrigatorios para responder.");
    confirm(Boolean(a.validateOnly), a.confirmWrite, "CONFIRM_GOOGLE_YOUTUBE_WRITE");
    return suite.request("youtube", "POST", "comments", { snippet: { parentId: a.parentId, textOriginal: a.text } }, { part: "snippet" }, Boolean(a.validateOnly));
  });
  tool("youtube_analytics", "YouTube: desempenho dos videos", "Relatorios por periodo, metricas, dimensoes, filtros e ordenacao do canal autorizado.", { startDate: date(), endDate: date(), metrics: z.string().default("views,estimatedMinutesWatched"), dimensions: z.string().optional(), filters: z.string().optional(), maxResults: z.number().int().min(1).max(200).default(100) }, a => suite.request("youtubeAnalytics", "GET", "reports", undefined, { ids: "channel==MINE", ...a }));

  server.registerTool("gemini_generate_image", { title: "Gerar ou editar imagem com Gemini", description: "Modelo informado pelo usuario, prompt e referencia opcional. Simula por padrao; execucao pode gerar cobranca. Exige GOOGLE_GENAI_API_KEY e CONFIRM_GOOGLE_MEDIA_GENERATION. Retorna midia nativa ao LLM.", inputSchema: { model: z.string().min(1), prompt: z.string().min(1).max(20000), reference: z.object({ mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]), data: z.string().max(7_000_000) }).optional(), ...write } }, async a => {
    confirm(a.validateOnly, a.confirmWrite, "CONFIRM_GOOGLE_MEDIA_GENERATION");
    if (a.validateOnly) return result(simulation("gemini_generate_image", { model: a.model, referenceProvided: Boolean(a.reference) }));
    const generated = await suite.generateImage(a.model, a.prompt, a.reference) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> } }> };
    const parts = generated.candidates?.flatMap(x => x.content?.parts ?? []) ?? [];
    const content: Array<{ type: "text"; text: string } | { type: "image"; mimeType: string; data: string }> = [];
    for (const part of parts) { if (part.text) content.push({ type: "text", text: part.text }); if (part.inlineData) content.push({ type: "image", ...part.inlineData }); }
    return content.length ? { content } : result(generated);
  });
}
function date() { return z.string().regex(/^\d{4}-\d{2}-\d{2}$/); }
export function merchantReportQuery(a: Args): string {
  const fields: Record<string, string> = {
    product_view: "id, offer_id, title, aggregated_reporting_context_status, item_issues",
    product_performance_view: "offer_id, impressions, clicks, click_through_rate",
    price_insights_product_view: "id, title, price, suggested_price, predicted_impressions_change_fraction, predicted_clicks_change_fraction, predicted_conversions_change_fraction"
  };
  const report = String(a.report);
  if (!fields[report]) throw new Error("Relatorio Merchant desconhecido.");
  let where = "";
  if (report === "product_performance_view") {
    if (![a.startDate, a.endDate].every(value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) || String(a.startDate) > String(a.endDate)) throw new Error("Informe startDate/endDate validos e ordenados.");
    where = ` WHERE date BETWEEN '${a.startDate}' AND '${a.endDate}'`;
  }
  const limit = Number(a.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error("Limite Merchant invalido.");
  return `SELECT ${fields[report]} FROM ${report}${where} LIMIT ${limit}`;
}
export function confirm(validateOnly: boolean, actual: unknown, expected: string): void { if (!validateOnly && actual !== expected) throw new Error(`Use confirmWrite=${expected}.`); }
function simulation(operation: string, input: unknown) { return { ok: true, validateOnly: true, validation: "local_only_not_google_validated", operation, input }; }
function result(value: unknown) { return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] }; }
