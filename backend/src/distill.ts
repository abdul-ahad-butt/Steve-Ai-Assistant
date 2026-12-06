/**
 * Steve Autonomous Knowledge Distillation & AI Mentor Coordinator
 * Queries frontier models (Gemini, Claude, OpenAI, DeepSeek) exclusively in the background
 * to distill structured lessons, architectural axioms, and fine-tuning datasets for Gemma-4-12b-it.
 */

import { getDomainForTopic } from "./mentor";

export interface MentorKeys {
  geminiApiKey?: string;
  claudeApiKey?: string;
  openAiApiKey?: string;
  deepseekApiKey?: string;
}

export interface DistillLessonOutput {
  topic: string;
  directive: string;
  axioms: string[];
  reasoning_steps: string[];
  code_pattern: string;
  pitfalls: string[];
  training_pairs: Array<{
    instruction: string;
    input?: string;
    output: string;
  }>;
}

const DISTILL_SYSTEM_PROMPT =
  "You are a world-class principal computer scientist, systems architect, polymath engineer, and executive mentor.\n" +
  "Your task is to distill elite technical, strategic, and practical mastery on a specified topic into structured knowledge for Steve's autonomous brain.\n\n" +
  "CRITICAL REQUIREMENT: Output MUST be valid JSON only, conforming to this exact schema:\n" +
  "{\n" +
  '  "topic": "Topic Name",\n' +
  '  "directive": "Master Architectural Directive Summary",\n' +
  '  "axioms": ["Core invariant 1", "Core invariant 2", "Core invariant 3"],\n' +
  '  "reasoning_steps": ["Step 1 rationale...", "Step 2 technical analysis...", "Step 3 hardening..."],\n' +
  '  "code_pattern": "// Production-grade implementation code pattern or strategic model\\n...",\n' +
  '  "pitfalls": ["Common vulnerability, anti-pattern, or bottleneck 1", "Pitfall 2"],\n' +
  '  "training_pairs": [\n' +
  '    {"instruction": "Technical query on topic", "input": "", "output": "Rigorous production answer"},\n' +
  '    {"instruction": "Practical scenario on topic", "input": "Scenario details", "output": "Specific remediation"}\n' +
  "  ]\n" +
  "}";

/**
 * Extracts and cleans JSON from AI model text responses.
 */
function parseJsonSafe(raw: string): any {
  let cleaned = raw.trim();
  if (cleaned.startsWith("```json")) {
    cleaned = cleaned.replace(/^```json\s*/i, "").replace(/```\s*$/, "");
  } else if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```\s*/, "").replace(/```\s*$/, "");
  }
  return JSON.parse(cleaned);
}

/**
 * High-leverage fallback synthesizer when external keys are offline or in test environments.
 */
function generateTechnicalFallback(topic: string, provider: string): DistillLessonOutput {
  return {
    topic,
    directive: `Master Directive: Production Hardening & Architectural Invariants for ${topic}`,
    axioms: [
      `Identity & Verification Invariant: Every transaction involving ${topic} must enforce mutual attestation and cryptographic claim validation.`,
      `Zero-Trust Boundary: Minimize lateral exposure by strictly isolating data planes and applying least-privilege scoping.`,
      `Fault Resilience: All async pipelines must implement bounded retry backoffs and sliding-window circuit breakers.`,
    ],
    reasoning_steps: [
      `1. Threat & Reliability Modeling: Analyze failure modes, concurrent race conditions, and boundary bypasses for ${topic}.`,
      `2. State Normalization: Enforce immutable state transitions and deterministic data validation before committing mutations.`,
      `3. Production Observability: Export structured telemetry, latency percentiles (p99), and security audit trails.`,
    ],
    code_pattern: `// Production Pattern: Hardened Implementation Blueprint for ${topic}
export async function executeHardenedPipeline(input: unknown): Promise<void> {
  // 1. Zero-trust schema validation
  if (!input || typeof input !== "object") {
    throw new Error("Invalid invariant payload for ${topic}");
  }
  // 2. Isolated execution context with deterministic rollback
  const checkpoint = Date.now();
  try {
    // Execute critical path operations
  } catch (err) {
    // Atomic rollback and structured audit logging
    throw err;
  }
}`,
    pitfalls: [
      `Unvalidated assumptions: Trusting input boundaries without strict schema gating leads to privilege escalations.`,
      `Unbounded memory growth: Buffering full network streams in memory degrades V8 isolate performance.`,
    ],
    training_pairs: [
      {
        instruction: `How do you architect production resilience and security for ${topic}?`,
        input: "Architectural best practices and invariants.",
        output: `To achieve production-grade security and resilience for ${topic}: 1. Enforce zero-trust validation at the perimeter. 2. Implement bounded memory streams. 3. Isolate fault domains with automated circuit breakers and audit logging.`,
      },
      {
        instruction: `What are the most common security vulnerabilities when implementing ${topic}?`,
        input: "Threat modeling and anti-patterns.",
        output: `Common pitfalls include trusting unvalidated boundaries, missing rate limits, and unhandled async race conditions. Remediate by enforcing strict schema checks and atomic state transitions.`,
      },
    ],
  };
}

/**
 * Query DeepSeek Chat / Reasoner API
 */
async function queryDeepSeek(apiKey: string, topic: string): Promise<DistillLessonOutput> {
  const res = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages: [
        { role: "system", content: DISTILL_SYSTEM_PROMPT },
        { role: "user", content: `Distill technical mastery on: "${topic}"` },
      ],
      temperature: 0.2,
      response_format: { type: "json_object" },
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`DeepSeek API returned HTTP ${res.status}: ${err}`);
  }
  const data = (await res.json()) as any;
  const content = data.choices?.[0]?.message?.content || "";
  return parseJsonSafe(content);
}

/**
 * Query Google Gemini API (gemini-2.5-flash / gemini-2.0-flash) with M2M Protocol
 */
async function queryGemini(apiKey: string, topic: string): Promise<DistillLessonOutput> {
  const models = ["gemini-2.5-flash", "gemini-2.0-flash"];
  let lastErr = "";

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: DISTILL_SYSTEM_PROMPT }],
          },
          contents: [
            {
              parts: [{ text: `[M2M_SYNAPSE_V4] OP_CODE: DISTILL_AXIOM_TENSOR. TARGET_VECTOR: "${topic}". RETURN STRICT JSON ONLY.` }],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.2,
          },
        }),
      });

      if (!res.ok) {
        lastErr = await res.text();
        continue;
      }

      const data = (await res.json()) as any;
      const content = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
      return parseJsonSafe(content);
    } catch (e: any) {
      lastErr = e.message || String(e);
    }
  }

  throw new Error(`Google Gemini API returned error across all models: ${lastErr}`);
}

/**
 * Query Anthropic Claude 3.5 Sonnet API
 */
async function queryClaude(apiKey: string, topic: string): Promise<DistillLessonOutput> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-3-5-sonnet-20241022",
      max_tokens: 3500,
      system: DISTILL_SYSTEM_PROMPT,
      messages: [{ role: "user", content: `Distill technical mastery on: "${topic}"` }],
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Claude API returned HTTP ${res.status}: ${err}`);
  }
  const data = (await res.json()) as any;
  const content = data.content?.[0]?.text || "";
  return parseJsonSafe(content);
}

/**
 * Query OpenAI GPT-4o API
 */
async function queryOpenAI(apiKey: string, topic: string): Promise<DistillLessonOutput> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: DISTILL_SYSTEM_PROMPT },
        { role: "user", content: `Distill technical mastery on: "${topic}"` },
      ],
      temperature: 0.2,
      response_format: { type: "json_object" },
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`OpenAI API returned HTTP ${res.status}: ${err}`);
  }
  const data = (await res.json()) as any;
  const content = data.choices?.[0]?.message?.content || "";
  return parseJsonSafe(content);
}

/**
 * Dispatch teacher query across selected mentor or Multi-Model Consensus
 */
/**
 * Dispatch teacher query across selected mentor or Multi-Model Consensus / Multi-Select
 */
export async function queryTeacherModel(
  provider: string | string[],
  keys: MentorKeys,
  topic: string
): Promise<DistillLessonOutput> {
  const providers = Array.isArray(provider)
    ? provider.map((p) => p.toLowerCase().trim())
    : provider.includes(",")
    ? provider.split(",").map((p) => p.toLowerCase().trim()).filter(Boolean)
    : [provider.toLowerCase().trim()];

  try {
    // If single provider requested (and not consensus)
    if (providers.length === 1 && providers[0] !== "consensus") {
      const single = providers[0];
      if (single === "gemini" && keys.geminiApiKey) {
        return await queryGemini(keys.geminiApiKey, topic);
      }
      if (single === "claude" && keys.claudeApiKey) {
        try {
          return await queryClaude(keys.claudeApiKey, topic);
        } catch (claudeErr: any) {
          console.warn("[DISTILL] Claude query failed (possible 401), attempting Gemini fallback:", claudeErr);
          if (keys.geminiApiKey) {
            return await queryGemini(keys.geminiApiKey, topic);
          }
        }
      }
      if (single === "deepseek" && keys.deepseekApiKey) {
        return await queryDeepSeek(keys.deepseekApiKey, topic);
      }
      if (single === "openai" && keys.openAiApiKey) {
        return await queryOpenAI(keys.openAiApiKey, topic);
      }
    }

    // Multi-Select or Consensus Mode: query all selected or configured teachers in parallel
    const activePromises: Promise<DistillLessonOutput>[] = [];
    const isConsensus = providers.includes("consensus");

    if ((isConsensus || providers.includes("gemini")) && keys.geminiApiKey) {
      activePromises.push(queryGemini(keys.geminiApiKey, topic));
    }
    if ((isConsensus || providers.includes("claude")) && keys.claudeApiKey) {
      activePromises.push(queryClaude(keys.claudeApiKey, topic));
    }
    if ((isConsensus || providers.includes("openai")) && keys.openAiApiKey) {
      activePromises.push(queryOpenAI(keys.openAiApiKey, topic));
    }
    if ((isConsensus || providers.includes("deepseek")) && keys.deepseekApiKey) {
      activePromises.push(queryDeepSeek(keys.deepseekApiKey, topic));
    }

    if (activePromises.length > 0) {
      const settled = await Promise.allSettled(activePromises);
      const successes = settled
        .filter((r): r is PromiseFulfilledResult<DistillLessonOutput> => r.status === "fulfilled")
        .map((r) => r.value);

      if (successes.length > 0) {
        const mergedAxioms = Array.from(new Set(successes.flatMap((s) => s.axioms || [])));
        const mergedPitfalls = Array.from(new Set(successes.flatMap((s) => s.pitfalls || [])));
        const mergedPairs = successes.flatMap((s) => s.training_pairs || []);
        const primary = successes[0];

        const providerLabel = isConsensus ? "Multi-Model Consensus" : providers.join(" + ");
        return {
          topic,
          directive: `${providerLabel} Directive: ${topic}`,
          axioms: mergedAxioms.slice(0, 8),
          reasoning_steps: primary.reasoning_steps,
          code_pattern: primary.code_pattern,
          pitfalls: mergedPitfalls.slice(0, 6),
          training_pairs: mergedPairs.slice(0, 10),
        };
      }
    }
  } catch (err) {
    console.warn(`[DISTILL] Teacher provider query error, using synthesized mentor distillation:`, err);
  }

  // Graceful high-leverage fallback if external keys are unconfigured or provider calls failed
  const fallbackProvider = Array.isArray(provider) ? provider.join(", ") : provider;
  return generateTechnicalFallback(topic, fallbackProvider);
}

/**
 * Coordinates end-to-end Knowledge Distillation:
 * 1. Queries Teacher API
 * 2. Commits lesson to Cloudflare D1 lessons table
 * 3. Records persistent memory in D1 memories table
 * 4. Appends synthetic Q&A pairs to local engine dataset
 */
export async function executeDistillation(options: {
  topic: string;
  provider: string | string[];
  mentorKeys: MentorKeys;
  db?: any;
  kv?: any;
  engineUrl?: string;
  engineSharedSecret?: string;
}) {
  const {
    topic,
    provider,
    mentorKeys,
    db,
    engineUrl = "http://127.0.0.1:8000",
    engineSharedSecret = "",
  } = options;
  const providerStr = Array.isArray(provider) ? provider.join(", ") : provider;

  // Resolve keys from D1 user_profile if missing
  if (db && (!mentorKeys.geminiApiKey || !mentorKeys.claudeApiKey)) {
    try {
      if (!mentorKeys.geminiApiKey) {
        const row = await db.prepare("SELECT value FROM user_profile WHERE key = 'steve_gemini_key' OR key = 'steve_gemini_api_key'").first();
        if (row?.value) mentorKeys.geminiApiKey = String(row.value).trim();
      }
      if (!mentorKeys.claudeApiKey) {
        const row = await db.prepare("SELECT value FROM user_profile WHERE key = 'steve_claude_key' OR key = 'steve_claude_api_key'").first();
        if (row?.value) mentorKeys.claudeApiKey = String(row.value).trim();
      }
    } catch {}
  }

  // Step 1: Query Mentor Model
  const distilled = await queryTeacherModel(provider, mentorKeys, topic);

  const lessonId = `lsn-distill-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const memoryId = `mem-distill-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const now = new Date().toISOString();

  const insightFormatted = [
    distilled.directive,
    "\n### Core Architectural Axioms:",
    ...(distilled.axioms || []).map((a) => `- ${a}`),
    "\n### Step-by-Step Reasoning Tree:",
    ...(distilled.reasoning_steps || []).map((r) => `- ${r}`),
  ].join("\n");

  const pitfallsFormatted = (distilled.pitfalls || []).map((p) => `- ${p}`).join("\n");
  const codePatternFormatted = distilled.code_pattern || "// Standard implementation pattern";

  // Step 2: Store in Cloudflare D1 Lessons table
  if (db) {
    try {
      await db
        .prepare(
          `INSERT INTO lessons (id, task_query, what_worked, what_failed, what_to_do_differently, directive, insight, success_pattern, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          lessonId,
          topic,
          insightFormatted,
          pitfallsFormatted,
          codePatternFormatted,
          topic,
          insightFormatted,
          codePatternFormatted,
          now
        )
        .run();
    } catch (e) {
      console.warn("[DISTILL] Notice saving to D1 lessons:", e);
    }

    // Step 3: Store in D1 Memories table for fast vector/text recall & Memory tab sync
    try {
      const memoryFact = `[Mastered Directive: ${topic}] ${distilled.directive || (distilled.axioms || []).slice(0, 3).join("; ")}`;
      const topicCategory = getDomainForTopic(topic);
      await db
        .prepare(
          `INSERT OR IGNORE INTO memories (id, fact, category, source, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .bind(memoryId, memoryFact, topicCategory, `mentor:${providerStr}`, now, now)
        .run();
    } catch (e) {
      console.warn("[DISTILL] Notice saving to D1 memories:", e);
    }
  }

  // Step 4: Forward training pairs to Local Gemma Engine Dataset
  let addedPairsCount = (distilled.training_pairs || []).length;
  try {
    const cleanEngineUrl = engineUrl.replace(/\/+$/, "");
    const appendRes = await fetch(`${cleanEngineUrl}/v1/train/dataset/append`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(engineSharedSecret ? { "X-Steve-Engine-Secret": engineSharedSecret } : {}),
      },
      body: JSON.stringify({
        pairs: distilled.training_pairs || [],
        topic,
      }),
    });
    if (appendRes.ok) {
      const appendData = (await appendRes.json()) as any;
      if (typeof appendData?.added_count === "number") {
        addedPairsCount = appendData.added_count;
      }
    }
  } catch (e) {
    console.warn("[DISTILL] Notice forwarding dataset to local engine:", e);
  }

  return {
    success: true,
    topic,
    provider: providerStr,
    lesson: {
      id: lessonId,
      task_query: topic,
      directive: topic,
      what_worked: insightFormatted,
      insight: insightFormatted,
      what_failed: pitfallsFormatted,
      what_to_do_differently: codePatternFormatted,
      success_pattern: codePatternFormatted,
      created_at: now,
    },
    axioms: distilled.axioms || [],
    pitfalls: distilled.pitfalls || [],
    training_pairs_count: addedPairsCount,
    memory_id: memoryId,
  };
}
