import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  GOOGLE_ADS_CLIENT_ID: z.string().min(1),
  GOOGLE_ADS_CLIENT_SECRET: z.string().min(1),
  GOOGLE_ADS_REFRESH_TOKEN: z.string().min(1),
  GOOGLE_ADS_DEVELOPER_TOKEN: z.string().optional(),
  GOOGLE_ADS_CUSTOMER_ID: z.string().min(1),
  GOOGLE_ADS_LOGIN_CUSTOMER_ID: z.string().optional(),
  GOOGLE_ADS_API_VERSION: z.string().default("v24"),
  MCP_BEARER_TOKEN: z.string().optional(),
  GOOGLE_MERCHANT_REFRESH_TOKEN: z.string().optional(),
  GOOGLE_MERCHANT_CLIENT_ID: z.string().optional(),
  GOOGLE_MERCHANT_CLIENT_SECRET: z.string().optional(),
  GOOGLE_MERCHANT_ACCOUNT_ID: z.string().optional(),
  GOOGLE_BUSINESS_REFRESH_TOKEN: z.string().optional(),
  GOOGLE_SEARCH_CONSOLE_REFRESH_TOKEN: z.string().optional(),
  GOOGLE_MARKETING_REFRESH_TOKEN: z.string().optional(),
  GOOGLE_PUBLIC_API_KEY: z.string().optional(),
  GOOGLE_MAPS_API_KEY: z.string().optional(),
  GOOGLE_GENAI_API_KEY: z.string().optional(),
  PORT: z.coerce.number().int().positive().default(8788)
});

export const config = envSchema.parse(process.env);
