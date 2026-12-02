export type MarketingEnv = {
  GOOGLE_ADS_CLIENT_ID?: string; GOOGLE_ADS_CLIENT_SECRET?: string; GOOGLE_MARKETING_REFRESH_TOKEN?: string;
  GOOGLE_PUBLIC_API_KEY?: string; GOOGLE_MAPS_API_KEY?: string; GOOGLE_GENAI_API_KEY?: string;
};
export type SuiteService = "analyticsAdmin" | "analyticsData" | "tagManager" | "dataManager" | "youtube" | "youtubeAnalytics";
const services: Record<SuiteService, { base: string; path: RegExp }> = {
  analyticsAdmin: { base: "https://analyticsadmin.googleapis.com/v1beta/", path: /^(?:accountSummaries|properties(?:\/\d+)?(?:\/(?:dataStreams|keyEvents|customDimensions|customMetrics)(?:\/[^/]+)?)?)$/ },
  analyticsData: { base: "https://analyticsdata.googleapis.com/v1beta/", path: /^properties\/\d+(?::(?:runReport|batchRunReports|runRealtimeReport|checkCompatibility)|\/metadata)$/ },
  tagManager: { base: "https://tagmanager.googleapis.com/tagmanager/v2/", path: /^accounts(?:\/\d+(?:\/containers(?:\/\d+(?:\/(?:workspaces(?:\/[^/]+(?:\/(?:tags|triggers|variables)(?:\/[^/]+)?)?(?::(?:create_version|sync|quick_preview))?)?|versions(?:\/[^/]+(?::(?:publish|set_latest))?)?|version_headers))?)?)?)?$/ },
  dataManager: { base: "https://datamanager.googleapis.com/v1/", path: /^(?:audienceMembers:(?:ingest|remove)|events:ingest|requestStatus:retrieve)$/ },
  youtube: { base: "https://www.googleapis.com/youtube/v3/", path: /^(?:channels|videos|playlists|playlistItems|comments|commentThreads|captions|search)$/ },
  youtubeAnalytics: { base: "https://youtubeanalytics.googleapis.com/v2/", path: /^reports$/ }
};

export class MarketingClient {
  constructor(private readonly env: MarketingEnv) {}
  get configured(): boolean { return Boolean(this.env.GOOGLE_MARKETING_REFRESH_TOKEN); }
  status(): unknown {
    return { suiteOAuth: this.configured, pageSpeedKey: Boolean(this.env.GOOGLE_PUBLIC_API_KEY), mapsKey: Boolean(this.env.GOOGLE_MAPS_API_KEY), generationKey: Boolean(this.env.GOOGLE_GENAI_API_KEY),
      pending: [!this.configured && "Autorizar pacote Google Marketing (GA4, GTM, Data Manager, YouTube)", !this.env.GOOGLE_PUBLIC_API_KEY && "Chave API para PageSpeed/CrUX quando houver bloqueio de quota", !this.env.GOOGLE_MAPS_API_KEY && "Chave Maps com faturamento e Places API habilitada", !this.env.GOOGLE_GENAI_API_KEY && "Chave Gemini e modelo habilitado para geracao"].filter(Boolean) };
  }
  async request(service: SuiteService, method: string, path: string, body?: Record<string, unknown>, query: Record<string, unknown> = {}, validateOnly = false): Promise<unknown> {
    const definition = services[service];
    if (!definition || !definition.path.test(path) || path.includes("..") || path.includes("%")) throw new Error("Caminho de API nao autorizado.");
    const url = new URL(definition.base + path);
    for (const [key, value] of Object.entries(query)) if (value !== undefined) url.searchParams.set(key, String(value));
    if (validateOnly) return { ok: true, validateOnly, service, method, path, body, query };
    const token = await this.accessToken();
    return googleFetch(url.href, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  }
  async publicApi(kind: "pagespeed" | "crux" | "placesSearch" | "placeDetails", params: Record<string, unknown>): Promise<unknown> {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (kind === "pagespeed") {
      const url = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
      assertPublicUrl(String(params.url)); url.searchParams.set("url", String(params.url));
      url.searchParams.set("strategy", String(params.strategy ?? "mobile"));
      for (const category of ["performance", "seo", "accessibility", "best-practices"]) url.searchParams.append("category", category);
      if (this.env.GOOGLE_PUBLIC_API_KEY) headers["x-goog-api-key"] = this.env.GOOGLE_PUBLIC_API_KEY;
      return googleFetch(url.href, { headers, signal: AbortSignal.timeout(90_000) });
    }
    if (kind === "crux") {
      if (!this.env.GOOGLE_PUBLIC_API_KEY) throw new Error("Configure GOOGLE_PUBLIC_API_KEY para CrUX.");
      headers["x-goog-api-key"] = this.env.GOOGLE_PUBLIC_API_KEY;
      return googleFetch("https://chromeuxreport.googleapis.com/v1/records:queryRecord", { method: "POST", headers, body: JSON.stringify(params) });
    }
    if (!this.env.GOOGLE_MAPS_API_KEY) throw new Error("Configure GOOGLE_MAPS_API_KEY e ative Places API com faturamento.");
    headers["x-goog-api-key"] = this.env.GOOGLE_MAPS_API_KEY;
    if (kind === "placesSearch") {
      headers["x-goog-fieldmask"] = "places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.googleMapsUri,nextPageToken";
      return googleFetch("https://places.googleapis.com/v1/places:searchText", { method: "POST", headers, body: JSON.stringify(params) });
    }
    const id = String(params.placeId);
    if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error("placeId invalido.");
    headers["x-goog-fieldmask"] = "id,displayName,formattedAddress,location,rating,userRatingCount,regularOpeningHours,websiteUri,googleMapsUri,businessStatus";
    return googleFetch(`https://places.googleapis.com/v1/places/${id}?languageCode=pt-BR`, { headers });
  }
  async generateImage(model: string, prompt: string, reference?: { mimeType: string; data: string }): Promise<unknown> {
    if (!this.env.GOOGLE_GENAI_API_KEY) throw new Error("Configure GOOGLE_GENAI_API_KEY; geracao e faturada pelo provedor.");
    if (!/^gemini-[a-z0-9.-]+$/.test(model)) throw new Error("Modelo Gemini invalido.");
    const parts: unknown[] = [{ text: prompt }];
    if (reference) parts.push({ inlineData: reference });
    return googleFetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: "POST", headers: { "x-goog-api-key": this.env.GOOGLE_GENAI_API_KEY, "content-type": "application/json" }, body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseModalities: ["TEXT", "IMAGE"] } }) });
  }
  async accessToken(): Promise<string> {
    if (!this.configured) throw new Error("Pacote Google Marketing aguarda consentimento. Execute oauth:marketing para autorizar GA4, GTM, Data Manager e YouTube.");
    const payload = await googleFetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: this.env.GOOGLE_ADS_CLIENT_ID ?? "", client_secret: this.env.GOOGLE_ADS_CLIENT_SECRET ?? "", refresh_token: this.env.GOOGLE_MARKETING_REFRESH_TOKEN!, grant_type: "refresh_token" }) }) as { access_token?: string };
    if (!payload.access_token) throw new Error("Google Marketing OAuth sem access_token.");
    return payload.access_token;
  }
}

export async function googleFetch(url: string, init: RequestInit): Promise<unknown> {
  // Cloudflare supports manual without an extra compatibility flag. Never follow redirects with credentials.
  const response = await fetch(url, { ...init, redirect: "manual", signal: init.signal ?? AbortSignal.timeout(45_000) });
  const limit = 20 * 1024 * 1024;
  const reader = response.body?.getReader(); let length = 0; const chunks: Uint8Array[] = [];
  if (reader) try { while (true) { const item = await reader.read(); if (item.done) break; length += item.value.length; if (length > limit) { await reader.cancel(); throw new Error("Resposta Google excede 20 MB. Reduza pagina ou periodo."); } chunks.push(item.value); } } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  const text = new TextDecoder().decode(bytes);
  let data: unknown; try { data = text ? JSON.parse(text) : { ok: true }; } catch { data = { message: text.slice(0, 500) }; }
  if (!response.ok) throw new Error(`Google API ${response.status}: ${JSON.stringify(data).slice(0, 6000)}`);
  return data;
}
export function assertPublicUrl(value: string): void {
  const url = new URL(value);
  const host = url.hostname.toLowerCase();
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || host === "localhost" || host === "metadata.google.internal" || host.endsWith(".local") || host.includes(":") || /^\d+(?:\.\d+)*$/.test(host)) throw new Error("Use URL publica HTTP/HTTPS com nome de dominio.");
}
