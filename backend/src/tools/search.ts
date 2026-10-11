/**
 * Search Provider Interface & Implementations
 * Supports official Google Programmable Search (Custom Search JSON API) with
 * swappable providers (Brave Search, Serper). Zero scraping of google.com.
 */

export interface SearchResultItem {
  title: string;
  url: string;
  snippet: string;
}

export interface SearchResponse {
  provider: string;
  query: string;
  results: SearchResultItem[];
  totalResults?: number;
}

export interface SearchProvider {
  name: string;
  search(query: string, count?: number): Promise<SearchResultItem[]>;
}

/**
 * 1. Google Programmable Search (Custom Search JSON API)
 * Requires GOOGLE_API_KEY and GOOGLE_CSE_ID secrets.
 */
export class GoogleCustomSearchProvider implements SearchProvider {
  name = "Google Programmable Search";

  constructor(private apiKey: string, private cseId: string) {}

  async search(query: string, count = 5): Promise<SearchResultItem[]> {
    if (!this.apiKey || !this.cseId) {
      throw new Error(
        "Google Programmable Search credentials not configured. Please configure GOOGLE_API_KEY and GOOGLE_CSE_ID."
      );
    }

    const clampedCount = Math.min(Math.max(count, 1), 10);
    const endpoint = new URL("https://customsearch.googleapis.com/customsearch/v1");
    endpoint.searchParams.set("key", this.apiKey);
    endpoint.searchParams.set("cx", this.cseId);
    endpoint.searchParams.set("q", query);
    endpoint.searchParams.set("num", String(clampedCount));

    const res = await fetch(endpoint.toString(), {
      method: "GET",
      headers: {
        "User-Agent": "Steve-Edge-Backend/2.0",
      },
      signal: AbortSignal.timeout(10000), // 10s timeout
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Google Custom Search API error (${res.status}): ${errText}`);
    }

    const data = (await res.json()) as {
      items?: Array<{ title?: string; link?: string; snippet?: string }>;
    };

    if (!data.items || !Array.isArray(data.items)) {
      return [];
    }

    return data.items.map((item) => ({
      title: item.title || "Untitled",
      url: item.link || "",
      snippet: item.snippet || "",
    }));
  }
}

/**
 * 2. Brave Search Provider (Swappable Alternative)
 * Requires BRAVE_API_KEY secret.
 */
export class BraveSearchProvider implements SearchProvider {
  name = "Brave Search";

  constructor(private apiKey: string) {}

  async search(query: string, count = 5): Promise<SearchResultItem[]> {
    if (!this.apiKey) {
      throw new Error("Brave Search API key not configured.");
    }

    const endpoint = new URL("https://api.search.brave.com/res/v1/web/search");
    endpoint.searchParams.set("q", query);
    endpoint.searchParams.set("count", String(Math.min(count, 10)));

    const res = await fetch(endpoint.toString(), {
      method: "GET",
      headers: {
        Accept: "application/json",
        "X-Subscription-Token": this.apiKey,
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Brave Search API error (${res.status}): ${errText}`);
    }

    const data = (await res.json()) as {
      web?: { results?: Array<{ title?: string; url?: string; description?: string }> };
    };

    const items = data.web?.results || [];
    return items.map((item) => ({
      title: item.title || "Untitled",
      url: item.url || "",
      snippet: item.description || "",
    }));
  }
}

/**
 * 3. Serper Search Provider (Swappable Alternative)
 * Requires SERPER_API_KEY secret.
 */
export class SerperSearchProvider implements SearchProvider {
  name = "Serper";

  constructor(private apiKey: string) {}

  async search(query: string, count = 5): Promise<SearchResultItem[]> {
    if (!this.apiKey) {
      throw new Error("Serper API key not configured.");
    }

    const res = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers: {
        "X-API-KEY": this.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ q: query, num: Math.min(count, 10) }),
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Serper API error (${res.status}): ${errText}`);
    }

    const data = (await res.json()) as {
      organic?: Array<{ title?: string; link?: string; snippet?: string }>;
    };

    const items = data.organic || [];
    return items.map((item) => ({
      title: item.title || "Untitled",
      url: item.link || "",
      snippet: item.snippet || "",
    }));
  }
}

/**
 * Provider Resolver Factory:
 * Evaluates environment secrets and selects the primary configured provider.
 */
export function getSearchProvider(env: {
  GOOGLE_API_KEY?: string;
  GOOGLE_CSE_ID?: string;
  BRAVE_API_KEY?: string;
  SERPER_API_KEY?: string;
}): SearchProvider {
  if (env.GOOGLE_API_KEY && env.GOOGLE_CSE_ID) {
    return new GoogleCustomSearchProvider(env.GOOGLE_API_KEY, env.GOOGLE_CSE_ID);
  }
  if (env.BRAVE_API_KEY) {
    return new BraveSearchProvider(env.BRAVE_API_KEY);
  }
  if (env.SERPER_API_KEY) {
    return new SerperSearchProvider(env.SERPER_API_KEY);
  }
  // Default unconfigured Google provider (reports exact missing credentials)
  return new GoogleCustomSearchProvider(env.GOOGLE_API_KEY || "", env.GOOGLE_CSE_ID || "");
}
