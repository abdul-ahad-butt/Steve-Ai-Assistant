/**
 * Persistent Memory Module (Cloudflare D1 + KV)
 * Implements remember, recall, forget, sensitive data filtering,
 * conversation logging, user profiling, and note storage.
 */

export class SensitiveDataError extends Error {
  constructor(reason: string) {
    super(`Security Filter: Memory rejected. ${reason}`);
    this.name = "SensitiveDataError";
  }
}

/**
 * Sensitive Information Filter
 * Strictly rejects passwords, API keys, bearer tokens, and private keys.
 */
export function checkSensitiveContent(content: string): void {
  if (!content || typeof content !== "string") return;

  const patterns = [
    { regex: /sk-[a-zA-Z0-9_-]{20,}/i, label: "OpenAI API Key" },
    { regex: /AIza[0-9A-Za-z-_]{35}/i, label: "Google API Key" },
    { regex: /gh[pousr]_[A-Za-z0-9_]{36,}/i, label: "GitHub Personal Access Token" },
    { regex: /AKIA[0-9A-Z]{16}/i, label: "AWS Access Key ID" },
    { regex: /xox[baprs]-[0-9a-zA-Z]{10,}/i, label: "Slack Token" },
    { regex: /\b\d{9,10}:[A-Za-z0-9_-]{35}\b/i, label: "Telegram Bot Token" },
    { regex: /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/i, label: "JWT Bearer Token" },
    { regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/i, label: "Cryptographic Private Key" },
    { regex: /(?:password|passwd|pwd)\s*(?:is|=|:)\s*["']?[^\s"']{4,}["']?/i, label: "Plaintext Password" },
    { regex: /(?:api[_-]?key|secret[_-]?key|auth[_-]?token)\s*(?:is|=|:)\s*["']?[^\s"']{8,}["']?/i, label: "Secret Key" },
    { regex: /bearer\s+[a-zA-Z0-9._~+/-]+=*/i, label: "Bearer Authorization Token" },
  ];

  for (const { regex, label } of patterns) {
    if (regex.test(content)) {
      throw new SensitiveDataError(`Detected potential credential/secret (${label}). Steve never stores sensitive credentials in persistent memory.`);
    }
  }
}

export interface MemoryRecord {
  id: string;
  fact: string;
  category: string;
  source: string;
  created_at: string;
  updated_at: string;
}

export interface RememberOptions {
  fact: string;
  category?: string;
  source?: string;
}

export interface RecallResult {
  memories: MemoryRecord[];
  formattedContext: string;
}

export class MemoryService {
  constructor(
    private db?: any,
    private kv?: any
  ) {}

  /**
   * Remember: Stores a new validated fact into D1 and KV.
   */
  async remember(options: RememberOptions): Promise<MemoryRecord> {
    const fact = options.fact?.trim();
    if (!fact) {
      throw new Error("Fact cannot be empty.");
    }

    // 1. Enforce sensitive content filter
    checkSensitiveContent(fact);

    const id = `mem-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
    const category = options.category?.trim() || "general";
    const source = options.source?.trim() || "user";
    const now = new Date().toISOString();

    if (this.db) {
      await this.db
        .prepare(
          "INSERT INTO memories (id, fact, category, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
        )
        .bind(id, fact, category, source, now, now)
        .run();
    }

    if (this.kv) {
      await this.kv.put(`mem:${id}`, JSON.stringify({ id, fact, category, source, created_at: now }));
    }

    return {
      id,
      fact,
      category,
      source,
      created_at: now,
      updated_at: now,
    };
  }

  /**
   * Recall: Queries memories using keyword matching and recency ranking.
   * Strictly filters out robotic mentor study noise so personal user context remains clean.
   */
  async recall(query: string, limit = 5): Promise<RecallResult> {
    const cleanQuery = query?.trim() || "";
    let memories: MemoryRecord[] = [];

    const noiseFilter = "(source IS NULL OR source != 'lesson_sync') AND fact NOT LIKE '[Mastered Directive:%' AND fact NOT LIKE '[M2M Learned:%'";

    if (this.db) {
      if (cleanQuery) {
        // Tokenize search terms for keyword matching
        const words = cleanQuery
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length > 2);

        if (words.length > 0) {
          // Construct SQL query with LIKE clauses
          const conditions = words.map(() => "(LOWER(fact) LIKE ? OR LOWER(category) LIKE ?)").join(" OR ");
          const bindings: string[] = [];
          for (const w of words) {
            bindings.push(`%${w}%`, `%${w}%`);
          }

          const sql = `SELECT * FROM memories WHERE (${conditions}) AND ${noiseFilter} ORDER BY created_at DESC LIMIT ?`;
          const res = await this.db.prepare(sql).bind(...bindings, limit).all();
          memories = (res.results || []) as MemoryRecord[];
        } else {
          const res = await this.db.prepare(`SELECT * FROM memories WHERE ${noiseFilter} ORDER BY created_at DESC LIMIT ?`).bind(limit).all();
          memories = (res.results || []) as MemoryRecord[];
        }
      } else {
        const res = await this.db.prepare(`SELECT * FROM memories WHERE ${noiseFilter} ORDER BY created_at DESC LIMIT ?`).bind(limit).all();
        memories = (res.results || []) as MemoryRecord[];
      }
    } else if (this.kv) {
      // KV Fallback if D1 is not available
      const list = await this.kv.list({ prefix: "mem:" });
      const items: MemoryRecord[] = [];
      for (const key of list.keys.slice(0, 20)) {
        const raw = await this.kv.get(key.name);
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (
              parsed.source !== "lesson_sync" &&
              !parsed.fact?.startsWith("[Mastered Directive:") &&
              !parsed.fact?.startsWith("[M2M Learned:")
            ) {
              items.push(parsed);
            }
          } catch {
            // pass
          }
        }
      }
      memories = items.slice(0, limit);
    }

    const formattedContext = memories.length > 0
      ? `Persistent Memories & Relevant Context:\n${memories.map((m, i) => `${i + 1}. [${m.category}] ${m.fact}`).join("\n")}`
      : "";

    return { memories, formattedContext };
  }

  /**
   * Forget: Deletes memory by ID.
   */
  async forget(id: string): Promise<boolean> {
    if (!id) return false;

    if (this.db) {
      await this.db.prepare("DELETE FROM memories WHERE id = ?").bind(id).run();
    }

    if (this.kv) {
      await this.kv.delete(`mem:${id}`);
    }

    return true;
  }

  /**
   * Purge all robotic mentor distillation blocks from the user's personal memory core.
   */
  async purgeMentorNoise(): Promise<number> {
    if (!this.db) return 0;
    try {
      const res = await this.db.prepare(`
        DELETE FROM memories
        WHERE source = 'lesson_sync'
           OR fact LIKE '[Mastered Directive:%'
           OR fact LIKE '[M2M Learned:%'
      `).run();
      return Number(res?.meta?.changes || 0);
    } catch {
      return 0;
    }
  }

  /**
   * List: Retrieves memories with pagination and optional search filter.
   * By default (includeNoise = false), mentor-generated walls of text are excluded.
   */
  async list(search = "", limit = 50, offset = 0, includeNoise = false): Promise<{ memories: MemoryRecord[]; total: number }> {
    if (!this.db) {
      return { memories: [], total: 0 };
    }

    const noiseClause = includeNoise
      ? "1=1"
      : "(source IS NULL OR source != 'lesson_sync') AND fact NOT LIKE '[Mastered Directive:%' AND fact NOT LIKE '[M2M Learned:%'";

    if (search.trim()) {
      const term = `%${search.trim().toLowerCase()}%`;
      const countRes = await this.db
        .prepare(`SELECT COUNT(*) as count FROM memories WHERE (LOWER(fact) LIKE ? OR LOWER(category) LIKE ?) AND ${noiseClause}`)
        .bind(term, term)
        .first();
      const total = Number(countRes?.count || 0);

      const res = await this.db
        .prepare(`SELECT * FROM memories WHERE (LOWER(fact) LIKE ? OR LOWER(category) LIKE ?) AND ${noiseClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
        .bind(term, term, limit, offset)
        .all();

      return { memories: (res.results || []) as MemoryRecord[], total };
    }

    const countRes = await this.db.prepare(`SELECT COUNT(*) as count FROM memories WHERE ${noiseClause}`).first();
    const total = Number(countRes?.count || 0);

    const res = await this.db
      .prepare(`SELECT * FROM memories WHERE ${noiseClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .bind(limit, offset)
      .all();

    return { memories: (res.results || []) as MemoryRecord[], total };
  }

  /**
   * Update: Edits an existing memory.
   */
  async update(id: string, fact: string, category?: string): Promise<MemoryRecord> {
    const cleanFact = fact.trim();
    if (!cleanFact) {
      throw new Error("Fact cannot be empty.");
    }

    checkSensitiveContent(cleanFact);

    if (!this.db) {
      throw new Error("D1 Database not available.");
    }

    const existing = await this.db.prepare("SELECT * FROM memories WHERE id = ?").bind(id).first();
    if (!existing) {
      throw new Error(`Memory with ID '${id}' not found.`);
    }

    const newCategory = category?.trim() || existing.category || "general";
    const now = new Date().toISOString();

    await this.db
      .prepare("UPDATE memories SET fact = ?, category = ?, updated_at = ? WHERE id = ?")
      .bind(cleanFact, newCategory, now, id)
      .run();

    if (this.kv) {
      await this.kv.put(
        `mem:${id}`,
        JSON.stringify({ ...existing, fact: cleanFact, category: newCategory, updated_at: now })
      );
    }

    return {
      id,
      fact: cleanFact,
      category: newCategory,
      source: existing.source || "user",
      created_at: existing.created_at || now,
      updated_at: now,
    };
  }
}
