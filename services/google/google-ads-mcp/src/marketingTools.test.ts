import test from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.js";
import { MarketingClient, assertPublicUrl, googleFetch } from "./marketingClient.js";
import { merchantReportQuery } from "./marketingTools.js";
import { assertAllowedPath } from "./businessProfileClient.js";
import { GoogleAdsClient } from "./googleAdsClient.js";

const env = { MCP_BEARER_TOKEN: "test-bearer", GOOGLE_ADS_CLIENT_ID: "id", GOOGLE_ADS_CLIENT_SECRET: "secret", GOOGLE_ADS_REFRESH_TOKEN: "refresh", GOOGLE_ADS_CUSTOMER_ID: "1234567890" };
async function call(name: string, args: Record<string, unknown> = {}) {
  const response = await worker.fetch(new Request("https://example.test/mcp", { method: "POST", headers: { authorization: "Bearer test-bearer", "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), env);
  const line = (await response.text()).split("\n").find(line => line.startsWith("data: "))!;
  return JSON.parse(line.slice(6)).result as { isError?: boolean; content: Array<{ text: string }> };
}

test("Marketing sem consentimento tem status claro e nao expoe secrets", async () => {
  const client = new MarketingClient({ GOOGLE_ADS_CLIENT_SECRET: "private-secret" });
  assert.equal((client.status() as { suiteOAuth: boolean }).suiteOAuth, false);
  assert.ok(!JSON.stringify(client.status()).includes("private-secret"));
  await assert.rejects(client.request("analyticsAdmin", "GET", "accountSummaries"), /aguarda consentimento/);
});

test("Simulacoes de marketing nao chamam Google nem exigem credenciais", async (t) => {
  t.mock.method(globalThis, "fetch", () => { throw new Error("unexpected external call"); });
  const cases = [
    ["merchant_upsert_product", { merchantAccountId: "1", dataSource: "accounts/1/dataSources/2", productInput: { offerId: "TEST" } }],
    ["merchant_patch_product", { name: "accounts/1/productInputs/pt~BR~TEST", dataSource: "accounts/1/dataSources/2", updateMask: "productAttributes.title", productInput: { productAttributes: { title: "Teste" } } }],
    ["merchant_delete_product", { name: "accounts/1/productInputs/pt~BR~TEST", dataSource: "accounts/1/dataSources/2" }],
    ["merchant_manage_data_source", { merchantAccountId: "1", action: "create", dataSource: { displayName: "Teste" } }],
    ["merchant_manage_data_source", { action: "patch", name: "accounts/1/dataSources/2", updateMask: "displayName", dataSource: { displayName: "Teste" } }],
    ["merchant_delete_data_source", { name: "accounts/1/dataSources/2" }],
    ["ads_apply_recommendations", { action: "apply", operations: [{ resourceName: "customers/1/recommendations/2" }] }],
    ["business_reply_review", { reviewName: "accounts/1/locations/2/reviews/3", comment: "Obrigado!" }],
    ["business_publish_post", { location: "accounts/1/locations/2", post: { summary: "Novidades" } }],
    ["business_publish_media", { location: "accounts/1/locations/2", media: { mediaFormat: "PHOTO" } }],
    ["merchant_product_studio", { accountId: "1", action: "removeProductImageBackground", body: {} }],
    ["gtm_request", { method: "POST", path: "accounts/1/containers/2/workspaces/3/tags", body: { name: "Teste" } }],
    ["data_manager_ingest", { action: "audienceMembers:ingest", body: { destinations: [] } }],
    ["youtube_update_video", { video: { id: "test", snippet: { title: "Teste" } } }],
    ["youtube_comments", { action: "reply", parentId: "test", text: "Obrigado!" }],
    ["gemini_generate_image", { model: "gemini-test", prompt: "Imagem teste" }]
  ] as const;
  for (const [name, args] of cases) {
    const result = await call(name, args);
    assert.ok(!result.isError, `${name}: ${result.content[0].text}`);
    assert.equal(JSON.parse(result.content[0].text).validateOnly, true, name);
  }
});

test("Escritas reais exigem confirmacao e publicacao GTM exige frase distinta", async (t) => {
  t.mock.method(globalThis, "fetch", () => { throw new Error("unexpected external call"); });
  for (const [name, args, phrase] of [
    ["merchant_upsert_product", { merchantAccountId: "1", dataSource: "accounts/1/dataSources/2", productInput: { offerId: "TEST" } }, "CONFIRM_GOOGLE_MERCHANT_WRITE"],
    ["merchant_delete_product", { name: "accounts/1/productInputs/pt~BR~TEST", dataSource: "accounts/1/dataSources/2", confirmWrite: "CONFIRM_GOOGLE_MERCHANT_WRITE" }, "CONFIRM_GOOGLE_MERCHANT_DELETE"],
    ["business_reply_review", { reviewName: "accounts/1/locations/2/reviews/3", comment: "Obrigado!" }, "CONFIRM_GOOGLE_BUSINESS_WRITE"],
    ["gtm_request", { method: "POST", path: "accounts/1/containers/2/versions/3:publish", confirmWrite: "CONFIRM_GOOGLE_TAG_MANAGER_WRITE" }, "CONFIRM_GOOGLE_TAG_MANAGER_PUBLISH"],
    ["data_manager_ingest", { action: "audienceMembers:remove", body: {} }, "CONFIRM_GOOGLE_DATA_MANAGER_DELETE"],
    ["gemini_generate_image", { model: "gemini-test", prompt: "Teste" }, "CONFIRM_GOOGLE_MEDIA_GENERATION"]
  ] as const) {
    const result = await call(name, { ...args, validateOnly: false });
    assert.equal(result.isError, true);
    assert.ok(result.content[0].text.includes(phrase));
  }
});

test("Validacao remota Data Manager usa validateOnly verdadeiro", async (t) => {
  let sent: Record<string, unknown> = {};
  const client = new MarketingClient({ ...env, GOOGLE_MARKETING_REFRESH_TOKEN: "test-refresh" });
  t.mock.method(globalThis, "fetch", async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).includes("oauth2")) return Response.json({ access_token: "test-access" });
    assert.equal(String(url), "https://datamanager.googleapis.com/v1/audienceMembers:ingest");
    sent = JSON.parse(String(init?.body)); return Response.json({ requestId: "test" });
  });
  await client.request("dataManager", "POST", "audienceMembers:ingest", { validateOnly: true });
  assert.equal(sent.validateOnly, true);
});

test("Caminhos permitidos abrangem GTM e rejeitam URL, travessia e caminhos codificados", async () => {
  const client = new MarketingClient({});
  for (const path of ["accounts", "accounts/1/containers", "accounts/1/containers/2/workspaces", "accounts/1/containers/2/workspaces/3/tags/4", "accounts/1/containers/2/workspaces/3:create_version", "accounts/1/containers/2/versions/4:publish"]) {
    await client.request("tagManager", "POST", path, {}, {}, true);
  }
  for (const path of ["https://outside.invalid", "accounts/../containers/2", "accounts/%2e%2e", "accounts/1/admins"]) await assert.rejects(client.request("tagManager", "GET", path, undefined, {}, true));
});

test("Business bloqueia Q&A descontinuado, travessia e permite notificacoes/acoes", () => {
  for (const path of ["accounts/1/locations/2/questions", "accounts/1/locations/2/questions/3/answers", "accounts/../locations/2", "locations/%2e%2e"]) assert.throws(() => assertAllowedPath(path));
  for (const path of ["accounts/1/notificationSetting", "locations/2/placeActionLinks", "locations/2/placeActionLinks/3"]) assert.equal(assertAllowedPath(path), path);
});

test("MerchantQL usa campos explicitos, periodo obrigatorio e limite seguro", () => {
  assert.match(merchantReportQuery({ report: "product_view", limit: 10 }), /^SELECT id, /);
  assert.doesNotMatch(merchantReportQuery({ report: "price_insights_product_view", limit: 10 }), /SELECT \*/);
  assert.throws(() => merchantReportQuery({ report: "product_performance_view", limit: 10 }), /startDate/);
  assert.throws(() => merchantReportQuery({ report: "product_view", limit: "10;DELETE" }));
  assert.match(merchantReportQuery({ report: "product_performance_view", startDate: "2026-11-01", endDate: "2026-11-30", limit: 10 }), /WHERE date BETWEEN/);
});

test("Upload de imagem verifica assinatura e aceita Base64 acima de 1 MB sem alterar o limite geral", async (t) => {
  const invalid = await call("ads_upload_image", { name: "test", mimeType: "image/png", data: btoa("not really a png") });
  assert.equal(invalid.isError, true);
  const bytes = new Uint8Array(1_100_000); bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const data = Buffer.from(bytes).toString("base64");
  const simulated = await call("ads_upload_image", { name: "test", mimeType: "image/png", data });
  assert.equal(JSON.parse(simulated.content[0].text).bytes, bytes.length);
  t.mock.method(globalThis, "fetch", async (url: string | URL | Request) => String(url).includes("oauth2") ? Response.json({ access_token: "test-access" }) : Response.json({ ok: true }));
  const ads = new GoogleAdsClient({ apiVersion: "v24", clientId: "id", clientSecret: "secret", refreshToken: "refresh", customerId: "1234567890" });
  const operations = [{ assetOperation: { create: { imageAsset: { data } } } }];
  await assert.rejects(ads.mutate(operations), /limite local/);
  assert.deepEqual(await ads.mutate(operations, { imageUpload: true }), { ok: true });
});

test("URLs de auditoria bloqueiam arquivos, IPs, credenciais e rede local", () => {
  for (const url of ["file:///etc/passwd", "http://127.0.0.1", "http://[::1]", "http://localhost", "http://internal.local", "http://user:pass@example.com"]) assert.throws(() => assertPublicUrl(url));
  assert.doesNotThrow(() => assertPublicUrl("https://example.com/menu"));
});

test("API keys ausentes geram erros explicitos antes de chamadas faturadas", async (t) => {
  t.mock.method(globalThis, "fetch", () => { throw new Error("unexpected external call"); });
  const client = new MarketingClient({});
  await assert.rejects(client.publicApi("placesSearch", { textQuery: "restaurantes" }), /GOOGLE_MAPS_API_KEY/);
  await assert.rejects(client.publicApi("crux", { url: "https://example.com" }), /GOOGLE_PUBLIC_API_KEY/);
  await assert.rejects(client.generateImage("gemini-test", "Teste"), /GOOGLE_GENAI_API_KEY/);
});

test("Respostas Google acima do limite sao canceladas", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(new Uint8Array(20 * 1024 * 1024 + 1)));
  await assert.rejects(googleFetch("https://example.test", {}), /excede 20 MB/);
});

test("Chamadas Google nao seguem redirect nem encaminham credenciais a outro host", async (t) => {
  t.mock.method(globalThis, "fetch", async (_url: string | URL | Request, init?: RequestInit) => {
    assert.equal(init?.redirect, "manual");
    return new Response(null, { status: 302, headers: { location: "https://outside.invalid" } });
  });
  await assert.rejects(googleFetch("https://example.test", { headers: { authorization: "Bearer test" } }), /Google API 302/);
});

test("Sessao de consentimento marketing nao pode ser trocada no setup Search Console", async (t) => {
  t.mock.method(globalThis, "fetch", () => { throw new Error("unexpected external call"); });
  const headers = { authorization: "Bearer test-bearer", "content-type": "application/json" };
  const start = await worker.fetch(new Request("https://example.test/setup/marketing/start", { method: "POST", headers }), env);
  const session = await start.json() as { authorizationUrl: string; setupSession: string };
  const authorization = new URL(session.authorizationUrl);
  assert.ok(authorization.searchParams.get("scope")!.includes("auth/datamanager"));
  assert.equal(authorization.searchParams.get("code_challenge_method"), "S256");
  const complete = await worker.fetch(new Request("https://example.test/setup/search-console/complete", { method: "POST", headers, body: JSON.stringify({ setupSession: session.setupSession, state: authorization.searchParams.get("state"), code: "test" }) }), env);
  assert.equal(complete.status, 400);
});
