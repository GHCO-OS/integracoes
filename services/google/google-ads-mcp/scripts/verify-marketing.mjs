// Read-only production smoke test. Credentials remain in memory, never in output/files.
import { randomBytes, createHash } from "node:crypto";
import assert from "node:assert/strict";

const origin = process.env.MCP_SETUP_ORIGIN ?? "https://google-ads-mcp.cuiabar.com";
if (!process.env.MCP_SETUP_PASSWORD) throw new Error("Defina MCP_SETUP_PASSWORD no ambiente.");
const verifier = randomBytes(32).toString("base64url");
const redirect = "http://127.0.0.1:8788/verify";
const auth = await fetch(`${origin}/authorize`, { method: "POST", redirect: "manual", body: new URLSearchParams({ mcp_token: process.env.MCP_SETUP_PASSWORD, client_id: "ghco-verify", redirect_uri: redirect, response_type: "code", code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" }) });
assert.equal(auth.status, 302, "OAuth MCP login failed");
const code = new URL(auth.headers.get("location")).searchParams.get("code");
const exchanged = await fetch(`${origin}/token`, { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: "ghco-verify", redirect_uri: redirect, code_verifier: verifier }) });
const token = await exchanged.json();
assert.ok(token.access_token, "OAuth MCP exchange failed");
let nextId = 0;
async function rpc(path, method, params = {}) {
  const response = await fetch(`${origin}${path}`, { method: "POST", headers: { authorization: `Bearer ${token.access_token}`, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++nextId, method, params }), signal: AbortSignal.timeout(100_000) });
  assert.equal(response.status, 200, `HTTP MCP ${method}`);
  const raw = await response.text();
  const data = raw.split("\n").find(line => line.startsWith("data: "))?.slice(6);
  const payload = JSON.parse(data ?? raw);
  if (payload.error) throw new Error(payload.error.message);
  return payload.result;
}
const gpt = await rpc("/sse", "tools/list");
const claude = await rpc("/claude/mcp", "tools/list");
assert.deepEqual(gpt.tools.map(x => x.name), claude.tools.map(x => x.name));
console.log(JSON.stringify({ check: "GPT_CLAUDE_TOOLS", ok: true, count: gpt.tools.length }));
async function check(name, args = {}, path = "/sse") {
  try {
    const result = await rpc(path, "tools/call", { name, arguments: args });
    const text = result.content?.find(item => item.type === "text")?.text ?? "{}";
    if (result.isError) throw new Error(text);
    let payload; try { payload = JSON.parse(text); } catch { payload = {}; }
    console.log(JSON.stringify({ check: name, ok: true, rows: Array.isArray(payload) ? payload.length : undefined, ...(name === "marketing_capabilities" ? { capabilities: payload } : {}) }));
    return payload;
  } catch (error) {
    // Error summaries only; avoid customer data and any complete upstream response.
    const message = error.message;
    console.log(JSON.stringify({ check: name, ok: false, error: message.slice(0, 1500) }));
    return null;
  }
}
await check("marketing_capabilities");
await check("get_accessible_customers");
await check("list_campaigns", { limit: 2 });
for (const name of ["ads_list_assets", "ads_policy_diagnostics", "ads_list_recommendations", "ads_list_experiments"]) await check(name, { limit: 2 });
await check("ads_asset_performance", { limit: 2, startDate: "2026-11-01", endDate: "2026-11-30" });
const sites = await check("search_console_list_sites", {}, "/claude/mcp");
if (sites?.siteEntry?.length) await check("search_console_query", { siteUrl: sites.siteEntry[0].siteUrl, startDate: "2026-11-01", endDate: "2026-11-30", rowLimit: 2 });
const accounts = await check("merchant_api_request", { method: "GET", path: "accounts/v1/accounts", query: { pageSize: 1 } });
const merchantId = accounts?.accounts?.[0]?.name?.split("/")[1];
if (merchantId) {
  await check("merchant_account_diagnostics", { accountId: merchantId });
  await check("merchant_product_status_summary", { accountId: merchantId, pageSize: 1 });
  await check("merchant_market_insights", { accountId: merchantId, report: "product_view", limit: 1 });
  await check("merchant_notification_subscriptions", { accountId: merchantId, pageSize: 1 });
}
const business = await check("business_profile_request", { service: "accounts", method: "GET", path: "accounts" });
const account = business?.accounts?.[0]?.name;
if (account) {
  const locations = await check("business_profile_request", { service: "information", method: "GET", path: `${account}/locations`, query: { readMask: "name,title,metadata", pageSize: 1 } });
  const id = locations?.locations?.[0]?.name?.split("/").at(-1);
  if (id) {
    for (const name of ["business_list_reviews", "business_list_posts", "business_list_media"]) await check(name, { location: `${account}/locations/${id}`, pageSize: 1 });
    await check("business_local_performance", { locationId: id, metric: "WEBSITE_CLICKS", startDate: "2026-11-01", endDate: "2026-11-30" });
    await check("business_get_food_menus", { accountId: account.split("/")[1], locationId: id });
  }
  await check("business_get_notifications", { accountId: account.split("/")[1] });
}
await check("ads_apply_recommendations", { action: "apply", operations: [{ resourceName: "customers/1/recommendations/2" }] });
await check("business_publish_post", { location: "accounts/1/locations/2", post: { summary: "Simulacao local, nao publicar" } });
await check("merchant_upsert_product", { merchantAccountId: "1", dataSource: "accounts/1/dataSources/2", productInput: { offerId: "SIMULACAO-NAO-PUBLICAR", contentLanguage: "pt", feedLabel: "BR" }, validateOnly: true });
const analytics = await check("ga4_list_properties");
const propertyName = analytics?.accountSummaries?.flatMap(account => account.propertySummaries ?? [])[0]?.property;
if (propertyName) {
  const propertyId = propertyName.split("/")[1];
  await check("ga4_metadata", { propertyId });
  await check("ga4_report", { propertyId, body: { dateRanges: [{ startDate: "2026-11-01", endDate: "2026-11-30" }], dimensions: [{ name: "date" }], metrics: [{ name: "sessions" }], limit: "2" } });
  await check("ga4_realtime_report", { propertyId, body: { metrics: [{ name: "activeUsers" }], limit: "2" } });
}
const tags = await check("gtm_request", { method: "GET", path: "accounts" });
if (tags?.account?.[0]?.path) await check("gtm_request", { method: "GET", path: `${tags.account[0].path}/containers` });
await check("youtube_list_channel");
await check("youtube_analytics", { startDate: "2026-11-01", endDate: "2026-11-30", maxResults: 1 });
await check("data_manager_ingest", { action: "audienceMembers:ingest", body: {} });
if (process.env.MCP_TEST_DATA_MANAGER_VALIDATION === "1") await check("data_manager_ingest", { action: "audienceMembers:ingest", body: { destinations: [], audienceMembers: [] }, validateOnly: true, validateOnGoogle: true });
if (process.env.MCP_TEST_PAGESPEED === "1") await check("pagespeed_audit", { url: "https://cuiabar.com", strategy: "mobile" });
