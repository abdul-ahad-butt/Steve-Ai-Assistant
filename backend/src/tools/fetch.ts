/**
 * Web Page Fetcher & Readable Text Extractor
 * Enforces SSRF defense, 10s timeout, 2MB size cap, 12,000 char truncation,
 * and wraps content in <untrusted_web_content> tags for prompt-injection security.
 */

import { validateSafeUrl, SSRFError } from "./ssrf";

const MAX_BYTES = 2 * 1024 * 1024; // 2MB
const MAX_CHARS = 12000; // 12k chars

export interface FetchResult {
  title: string;
  url: string;
  content: string;
  chars: number;
}

/**
 * Extracts human-readable text from raw HTML, stripping scripts, styles, nav, and ads.
 */
function extractReadableText(html: string): { title: string; text: string } {
  // 1. Extract title
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  let title = titleMatch ? titleMatch[1].trim() : "Untitled";
  title = title.replace(/\s+/g, " ");

  // 2. Remove script, style, noscript, svg, iframe, nav, header, footer, aside, form tags
  let cleaned = html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, " ")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, " ")
    .replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, " ")
    .replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, " ")
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, " ")
    .replace(/<nav\b[^<]*(?:(?!<\/nav>)<[^<]*)*<\/nav>/gi, " ")
    .replace(/<header\b[^<]*(?:(?!<\/header>)<[^<]*)*<\/header>/gi, " ")
    .replace(/<footer\b[^<]*(?:(?!<\/footer>)<[^<]*)*<\/footer>/gi, " ")
    .replace(/<aside\b[^<]*(?:(?!<\/aside>)<[^<]*)*<\/aside>/gi, " ")
    .replace(/<form\b[^<]*(?:(?!<\/form>)<[^<]*)*<\/form>/gi, " ");

  // 3. Convert break/paragraph tags to linebreaks
  cleaned = cleaned
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, "\n")
    .replace(/<br\s*[\/]?>/gi, "\n");

  // 4. Strip all remaining HTML tags
  cleaned = cleaned.replace(/<[^>]+>/g, " ");

  // 5. Decode common HTML entities
  cleaned = cleaned
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

  // 6. Normalize whitespace and clean empty lines
  const lines = cleaned
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 0);

  const text = lines.join("\n");
  return { title, text };
}

export async function fetchWebPage(rawUrl: string): Promise<FetchResult> {
  // 1. SSRF Validation
  const safeUrl = validateSafeUrl(rawUrl);

  // 2. Fetch with 10s timeout
  const res = await fetch(safeUrl.toString(), {
    method: "GET",
    headers: {
      "User-Agent": "Steve-Agent/2.0 (Security & Systems Assistant; +https://github.com/steve-agent)",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.7",
    },
    signal: AbortSignal.timeout(10000), // 10s timeout
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch URL (${res.status} ${res.statusText}): ${safeUrl.toString()}`);
  }

  // 3. Enforce 2MB size cap
  const contentLength = res.headers.get("Content-Length");
  if (contentLength && parseInt(contentLength, 10) > MAX_BYTES) {
    throw new Error(`Response exceeds 2MB limit (Content-Length: ${contentLength} bytes).`);
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error("Unable to read response body stream.");
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    totalBytes += value.length;
    if (totalBytes > MAX_BYTES) {
      reader.cancel();
      throw new Error(`Response stream exceeded 2MB limit (${totalBytes} bytes received).`);
    }
    chunks.push(value);
  }

  const allBytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    allBytes.set(chunk, offset);
    offset += chunk.length;
  }

  const decoder = new TextDecoder("utf-8");
  const rawHtml = decoder.decode(allBytes);

  // 4. Extract readable text
  const { title, text } = extractReadableText(rawHtml);

  // 5. Truncate to 12,000 characters
  const truncated = text.slice(0, MAX_CHARS);

  // 6. Wrap in <untrusted_web_content> tags for prompt injection defense
  const secureContent = `<untrusted_web_content>\n${truncated}\n</untrusted_web_content>`;

  return {
    title,
    url: safeUrl.toString(),
    content: secureContent,
    chars: truncated.length,
  };
}
