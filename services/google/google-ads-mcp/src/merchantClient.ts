type MerchantConfig = {
  clientId: string;
  clientSecret: string;
  refreshToken?: string;
  accountId?: string;
};

export class MerchantClient {
  constructor(private readonly config: MerchantConfig) {}

  get configured(): boolean {
    return Boolean(this.config.refreshToken);
  }

  async listProducts(accountId?: string, pageSize = 100, pageToken?: string): Promise<unknown> {
    return this.request("GET", `/products/v1/accounts/${this.account(accountId)}/products`, undefined, { pageSize, pageToken });
  }

  async getProduct(name: string): Promise<unknown> {
    assertResource(name, /^accounts\/\d+\/products\/.+$/, "product name");
    return this.request("GET", `/products/v1/${name}`);
  }

  async listDataSources(accountId?: string, pageSize = 100, pageToken?: string): Promise<unknown> {
    return this.request("GET", `/datasources/v1/accounts/${this.account(accountId)}/dataSources`, undefined, { pageSize, pageToken });
  }

  async insertProduct(dataSource: string, productInput: Record<string, unknown>, accountId?: string, validateOnly = false): Promise<unknown> {
    assertResource(dataSource, /^accounts\/\d+\/dataSources\/\d+$/, "dataSource");
    return this.rawRequest("POST", `products/v1/accounts/${this.account(accountId)}/productInputs:insert`, { dataSource }, productInput, validateOnly);
  }

  async patchProduct(name: string, productInput: Record<string, unknown>, updateMask: string, dataSource: string, validateOnly = false): Promise<unknown> {
    assertResource(name, /^accounts\/\d+\/productInputs\/.+$/, "productInput name");
    assertResource(dataSource, /^accounts\/\d+\/dataSources\/\d+$/, "dataSource");
    return this.rawRequest("PATCH", `products/v1/${name}`, { updateMask, dataSource }, { ...productInput, name }, validateOnly);
  }

  async deleteProduct(name: string, dataSource: string, validateOnly = false): Promise<unknown> {
    assertResource(name, /^accounts\/\d+\/productInputs\/.+$/, "productInput name");
    assertResource(dataSource, /^accounts\/\d+\/dataSources\/\d+$/, "dataSource");
    return this.rawRequest("DELETE", `products/v1/${name}`, { dataSource }, undefined, validateOnly);
  }

  async createDataSource(dataSource: Record<string, unknown>, accountId?: string, validateOnly = false): Promise<unknown> {
    return this.rawRequest("POST", `datasources/v1/accounts/${this.account(accountId)}/dataSources`, {}, dataSource, validateOnly);
  }

  async patchDataSource(name: string, dataSource: Record<string, unknown>, updateMask: string, validateOnly = false): Promise<unknown> {
    assertResource(name, /^accounts\/\d+\/dataSources\/\d+$/, "dataSource name");
    return this.rawRequest("PATCH", `datasources/v1/${name}`, { updateMask }, { ...dataSource, name }, validateOnly);
  }

  async deleteDataSource(name: string, validateOnly = false): Promise<unknown> {
    assertResource(name, /^accounts\/\d+\/dataSources\/\d+$/, "dataSource name");
    return this.rawRequest("DELETE", `datasources/v1/${name}`, {}, undefined, validateOnly);
  }

  async searchReports(query: string, accountId?: string, pageSize = 100, pageToken?: string): Promise<unknown> {
    if (!/^\s*SELECT\s/i.test(query) || query.length > 12_000) throw new Error("Relatorio Merchant deve ser uma consulta SELECT valida.");
    return this.request("POST", `/reports/v1/accounts/${this.account(accountId)}/reports:search`, { query, pageSize, pageToken });
  }

  async rawRequest(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, query: Record<string, unknown> = {}, body?: unknown, validateOnly = false): Promise<unknown> {
    const cleanPath = assertMerchantPath(path);
    if (validateOnly && method !== "GET") return { ok: true, validateOnly: true, method, path: cleanPath, query, body };
    return this.request(method, `/${cleanPath}`, body, query);
  }

  private account(value?: string): string {
    const accountId = (value ?? this.config.accountId ?? "").replace(/\D/g, "");
    if (!accountId) throw new Error("Informe merchantAccountId ou configure GOOGLE_MERCHANT_ACCOUNT_ID.");
    return accountId;
  }

  private async request(method: string, path: string, body?: unknown, query: Record<string, unknown> = {}): Promise<unknown> {
    if (!this.config.refreshToken) throw new Error("Merchant nao autorizado: configure GOOGLE_MERCHANT_REFRESH_TOKEN com escopo content.");
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: this.config.clientId, client_secret: this.config.clientSecret, refresh_token: this.config.refreshToken, grant_type: "refresh_token" })
    });
    const token = await tokenResponse.json() as { access_token?: string; error_description?: string };
    if (!tokenResponse.ok || !token.access_token) throw new Error(`Falha OAuth Merchant: ${token.error_description ?? tokenResponse.status}`);
    const url = new URL(`https://merchantapi.googleapis.com${path}`);
    for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
    const response = await fetch(url, {
      method,
      headers: { authorization: `Bearer ${token.access_token}`, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    const text = await response.text();
    const payload = text ? JSON.parse(text) : {};
    if (!response.ok) throw new Error(`Merchant API ${response.status}: ${JSON.stringify(payload)}`);
    return payload;
  }
}

export function assertMerchantPath(path: string): string {
  const clean = path.replace(/^\/+/, "");
  const allowedApi = /^(accounts|conversions|datasources|inventories|issueresolution|lfp|notifications|ordertracking|products|promotions|productstudio|quota|regions|reports|reviews|termsOfService)\/v(?:1|1alpha|1beta)\//;
  if (!allowedApi.test(clean) || !/^[A-Za-z0-9._~:\-/]+$/.test(clean) || clean.includes("..")) {
    throw new Error("Caminho Merchant API invalido ou fora das sub-APIs autorizadas.");
  }
  return clean;
}

function assertResource(value: string, pattern: RegExp, label: string): void {
  if (!pattern.test(value)) throw new Error(`${label} invalido.`);
}
