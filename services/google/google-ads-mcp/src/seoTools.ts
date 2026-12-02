import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { GoogleAdsClient } from "./googleAdsClient.js";
import { SearchConsoleClient } from "./searchConsoleClient.js";
import { assertMutationConfirmed } from "./mutationGuard.js";

const json = z.record(z.string(), z.unknown());
const customer = { customerId: z.string().optional() };
const mutation = { validateOnly: z.boolean().default(true), confirmWrite: z.string().optional() };
const targeting = {
  ...customer,
  language: z.string().default("languageConstants/1014").describe("Resource name do idioma; 1014 = portugues."),
  geoTargetConstants: z.array(z.string()).max(10).default(["geoTargetConstants/2076"]).describe("Locais; 2076 = Brasil. [] = todos."),
  keywordPlanNetwork: z.enum(["GOOGLE_SEARCH", "GOOGLE_SEARCH_AND_PARTNERS"]).default("GOOGLE_SEARCH"),
  historicalMetricsOptions: json.optional()
};

export function registerSeoTools(server: McpServer, ads: GoogleAdsClient, sc: SearchConsoleClient): void {
  server.registerTool("keyword_generate_ideas", {
    title: "Planejador: descobrir palavras-chave",
    description: "Ideias por palavras, URL ou site inteiro; volumes, concorrencia e lances. Nao cria nem ativa campanhas. Retorna nextPageToken.",
    inputSchema: { ...targeting, keywords: z.array(z.string().min(1)).max(20).default([]), url: z.string().url().optional(), entireSite: z.boolean().default(false), includeAdultKeywords: z.boolean().default(false), pageSize: z.number().int().min(1).max(10000).default(100), pageToken: z.string().optional(), keywordAnnotation: z.array(z.enum(["KEYWORD_CONCEPT"])).default([]), aggregateMetrics: json.optional() }
  }, async ({ customerId, keywords, url, entireSite, ...body }) => {
    if (!keywords.length && !url) throw new Error("Informe keywords ou url.");
    if (entireSite && (!url || keywords.length)) throw new Error("entireSite exige apenas url.");
    const seed = entireSite ? { siteSeed: { site: url } } : url && keywords.length ? { keywordAndUrlSeed: { keywords, url } } : url ? { urlSeed: { url } } : { keywordSeed: { keywords } };
    return result(await ads.keywordPlanning("generateKeywordIdeas", { ...body, ...seed }, customerId));
  });
  server.registerTool("keyword_historical_metrics", {
    title: "Planejador: volumes e metricas historicas",
    description: "Volume mensal, sazonalidade, concorrencia, CPC e lances para ate 10000 termos; segmentacao geografica e idioma.",
    inputSchema: { ...targeting, keywords: z.array(z.string().min(1)).min(1).max(10000), includeAdultKeywords: z.boolean().default(false), aggregateMetrics: json.optional() }
  }, async ({ customerId, ...body }) => result(await ads.keywordPlanning("generateKeywordHistoricalMetrics", body, customerId)));
  server.registerTool("keyword_forecast_metrics", {
    title: "Planejador: prever desempenho",
    description: "Simula custo, cliques ou conversoes sem criar campanha. Schema v24+: campaign com languageConstants, geoTargetConstants, adGroups[].keywords e biddingStrategy (manualCpcBiddingStrategy, maximizeClicksBiddingStrategy ou maximizeConversionsBiddingStrategy). Valores monetarios em micros. forecastPeriod no futuro.",
    inputSchema: { ...customer, campaign: json, forecastPeriod: z.object({ startDate: z.string(), endDate: z.string() }).optional(), currencyCode: z.string().length(3).optional() }
  }, async ({ customerId, ...body }) => result(await ads.keywordPlanning("generateKeywordForecastMetrics", body, customerId)));
  server.registerTool("keyword_ad_group_themes", {
    title: "Planejador: agrupar termos por tema",
    description: "Sugere em quais grupos existentes agrupar palavras-chave, sem alterar campanhas. Exige resource names de adGroups da conta.",
    inputSchema: { ...customer, keywords: z.array(z.string().min(1)).min(1).max(10000), adGroups: z.array(z.string().regex(/^customers\/\d+\/adGroups\/\d+$/)).min(1).max(1000) }
  }, async ({ customerId, ...body }) => result(await ads.keywordPlanning("generateAdGroupThemes", body, customerId)));
  server.registerTool("keyword_suggest_locations", {
    title: "Planejador: pesquisar localidades",
    description: "Localiza IDs geoTargetConstants de cidades, estados e paises para segmentar a pesquisa de palavras-chave.",
    inputSchema: { names: z.array(z.string().min(1)).min(1).max(25), countryCode: z.string().length(2).default("BR"), locale: z.string().default("pt") }
  }, async ({ names, countryCode, locale }) => result(await ads.suggestGeoTargets(names, countryCode, locale)));
  server.registerTool("keyword_list_languages", {
    title: "Planejador: listar idiomas",
    description: "Lista constantes de idiomas disponiveis no Google Ads.",
    inputSchema: customer
  }, async ({ customerId }) => result(await ads.searchStream("SELECT language_constant.resource_name, language_constant.name, language_constant.code FROM language_constant", customerId)));
  server.registerTool("keyword_list_plans", {
    title: "Planejador: listar planos salvos",
    description: "Lista os KeywordPlan salvos na conta. Para detalhes de grupos, termos e campanhas use run_readonly_gaql.",
    inputSchema: { ...customer, limit: z.number().int().min(1).max(1000).default(100) }
  }, async ({ customerId, limit }) => result(await ads.searchStream(`SELECT keyword_plan.resource_name, keyword_plan.id, keyword_plan.name FROM keyword_plan LIMIT ${limit}`, customerId)));
  server.registerTool("keyword_plan_mutate", {
    title: "Planejador: criar, editar ou excluir planos",
    description: "Gerencia planos, campanhas planejadas, grupos e palavras positivas/negativas nos servicos dedicados. Simula por padrao; CONFIRM_GOOGLE_ADS_WRITE ou CONFIRM_GOOGLE_ADS_DELETE. Nao ativa anuncios reais.",
    inputSchema: { ...customer, ...mutation, resource: z.enum(["keywordPlans", "keywordPlanCampaigns", "keywordPlanAdGroups", "keywordPlanAdGroupKeywords", "keywordPlanCampaignKeywords"]), operations: z.array(json).min(1).max(1000) }
  }, async ({ customerId, validateOnly, confirmWrite, resource, operations }) => {
    assertMutationConfirmed(operations, validateOnly, confirmWrite);
    return result(await ads.mutateKeywordPlan(resource, operations, validateOnly, customerId));
  });

  server.registerTool("search_console_list_sites", { title: "Search Console: listar propriedades", description: "Lista propriedades e nivel de permissao da conta Google autorizada.", inputSchema: {} }, async () => result(await sc.listSites()));
  server.registerTool("search_console_get_site", { title: "Search Console: consultar propriedade", description: "Consulta uma propriedade sc-domain:dominio ou URL-prefixo.", inputSchema: { siteUrl: z.string() } }, async ({ siteUrl }) => result(await sc.getSite(siteUrl)));
  server.registerTool("search_console_query", {
    title: "Search Console: desempenho organico",
    description: "Cliques, impressoes, CTR e posicao por consulta, pagina, pais, dispositivo, aparencia, data ou hora. Suporta filtros e paginacao; o Google retorna as linhas principais, nao garante todas.",
    inputSchema: {
      siteUrl: z.string(), startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      dimensions: z.array(z.enum(["country", "device", "page", "query", "searchAppearance", "date", "hour"])).default(["query"]),
      dimensionFilterGroups: z.array(json).default([]), type: z.enum(["web", "image", "video", "news", "discover", "googleNews"]).default("web"),
      aggregationType: z.enum(["auto", "byPage", "byProperty", "byNewsShowcasePanel"]).default("auto"), dataState: z.enum(["final", "all", "hourly_all"]).default("final"),
      rowLimit: z.number().int().min(1).max(25000).default(1000), startRow: z.number().int().min(0).default(0)
    }
  }, async ({ siteUrl, ...body }) => result(await sc.analytics(siteUrl, body)));
  server.registerTool("search_console_inspect_url", {
    title: "Search Console: inspecionar URL",
    description: "Le indexacao, rastreamento, canonical, robots e rich results do indice Google. Nao solicita indexacao nem executa teste ao vivo.",
    inputSchema: { siteUrl: z.string(), inspectionUrl: z.string().url(), languageCode: z.string().default("pt-BR") }
  }, async ({ siteUrl, inspectionUrl, languageCode }) => result(await sc.inspect(siteUrl, inspectionUrl, languageCode)));
  server.registerTool("search_console_list_sitemaps", {
    title: "Search Console: listar sitemaps", description: "Lista sitemaps enviados e erros; sitemapIndex opcional.",
    inputSchema: { siteUrl: z.string(), sitemapIndex: z.string().url().optional() }
  }, async ({ siteUrl, sitemapIndex }) => result(await sc.sitemaps(siteUrl, "GET", undefined, sitemapIndex)));
  server.registerTool("search_console_get_sitemap", {
    title: "Search Console: consultar sitemap", description: "Consulta processamento, erros e URLs enviadas de um sitemap.",
    inputSchema: { siteUrl: z.string(), feedPath: z.string().url() }
  }, async ({ siteUrl, feedPath }) => result(await sc.sitemaps(siteUrl, "GET", feedPath)));
  server.registerTool("search_console_submit_sitemap", {
    title: "Search Console: enviar sitemap", description: "Envia ou reenvia sitemap ao Google. Simula por padrao; escrita exige CONFIRM_GOOGLE_SEARCH_CONSOLE_WRITE.",
    inputSchema: { siteUrl: z.string(), feedPath: z.string().url(), ...mutation }
  }, async ({ siteUrl, feedPath, validateOnly, confirmWrite }) => {
    confirmSearchConsole(validateOnly, confirmWrite, false);
    return result(await sc.sitemaps(siteUrl, "PUT", feedPath, undefined, validateOnly));
  });
  server.registerTool("search_console_delete_sitemap", {
    title: "Search Console: remover sitemap", description: "Remove envio do sitemap no Search Console. Nao exclui o arquivo no site. Exige CONFIRM_GOOGLE_SEARCH_CONSOLE_DELETE.",
    inputSchema: { siteUrl: z.string(), feedPath: z.string().url(), ...mutation }
  }, async ({ siteUrl, feedPath, validateOnly, confirmWrite }) => {
    confirmSearchConsole(validateOnly, confirmWrite, true);
    return result(await sc.sitemaps(siteUrl, "DELETE", feedPath, undefined, validateOnly));
  });
  server.registerTool("search_console_manage_site", {
    title: "Search Console: adicionar ou remover propriedade", description: "Adiciona ou remove propriedade na conta autorizada; adicionar nao comprova automaticamente a propriedade. Simula por padrao; exige confirmacao de escrita/exclusao Search Console.",
    inputSchema: { siteUrl: z.string(), action: z.enum(["add", "remove"]), ...mutation }
  }, async ({ siteUrl, action, validateOnly, confirmWrite }) => {
    confirmSearchConsole(validateOnly, confirmWrite, action === "remove");
    return result(await sc.manageSite(siteUrl, action === "remove", validateOnly));
  });
}

function confirmSearchConsole(validateOnly: boolean, confirmation: string | undefined, remove: boolean): void {
  const expected = remove ? "CONFIRM_GOOGLE_SEARCH_CONSOLE_DELETE" : "CONFIRM_GOOGLE_SEARCH_CONSOLE_WRITE";
  if (!validateOnly && confirmation !== expected) throw new Error(`Operacao bloqueada. Use confirmWrite=${expected}.`);
}
function result(value: unknown) { return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] }; }
