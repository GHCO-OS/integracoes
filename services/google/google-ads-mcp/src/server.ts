import express, { type Request, type Response, type NextFunction } from "express";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { config } from "./config.js";
import { GoogleAdsClient, normalizeCustomerId } from "./googleAdsClient.js";
import { createGoogleAdsMcpServer } from "./mcpServer.js";
import { MerchantClient } from "./merchantClient.js";
import { BusinessProfileClient } from "./businessProfileClient.js";
import { SearchConsoleClient } from "./searchConsoleClient.js";
import { MarketingClient } from "./marketingClient.js";

const googleAds = new GoogleAdsClient({
  apiVersion: config.GOOGLE_ADS_API_VERSION,
  clientId: config.GOOGLE_ADS_CLIENT_ID,
  clientSecret: config.GOOGLE_ADS_CLIENT_SECRET,
  refreshToken: config.GOOGLE_ADS_REFRESH_TOKEN,
  developerToken: config.GOOGLE_ADS_DEVELOPER_TOKEN,
  customerId: normalizeCustomerId(config.GOOGLE_ADS_CUSTOMER_ID),
  loginCustomerId: config.GOOGLE_ADS_LOGIN_CUSTOMER_ID
});
const merchant = new MerchantClient({
  clientId: config.GOOGLE_MERCHANT_CLIENT_ID ?? config.GOOGLE_ADS_CLIENT_ID,
  clientSecret: config.GOOGLE_MERCHANT_CLIENT_SECRET ?? config.GOOGLE_ADS_CLIENT_SECRET,
  refreshToken: config.GOOGLE_MERCHANT_REFRESH_TOKEN,
  accountId: config.GOOGLE_MERCHANT_ACCOUNT_ID
});
const business = new BusinessProfileClient({ clientId: config.GOOGLE_ADS_CLIENT_ID, clientSecret: config.GOOGLE_ADS_CLIENT_SECRET, refreshToken: config.GOOGLE_BUSINESS_REFRESH_TOKEN });

const app = express();
app.use(express.json({ limit: "8mb" }));

const transports = new Map<string, SSEServerTransport>();

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    service: "google-ads-mcp",
    mode: "read-write-controlled",
    apiVersion: config.GOOGLE_ADS_API_VERSION
  });
});

app.get("/sse", requireBearerToken, async (_req, res) => {
  const transport = new SSEServerTransport("/messages", res);
  transports.set(transport.sessionId, transport);

  res.on("close", () => {
    transports.delete(transport.sessionId);
  });

  await createGoogleAdsMcpServer(googleAds, {
    localUrl: `http://localhost:${config.PORT}/sse`,
    publicUrl: "https://google-ads-mcp.cuiabar.com/sse",
    apiVersion: config.GOOGLE_ADS_API_VERSION
  }, merchant, business, new SearchConsoleClient({ clientId: config.GOOGLE_ADS_CLIENT_ID, clientSecret: config.GOOGLE_ADS_CLIENT_SECRET, refreshToken: config.GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN }), new MarketingClient(config)).connect(transport);
});

app.post("/messages", requireBearerToken, async (req, res) => {
  const sessionId = String(req.query.sessionId ?? "");
  const transport = transports.get(sessionId);

  if (!transport) {
    res.status(404).json({ error: "Sessao MCP nao encontrada." });
    return;
  }

  await transport.handlePostMessage(req, res, req.body);
});

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const message = error instanceof Error ? error.message : "Erro interno.";
  res.status(500).json({ error: message });
});

app.listen(config.PORT, () => {
  console.log(`Google Ads MCP read-write-controlled em http://localhost:${config.PORT}/sse`);
});

function requireBearerToken(req: Request, res: Response, next: NextFunction): void {
  if (!config.MCP_BEARER_TOKEN) {
    next();
    return;
  }

  const expected = `Bearer ${config.MCP_BEARER_TOKEN}`;
  if (req.header("authorization") !== expected) {
    res.status(401).json({ error: "Bearer token invalido." });
    return;
  }

  next();
}
