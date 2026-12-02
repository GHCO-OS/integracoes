type GoogleAdsConfig = {
  apiVersion: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  developerToken?: string;
  customerId: string;
  loginCustomerId?: string;
};

type OAuthTokenResponse = {
  access_token?: string;
  expires_in?: number;
  token_type?: string;
  error?: string;
  error_description?: string;
};

export type SearchStreamResult = Record<string, unknown>;
export type MutateOperation = Record<string, unknown>;
export type OfflineUserDataOperation = Record<string, unknown>;

export type MutateOptions = {
  customerId?: string;
  partialFailure?: boolean;
  validateOnly?: boolean;
  responseContentType?: "RESOURCE_NAME_ONLY" | "MUTABLE_RESOURCE";
  /** Dedicated image upload permits Base64 expansion; normal mutations remain capped at 1 MB. */
  imageUpload?: boolean;
};

export class GoogleAdsClient {
  private accessToken: string | null = null;
  private accessTokenExpiresAt = 0;

  constructor(private readonly config: GoogleAdsConfig) {}

  async listAccessibleCustomers(): Promise<unknown> {
    const accessToken = await this.getAccessToken();
    const response = await fetch(
      `https://googleads.googleapis.com/${this.config.apiVersion}/customers:listAccessibleCustomers`,
      {
        method: "GET",
        headers: this.headers(accessToken)
      }
    );

    return this.parseResponse(response);
  }

  async searchStream(query: string, customerId = this.config.customerId): Promise<SearchStreamResult[]> {
    assertReadOnlyGaql(query);

    const accessToken = await this.getAccessToken();
    const cleanCustomerId = normalizeCustomerId(customerId);
    const response = await fetch(
      `https://googleads.googleapis.com/${this.config.apiVersion}/customers/${cleanCustomerId}/googleAds:searchStream`,
      {
        method: "POST",
        headers: {
          ...this.headers(accessToken),
          "content-type": "application/json"
        },
        body: JSON.stringify({ query })
      }
    );

    const payload = await this.parseResponse(response);
    if (!Array.isArray(payload)) {
      return [];
    }

    return payload.flatMap((chunk) => {
      if (chunk && typeof chunk === "object" && "results" in chunk) {
        const results = (chunk as { results?: SearchStreamResult[] }).results;
        return Array.isArray(results) ? results : [];
      }
      return [];
    });
  }

  async mutate(operations: MutateOperation[], options: MutateOptions = {}): Promise<unknown> {
    if (operations.length < 1 || operations.length > 1000) {
      throw new Error("operations deve conter entre 1 e 1000 operacoes.");
    }

    const accessToken = await this.getAccessToken();
    const cleanCustomerId = normalizeCustomerId(options.customerId ?? this.config.customerId);
    const body = {
      mutateOperations: operations,
      partialFailure: options.partialFailure ?? false,
      validateOnly: options.validateOnly ?? true,
      responseContentType: options.responseContentType ?? "RESOURCE_NAME_ONLY"
    };
    const serializedBody = JSON.stringify(body);
    const payloadLimit = options.imageUpload ? 7_100_000 : 1_000_000;
    if (serializedBody.length > payloadLimit) {
      throw new Error(`Payload de mutate excede o limite local de ${payloadLimit} bytes.`);
    }

    const response = await fetch(
      `https://googleads.googleapis.com/${this.config.apiVersion}/customers/${cleanCustomerId}/googleAds:mutate`,
      {
        method: "POST",
        headers: {
          ...this.headers(accessToken),
          "content-type": "application/json"
        },
        body: serializedBody
      }
    );

    return this.parseResponse(response);
  }

  async createCustomerMatchJob(
    userList: string,
    customerId = this.config.customerId,
    consent?: { adUserData?: "GRANTED" | "DENIED"; adPersonalization?: "GRANTED" | "DENIED" }
  ): Promise<unknown> {
    return this.post(
      `customers/${normalizeCustomerId(customerId)}/offlineUserDataJobs:create`,
      {
        job: {
          type: "CUSTOMER_MATCH_USER_LIST",
          customerMatchUserListMetadata: { userList, ...(consent ? { consent } : {}) }
        }
      }
    );
  }

  async addCustomerMatchOperations(
    resourceName: string,
    operations: OfflineUserDataOperation[],
    enablePartialFailure = true
  ): Promise<unknown> {
    if (operations.length < 1 || operations.length > 10_000) {
      throw new Error("operations deve conter entre 1 e 10000 registros por lote.");
    }
    return this.post(`${assertOfflineJobResourceName(resourceName)}:addOperations`, {
      operations,
      enablePartialFailure
    });
  }

  async runCustomerMatchJob(resourceName: string): Promise<unknown> {
    return this.post(`${assertOfflineJobResourceName(resourceName)}:run`, {});
  }

  async uploadClickConversions(
    conversions: Record<string, unknown>[],
    options: { customerId?: string; partialFailure?: boolean; validateOnly?: boolean; jobId?: number } = {}
  ): Promise<unknown> {
    if (conversions.length < 1 || conversions.length > 2000) {
      throw new Error("conversions deve conter entre 1 e 2000 conversoes.");
    }
    return this.post(`customers/${normalizeCustomerId(options.customerId ?? this.config.customerId)}:uploadClickConversions`, {
      conversions,
      partialFailure: options.partialFailure ?? true,
      validateOnly: options.validateOnly ?? true,
      ...(options.jobId === undefined ? {} : { jobId: options.jobId })
    });
  }

  async keywordPlanning(action: "generateKeywordIdeas" | "generateKeywordHistoricalMetrics" | "generateKeywordForecastMetrics" | "generateAdGroupThemes", body: Record<string, unknown>, customerId = this.config.customerId): Promise<unknown> {
    if (!["generateKeywordIdeas", "generateKeywordHistoricalMetrics", "generateKeywordForecastMetrics", "generateAdGroupThemes"].includes(action)) throw new Error("Acao de planejamento invalida.");
    return this.post(`customers/${normalizeCustomerId(customerId)}:${action}`, body);
  }

  async mutateKeywordPlan(resource: string, operations: MutateOperation[], validateOnly: boolean, customerId = this.config.customerId): Promise<unknown> {
    if (!["keywordPlans", "keywordPlanCampaigns", "keywordPlanAdGroups", "keywordPlanAdGroupKeywords", "keywordPlanCampaignKeywords"].includes(resource)) throw new Error("Recurso de planejamento invalido.");
    return this.post(`customers/${normalizeCustomerId(customerId)}/${resource}:mutate`, { operations, validateOnly });
  }

  async suggestGeoTargets(names: string[], countryCode: string, locale: string): Promise<unknown> {
    return this.post("geoTargetConstants:suggest", { locationNames: { names }, countryCode, locale });
  }

  async marketingAction(action: "recommendations:apply" | "recommendations:dismiss", body: Record<string, unknown>, customerId = this.config.customerId): Promise<unknown> {
    if (!["recommendations:apply", "recommendations:dismiss"].includes(action)) throw new Error("Acao Ads invalida.");
    return this.post(`customers/${normalizeCustomerId(customerId)}/${action}`, body);
  }

  private async post(path: string, body: unknown): Promise<unknown> {
    const accessToken = await this.getAccessToken();
    const response = await fetch(`https://googleads.googleapis.com/${this.config.apiVersion}/${path}`, {
      method: "POST",
      headers: { ...this.headers(accessToken), "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    return this.parseResponse(response);
  }

  private async getAccessToken(): Promise<string> {
    const now = Date.now();
    if (this.accessToken && now < this.accessTokenExpiresAt - 60_000) {
      return this.accessToken;
    }

    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        refresh_token: this.config.refreshToken,
        grant_type: "refresh_token"
      })
    });

    const payload = (await response.json()) as OAuthTokenResponse;
    if (!response.ok || !payload.access_token) {
      throw new Error(
        `Falha ao renovar OAuth Google Ads: ${payload.error ?? response.status} ${payload.error_description ?? ""}`.trim()
      );
    }

    this.accessToken = payload.access_token;
    this.accessTokenExpiresAt = now + (payload.expires_in ?? 3600) * 1000;
    return payload.access_token;
  }

  private headers(accessToken: string): Record<string, string> {
    const headers: Record<string, string> = { authorization: `Bearer ${accessToken}` };
    // Legacy token is optional. Access levels are now managed in the Cloud project.
    if (this.config.developerToken) headers["developer-token"] = this.config.developerToken;

    if (this.config.loginCustomerId) {
      headers["login-customer-id"] = normalizeCustomerId(this.config.loginCustomerId);
    }

    return headers;
  }

  private async parseResponse(response: Response): Promise<unknown> {
    const text = await response.text();
    const payload = text ? JSON.parse(text) : null;

    if (!response.ok) {
      throw new Error(`Google Ads API ${response.status}: ${JSON.stringify(payload)}`);
    }

    return payload;
  }
}

function assertOfflineJobResourceName(resourceName: string): string {
  if (!/^customers\/\d+\/offlineUserDataJobs\/\d+$/.test(resourceName)) {
    throw new Error("resourceName de OfflineUserDataJob invalido.");
  }
  return resourceName;
}

export function normalizeCustomerId(customerId: string): string {
  return customerId.replace(/\D/g, "");
}

export function assertReadOnlyGaql(query: string): void {
  const normalized = query.trim().replace(/\s+/g, " ").toUpperCase();

  if (!normalized.startsWith("SELECT ")) {
    throw new Error("Somente consultas GAQL iniciadas com SELECT sao permitidas.");
  }

  const forbidden = [
    " MUTATE ",
    " CREATE ",
    " UPDATE ",
    " DELETE ",
    " REMOVE ",
    " ENABLE ",
    " PAUSE ",
    " SET ",
    " INSERT ",
    " UPSERT ",
    " ALTER ",
    " DROP ",
    " TRUNCATE "
  ];

  for (const token of forbidden) {
    if (` ${normalized} `.includes(token)) {
      throw new Error(`Comando bloqueado em modo somente leitura: ${token.trim()}`);
    }
  }
}
