import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { resolve } from "node:path";

const origin = process.env.MCP_SETUP_ORIGIN ?? "https://google-ads-mcp.cuiabar.com";
const setupPackage = process.argv[2] === "marketing" ? "marketing" : "search-console";
const secretName = setupPackage === "marketing" ? "GOOGLE_MARKETING_REFRESH_TOKEN" : "GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN";
const password = process.env.MCP_SETUP_PASSWORD;
if (!password) throw new Error("Defina MCP_SETUP_PASSWORD; nao e necessario fornecer secrets do Google.");
const verifier = randomBytes(32).toString("base64url");
const redirectUri = "http://127.0.0.1:8787/oauth2callback";
const clientId = "ghco-search-console-setup";
const authorization = await fetch(`${origin}/authorize`, { method: "POST", redirect: "manual", body: new URLSearchParams({
  mcp_token: password, client_id: clientId, redirect_uri: redirectUri, response_type: "code", code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256"
}) });
if (authorization.status !== 302) throw new Error(`Login MCP falhou: ${authorization.status}`);
const code = new URL(authorization.headers.get("location")).searchParams.get("code");
const tokenResponse = await fetch(`${origin}/token`, { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: clientId, redirect_uri: redirectUri, code_verifier: verifier }) });
const token = await tokenResponse.json();
if (!token.access_token) throw new Error("Nao foi possivel autorizar o setup.");
const headers = { authorization: `Bearer ${token.access_token}`, "content-type": "application/json" };
const startResponse = await fetch(`${origin}/setup/${setupPackage}/start`, { method: "POST", headers });
const setup = await startResponse.json();
if (!startResponse.ok || !setup.authorizationUrl) throw new Error(`Setup indisponivel: ${startResponse.status}`);
const oauthState = new URL(setup.authorizationUrl).searchParams.get("state");
const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", redirectUri);
  if (url.pathname !== "/oauth2callback") { response.writeHead(404).end(); return; }
  if (url.searchParams.get("state") !== oauthState) { response.writeHead(400).end("Estado invalido."); return; }
  try {
    if (!url.searchParams.get("code")) throw new Error("Google nao concedeu autorizacao.");
    const completeResponse = await fetch(`${origin}/setup/${setupPackage}/complete`, { method: "POST", headers, body: JSON.stringify({ setupSession: setup.setupSession, code: url.searchParams.get("code"), state: oauthState }) });
    const complete = await completeResponse.json();
    if (!completeResponse.ok || !complete.refreshToken) throw new Error(`Google OAuth: ${complete.error ?? "sem refresh token"}`);
    await new Promise((ok, fail) => {
      const env = { ...process.env }; delete env.CLOUDFLARE_API_TOKEN; delete env.MCP_SETUP_PASSWORD;
      const child = spawn(process.execPath, [resolve("node_modules/wrangler/bin/wrangler.js"), "secret", "put", secretName, "--config", "wrangler.jsonc"], { env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
      child.stdout.on("data", data => process.stdout.write(data));
      child.stderr.on("data", data => process.stderr.write(data));
      child.on("error", fail); child.on("close", exitCode => exitCode === 0 ? ok() : fail(new Error(`Cloudflare secret upload: ${exitCode}`)));
      child.stdin.end(complete.refreshToken);
    });
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end("<h1>Google autorizado</h1><p>A autorizacao foi instalada no Cloudflare. Nenhuma chave foi salva em arquivo.</p>");
    console.log(`${setupPackage.toUpperCase()}_AUTHORIZED_AND_INSTALLED`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Falha no OAuth.");
    response.writeHead(500, { "content-type": "text/plain; charset=utf-8" }).end("Nao foi possivel concluir a autorizacao. Retorne ao chat.");
    process.exitCode = 1;
  } finally { clearTimeout(deadline); server.close(); }
});
const deadline = setTimeout(() => { console.error("Autorizacao expirou apos 30 minutos."); process.exitCode = 1; server.close(); }, 30 * 60 * 1000);
server.listen(8787, "127.0.0.1", () => console.log(`Autorize ${setupPackage} no Google:\n${setup.authorizationUrl}`));
