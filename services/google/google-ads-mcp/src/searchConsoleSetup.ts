type SetupEnv = { GOOGLE_ADS_CLIENT_ID?: string; GOOGLE_ADS_CLIENT_SECRET?: string; MCP_BEARER_TOKEN?: string };
type Session = { verifier: string; state: string; exp: number; purpose?: string };
const redirectUri = "http://127.0.0.1:8787/oauth2callback";
const scopes: Record<string, string> = {
  "search-console": "https://www.googleapis.com/auth/webmasters",
  marketing: ["analytics.readonly", "analytics.edit", "tagmanager.readonly", "tagmanager.edit.containers", "tagmanager.edit.containerversions", "tagmanager.publish", "datamanager", "youtube.force-ssl", "youtube.upload", "yt-analytics.readonly"].map(name => `https://www.googleapis.com/auth/${name}`).join(" ")
};

// Caller must authenticate every request before entering these setup routes.
export async function searchConsoleSetup(request: Request, env: SetupEnv): Promise<Response> {
  const path = new URL(request.url).pathname;
  const purpose = path.startsWith("/setup/marketing/") ? "marketing" : "search-console";
  const scope = scopes[purpose];
  if (!env.GOOGLE_ADS_CLIENT_ID || !env.GOOGLE_ADS_CLIENT_SECRET || !env.MCP_BEARER_TOKEN) return json({ error: "OAuth Google indisponivel." }, 503);
  if (path.endsWith("/start")) {
    const session: Session = { verifier: random(), state: random(), exp: Date.now() + 30 * 60 * 1000, purpose };
    const body = encode(new TextEncoder().encode(JSON.stringify(session)));
    const key = await signingKey(env.MCP_BEARER_TOKEN);
    const signature = encode(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body))));
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(session.verifier));
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.search = new URLSearchParams({ client_id: env.GOOGLE_ADS_CLIENT_ID, redirect_uri: redirectUri, response_type: "code", scope, access_type: "offline", prompt: "consent", state: session.state, code_challenge: encode(new Uint8Array(digest)), code_challenge_method: "S256" }).toString();
    return json({ authorizationUrl: url.href, setupSession: `${body}.${signature}`, redirectUri });
  }
  const input = await request.json() as { setupSession?: string; code?: string; state?: string };
  const [body, signature] = String(input.setupSession ?? "").split(".");
  try {
    if (!body || !signature || !await crypto.subtle.verify("HMAC", await signingKey(env.MCP_BEARER_TOKEN), decode(signature), new TextEncoder().encode(body))) return json({ error: "Sessao invalida." }, 400);
    const session = JSON.parse(new TextDecoder().decode(decode(body))) as Session;
    if ((session.purpose ?? "search-console") !== purpose || session.exp < Date.now() || input.state !== session.state || !input.code) return json({ error: "Codigo ou estado invalido/expirado." }, 400);
    const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code: input.code, code_verifier: session.verifier, client_id: env.GOOGLE_ADS_CLIENT_ID, client_secret: env.GOOGLE_ADS_CLIENT_SECRET, redirect_uri: redirectUri, grant_type: "authorization_code" }) });
    const token = await response.json() as { refresh_token?: string; scope?: string; error?: string; error_description?: string };
    if (!response.ok || !token.refresh_token) return json({ error: token.error ?? "refresh_token_missing", description: token.error_description }, 400);
    if (token.scope && !scope.split(" ").every(item => token.scope!.split(" ").includes(item))) return json({ error: "Escopos solicitados nao foram concedidos integralmente." }, 400);
    return json({ refreshToken: token.refresh_token });
  } catch { return json({ error: "Sessao ou resposta OAuth invalida." }, 400); }
}
function json(body: unknown, status = 200): Response { return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } }); }
function random(): string { return encode(crypto.getRandomValues(new Uint8Array(32))); }
function encode(bytes: Uint8Array): string { return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
function decode(value: string): Uint8Array<ArrayBuffer> { return Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0)); }
function signingKey(value: string): Promise<CryptoKey> { return crypto.subtle.importKey("raw", new TextEncoder().encode(value), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]); }
