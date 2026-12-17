import { createApiClient } from "@/lib/api/client";
import { createHttpProvider } from "@/lib/data/http-provider";
import { createMockProvider } from "@/lib/data/mock";
import type { DataProvider, DataSource } from "@/lib/data/provider";
import { getStoredToken } from "@/lib/auth/storage";

/**
 * Data source selection. Mock data and real API responses are never mixed:
 * - NEXT_PUBLIC_DATA_SOURCE=api  -> HTTP provider using NEXT_PUBLIC_API_BASE_URL
 * - anything else                -> development mock provider (labelled demo data)
 */
export function resolveDataSource(): DataSource {
  return process.env.NEXT_PUBLIC_DATA_SOURCE === "api" ? "api" : "mock";
}

let cachedProvider: DataProvider | null = null;

export function getDataProvider(): DataProvider {
  if (cachedProvider) return cachedProvider;
  if (resolveDataSource() === "api") {
    const client = createApiClient({
      baseUrl: process.env.NEXT_PUBLIC_API_BASE_URL,
      getToken: getStoredToken,
    });
    cachedProvider = createHttpProvider(client);
  } else {
    cachedProvider = createMockProvider();
  }
  return cachedProvider;
}

export function isMockDataSource(): boolean {
  return resolveDataSource() === "mock";
}
