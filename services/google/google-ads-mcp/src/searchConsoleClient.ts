export type SearchConsoleConfig = { clientId: string; clientSecret: string; refreshToken?: string };
type Json = Record<string, unknown>;

export class SearchConsoleClient {
  constructor(private readonly config: SearchConsoleConfig) {}

  async listSites(): Promise<unknown> { return this.request("GET", "sites"); }
  async getSite(siteUrl: string): Promise<unknown> { return this.request("GET", sitePath(siteUrl)); }
  async manageSite(siteUrl: string, remove: boolean, validateOnly: boolean): Promise<unknown> {
    return this.request(remove ? "DELETE" : "PUT", sitePath(siteUrl), undefined, validateOnly);
  }
  async analytics(siteUrl: string, body: Json): Promise<unknown> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.startDate)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(body.endDate))) throw new Error("Datas invalidas; use YYYY-MM-DD.");
    return this.request("POST", `${sitePath(siteUrl)}/searchAnalytics/query`, body);
  }
  async inspect(siteUrl: string, inspectionUrl: string, languageCode: string): Promise<unknown> {
    sitePath(siteUrl);
    assertHttpUrl(inspectionUrl);
    return this.request("POST", "urlInspection/index:inspect", { siteUrl, inspectionUrl, languageCode }, false, true);
  }
  async sitemaps(siteUrl: string, method: "GET" | "PUT" | "DELETE", feedPath?: string, sitemapIndex?: string, validateOnly = false): Promise<unknown> {
    if (feedPath) assertHttpUrl(feedPath);
    if (sitemapIndex) assertHttpUrl(sitemapIndex);
    if (method !== "GET" && !feedPath) throw new Error("feedPath obrigatorio.");
    const path = `${sitePath(siteUrl)}/sitemaps${feedPath ? `/${encodeURIComponent(feedPath)}` : ""}${sitemapIndex ? `?sitemapIndex=${encodeURIComponent(sitemapIndex)}` : ""}`;
    return this.request(method, path, undefined, validateOnly);
  }
  private async request(method: string, path: string, body?: Json, validateOnly = false, inspection = false): Promise<unknown> {
    if (validateOnly) return { ok: true, validateOnly, method, path, body };
    if (!this.config.refreshToken) throw new Error("Search Console exige autorizacao Google com escopo webmasters. Conclua /setup/search-console/start.");
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: this.config.clientId, client_secret: this.config.clientSecret, refresh_token: this.config.refreshToken, grant_type: "refresh_token" })
    });
    const token = await tokenResponse.json() as { access_token?: string; error?: string };
    if (!tokenResponse.ok || !token.access_token) throw new Error(`Search Console OAuth ${tokenResponse.status}: ${token.error ?? "sem access token"}`);
    const base = inspection ? "https://searchconsole.googleapis.com/v1/" : "https://www.googleapis.com/webmasters/v3/";
    const response = await fetch(base + path, { method, headers: { authorization: `Bearer ${token.access_token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (response.status === 204) return { ok: true };
    const text = await response.text();
    const payload = text ? JSON.parse(text) as unknown : { ok: true };
    if (!response.ok) throw new Error(`Search Console API ${response.status}: ${JSON.stringify(payload)}`);
    return payload;
  }
}

function sitePath(siteUrl: string): string {
  if (siteUrl.startsWith("sc-domain:")) {
    if (!/^sc-domain:[A-Za-z0-9.-]+$/.test(siteUrl)) throw new Error("Propriedade de dominio invalida.");
  } else assertHttpUrl(siteUrl);
  return `sites/${encodeURIComponent(siteUrl)}`;
}
function assertHttpUrl(value: string): void {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("Use URL HTTP/HTTPS sem credenciais.");
}
