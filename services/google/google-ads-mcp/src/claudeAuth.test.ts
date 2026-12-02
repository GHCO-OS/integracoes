import { test } from "node:test";
import assert from "node:assert/strict";
import { pbkdf2Sync, randomBytes, createHash } from "node:crypto";
import worker from "./worker.js";

const password = randomBytes(24).toString("base64url");
const salt = randomBytes(16).toString("hex");
const env = {
  MCP_BEARER_TOKEN: randomBytes(32).toString("hex"),
  MCP_LOGIN_PASSWORD_HASH: `${salt}:${pbkdf2Sync(password, salt, 100_000, 32, "sha256").toString("hex")}`
};
const origin = "https://example.test";
const verifier = randomBytes(32).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");
function authorize(credential: string) {
  return new Request(`${origin}/authorize`, { method: "POST", body: new URLSearchParams({
    mcp_token: credential, client_id: "claude-test", redirect_uri: "https://claude.ai/api/mcp/auth_callback",
    response_type: "code", state: "state-test", code_challenge: challenge, code_challenge_method: "S256"
  }) });
}

test("Claude endpoint exige autenticacao e informa descoberta OAuth", async () => {
  const response = await worker.fetch(new Request(`${origin}/claude/mcp`), env);
  assert.equal(response.status, 401);
  assert.match(response.headers.get("www-authenticate") ?? "", /oauth-protected-resource\/claude\/mcp/);
  const metadata = await worker.fetch(new Request(`${origin}/.well-known/oauth-protected-resource/claude/mcp`), env);
  assert.equal((await metadata.json() as { resource: string }).resource, `${origin}/claude/mcp`);
});

test("senha correta emite codigo e PKCE permite troca por token", async () => {
  const response = await worker.fetch(authorize(password), env);
  assert.equal(response.status, 302);
  const destination = new URL(response.headers.get("location")!);
  assert.equal(destination.searchParams.get("state"), "state-test");
  const code = destination.searchParams.get("code")!;
  const exchange = (codeVerifier: string) => worker.fetch(new Request(`${origin}/token`, { method: "POST", body: new URLSearchParams({
    grant_type: "authorization_code", code, redirect_uri: "https://claude.ai/api/mcp/auth_callback", code_verifier: codeVerifier
  }) }), env);
  assert.equal((await exchange("wrong-verifier")).status, 400);
  const token = await exchange(verifier);
  assert.equal(token.status, 200);
  const body = await token.json() as { access_token: string; refresh_token: string };
  assert.ok(body.access_token);
  const refreshed = await worker.fetch(new Request(`${origin}/token`, { method: "POST", body: new URLSearchParams({
    grant_type: "refresh_token", refresh_token: body.refresh_token
  }) }), env);
  assert.equal(refreshed.status, 200);
});

test("senha errada e bloqueio de tentativas nao emitem codigo", async () => {
  assert.equal((await worker.fetch(authorize("incorrect"), env)).status, 401);
  const limited = { ...env, LOGIN_RATE_LIMITER: { async limit() { return { success: false }; } } };
  assert.equal((await worker.fetch(authorize(password), limited)).status, 429);
});

test("token anterior continua funcionando na autorizacao", async () => {
  assert.equal((await worker.fetch(authorize(env.MCP_BEARER_TOKEN), env)).status, 302);
});
