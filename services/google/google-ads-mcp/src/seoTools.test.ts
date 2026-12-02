import { test } from "node:test";
import assert from "node:assert/strict";
import { GoogleAdsClient } from "./googleAdsClient.js";
import { SearchConsoleClient } from "./searchConsoleClient.js";
import worker from "./worker.js";

const config = { apiVersion: "v24", clientId: "test-client", clientSecret: "test-secret", refreshToken: "test-refresh", developerToken: "test-developer", customerId: "1234567890" };

test("Planejador usa endpoints dedicados e permite apenas acoes conhecidas", async (t) => {
  const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("oauth2")) return Response.json({ access_token: "test-access", expires_in: 3600 });
    requests.push({ url, body: JSON.parse(String(init?.body)) });
    return Response.json({ results: [] });
  });
  const ads = new GoogleAdsClient(config);
  await ads.keywordPlanning("generateKeywordIdeas", { keywordSeed: { keywords: ["restaurante"] } });
  await ads.keywordPlanning("generateKeywordHistoricalMetrics", { keywords: ["restaurante"] });
  await ads.keywordPlanning("generateKeywordForecastMetrics", { campaign: {} });
  await ads.keywordPlanning("generateAdGroupThemes", { keywords: ["restaurante"], adGroups: ["customers/1234567890/adGroups/1"] });
  assert.ok(requests.every(r => /\/customers\/1234567890:generate/.test(r.url)));
  await ads.mutateKeywordPlan("keywordPlans", [{ create: { name: "Simulacao" } }], true);
  assert.match(requests.at(-1)!.url, /keywordPlans:mutate$/);
  assert.equal(requests.at(-1)!.body.validateOnly, true);
  await assert.rejects(ads.mutateKeywordPlan("https://outside.invalid", [], true), /invalido/);
});

test("Search Console simula escrita sem OAuth e nao confunde inspecao com alteracao", async (t) => {
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const url = String(input); requests.push(url);
    if (url.includes("oauth2")) return Response.json({ access_token: "test-access" });
    return Response.json({ ok: true });
  });
  const sc = new SearchConsoleClient(config);
  await sc.manageSite("sc-domain:example.com", false, true);
  await sc.sitemaps("https://example.com/", "PUT", "https://example.com/sitemap.xml", undefined, true);
  assert.equal(requests.length, 0);
  await sc.inspect("sc-domain:example.com", "https://example.com/menu", "pt-BR");
  assert.equal(requests.at(-1), "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect");
  await sc.getSite("https://example.com/");
  assert.match(requests.at(-1)!, /webmasters\/v3\/sites\/https%3A%2F%2Fexample.com%2F$/);
  await assert.rejects(sc.getSite("file:///etc/passwd"), /HTTP/);
});

test("Novas ferramentas sao iguais para GPT e Claude, com bloqueio de escrita", async () => {
  const env = { MCP_BEARER_TOKEN: "test-bearer", GOOGLE_ADS_CLIENT_ID: "id", GOOGLE_ADS_CLIENT_SECRET: "secret", GOOGLE_ADS_REFRESH_TOKEN: "refresh", GOOGLE_ADS_DEVELOPER_TOKEN: "dev", GOOGLE_ADS_CUSTOMER_ID: "1234567890" };
  async function rpc(path: string, method: string, params: unknown) {
    const response = await worker.fetch(new Request(`https://example.test${path}`, { method: "POST", headers: { authorization: `Bearer ${env.MCP_BEARER_TOKEN}`, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }), env);
    const data = (await response.text()).split("\n").find(line => line.startsWith("data: "))!.slice(6);
    return JSON.parse(data);
  }
  const gpt = await rpc("/mcp", "tools/list", {});
  const claude = await rpc("/claude/mcp", "tools/list", {});
  assert.equal(gpt.result.tools.length, 86);
  assert.equal(new Set(gpt.result.tools.map((tool: { name: string }) => tool.name)).size, 86);
  assert.deepEqual(gpt.result.tools.map((tool: { name: string }) => tool.name), claude.result.tools.map((tool: { name: string }) => tool.name));
  const blocked = await rpc("/mcp", "tools/call", { name: "search_console_submit_sitemap", arguments: { siteUrl: "https://example.com/", feedPath: "https://example.com/sitemap.xml", validateOnly: false } });
  assert.equal(blocked.result.isError, true);
  assert.match(blocked.result.content[0].text, /CONFIRM_GOOGLE_SEARCH_CONSOLE_WRITE/);
  const simulation = await rpc("/mcp", "tools/call", { name: "search_console_submit_sitemap", arguments: { siteUrl: "https://example.com/", feedPath: "https://example.com/sitemap.xml" } });
  assert.equal(JSON.parse(simulation.result.content[0].text).validateOnly, true);
});

test("Setup OAuth exige autenticacao e nao aceita sessao forjada", async () => {
  const env = { MCP_BEARER_TOKEN: "test-bearer", GOOGLE_ADS_CLIENT_ID: "id", GOOGLE_ADS_CLIENT_SECRET: "secret" };
  const url = "https://example.test/setup/search-console/complete";
  const request = (auth: boolean) => new Request(url, { method: "POST", headers: { "content-type": "application/json", ...(auth ? { authorization: "Bearer test-bearer" } : {}) }, body: JSON.stringify({ setupSession: "forged.session", state: "x", code: "fake" }) });
  assert.equal((await worker.fetch(request(false), env)).status, 401);
  assert.equal((await worker.fetch(request(true), env)).status, 400);
});
