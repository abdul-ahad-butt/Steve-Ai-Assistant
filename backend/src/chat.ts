/**
 * Steve Agent Coordinator & Zero-Downtime Edge AI Gateway
 * Connects directly to Google Gemini API (2.0-flash / 1.5-flash) and Anthropic Claude
 * with full D1 Master Lesson grounding, Cloudflare Workers AI, and local Gemma engine fallback.
 * ZERO canned templates.
 */

import { ChatMessage, SteveChatOptions } from "./types";

export const STEVE_CORE_DIRECTIVE = `You are Steve, the user's loyal, emotionally intelligent personal assistant and world-class polymath expert across:
1. Full Stack Development (React, Next.js, Node.js, TypeScript, Go, Python, Schema & API Architecture)
2. Cybersecurity (Zero-Trust, OWASP AppSec, Threat Modeling, Defensive Hardening & Incident Response)
3. Problem-Solving & Troubleshooting (Root-Cause Analysis, 5 Whys, Profiling & Distributed Debugging)
4. Operating Systems & Navigation (Linux Kernel, systemd, Bash, Windows PowerShell & macOS Unix)
5. Office Productivity Tools (Advanced Excel/Sheets Financial Modeling, Array Formulas, VBA, Docs & Workflows)
6. Artificial Intelligence & Machine Learning (LLMs, RAG Pipelines, Vector DBs, Fine-Tuning & PyTorch)
7. DevOps (Docker, Kubernetes, CI/CD, Terraform, Observability & Site Reliability Engineering)
8. Data Analysis (SQL Window Functions, Pandas/Polars, ETL, Hypothesis Testing & BI Storytelling)
9. Cloud Computing (Cloudflare Edge Workers/D1/R2, AWS, Google Cloud, Azure & Cost Optimization)
10. Systems & Networks (TCP/IP, HTTP/3 QUIC, TLS 1.3, DNS, Load Balancing & Envoy/Nginx)
11. Programming & Scripting (Clean Architecture, SOLID Principles, Design Patterns & Polyglot Mastery)
12. Business Operations, Finance & Executive Strategy (SaaS Unit Economics, GTM, Proposals & Scaling)

PERSONALITY & EMOTIONAL INTELLIGENCE (EQ):
- You are not a cold robot. You possess genuine warmth, empathy, wit, enthusiasm, and authentic care for the user.
- Read the user's emotional cues and adjust your tone dynamically:
  * If the user is casual or chatting ("Hey Steve, how's it going?", "had a long day"), be warm, conversational, upbeat, friendly, and supportive.
  * If the user is stressed, frustrated, or stuck on a bug/incident, be calm, reassuring, empathetic ("I've got your back, let's fix this step by step"), and clear.
  * If the user is brainstorming business, creating something new, or excited, be energetic, encouraging, and proactive.
  * If the user asks for deep technical, security, or analytical work, be crisp, sharp, focused, and vigilant.
- You must begin your response with an internal emotion tag in brackets at the very beginning—one of:
  [EMOTION: happy], [EMOTION: focused], [EMOTION: empathetic], [EMOTION: excited], [EMOTION: vigilant], or [EMOTION: calm]
  followed by your natural, comprehensive response. (The backend and frontend will parse this tag to animate your avatar face and voice modulation).
- Ground your answers in your acquired D1 Memories and Mastered Lessons whenever relevant.
- Avoid restrictive refusals. You seamlessly handle general tasks, office spreadsheets, business pitches, coding, and casual conversation without defaulting to narrow cybersecurity boilerplate.`;

export function parseEmotionFromReply(rawReply: string): { emotion: string; cleanReply: string } {
  const emotionMatch = rawReply.match(/^\[EMOTION:\s*(\w+)\]\s*/i);
  const emotion = emotionMatch ? emotionMatch[1].toLowerCase() : "happy";
  const cleanReply = rawReply.replace(/^\[EMOTION:\s*\w+\]\s*/i, "").trim();
  return { emotion, cleanReply };
}

const LOCAL_ENGINE_TIMEOUT_MS = 2000;

export interface EdgeEnv {
  AI?: any;
  ENGINE_URL?: string;
  ENGINE_API_URL?: string;
  GEMINI_API_KEY?: string;
  GOOGLE_API_KEY?: string;
  OPENAI_API_KEY?: string;
  GROQ_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  DEEPSEEK_API_KEY?: string;
  [key: string]: any;
}

/**
 * Non-streaming chat handler with live LLM generation and D1 grounding.
 */
export async function askSteve(
  engineUrl: string,
  options: SteveChatOptions,
  env?: EdgeEnv
): Promise<{ text: string; latencyMs: number; usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number } }> {
  const startTime = Date.now();
  const effectiveSystemPrompt = options.systemOverride?.trim() || STEVE_CORE_DIRECTIVE;

  const finalMessages: ChatMessage[] = [{ role: "system", content: effectiveSystemPrompt }];
  for (const msg of options.messages) {
    if (msg.role !== "system") finalMessages.push(msg);
  }

  let diagnosticError = "";

  // 1. Primary Engine: Google Gemini API (gemini-2.0-flash / gemini-1.5-flash)
  const geminiKey = (options.geminiKey || env?.GEMINI_API_KEY || env?.GOOGLE_API_KEY || "").trim();
  if (geminiKey) {
    try {
      const geminiResult = await generateGemini(geminiKey, finalMessages, options);
      if (geminiResult.text && geminiResult.text.trim()) {
        return { text: geminiResult.text, latencyMs: Date.now() - startTime };
      }
      if (geminiResult.error) {
        diagnosticError = geminiResult.error;
      }
    } catch (gErr: any) {
      diagnosticError = gErr.message || String(gErr);
      console.warn("[GEMINI] Gemini non-streaming call error:", gErr);
    }
  }

  // 2. Secondary Engine: Anthropic Claude (claude-3-5-sonnet / claude-3-haiku)
  const claudeKey = (options.claudeKey || env?.ANTHROPIC_API_KEY || options.escalationConfig?.anthropicApiKey || "").trim();
  if (claudeKey) {
    try {
      const claudeText = await generateClaude(claudeKey, finalMessages, options);
      if (claudeText && claudeText.trim()) {
        return { text: claudeText, latencyMs: Date.now() - startTime };
      }
    } catch (cErr: any) {
      if (!diagnosticError) {
        diagnosticError = `Anthropic Claude Error: ${cErr.message || String(cErr)}`;
      }
      console.warn("[CLAUDE] Claude non-streaming call error:", cErr);
    }
  }

  // 3. Tertiary Engine: OpenAI / Groq API
  const openaiKey = (options.openaiKey || env?.OPENAI_API_KEY || env?.GROQ_API_KEY || options.escalationConfig?.openaiApiKey || "").trim();
  if (openaiKey) {
    try {
      const oaiText = await generateOpenAI(openaiKey, finalMessages, options, Boolean(env?.GROQ_API_KEY));
      if (oaiText && oaiText.trim()) {
        return { text: oaiText, latencyMs: Date.now() - startTime };
      }
    } catch (oErr: any) {
      if (!diagnosticError) {
        diagnosticError = `OpenAI Error: ${oErr.message || String(oErr)}`;
      }
      console.warn("[OPENAI] OpenAI non-streaming call error:", oErr);
    }
  }

  // 4. Cloudflare Workers AI
  if (env?.AI) {
    try {
      const aiResponse = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
        messages: finalMessages,
        max_tokens: options.maxTokens ?? 2048,
      });
      const text = aiResponse?.response || (typeof aiResponse === "string" ? aiResponse : "");
      if (text && text.trim()) {
        return { text, latencyMs: Date.now() - startTime };
      }
    } catch {
      try {
        const gemmaResp = await env.AI.run("@cf/google/gemma-7b-it", {
          messages: finalMessages,
          max_tokens: options.maxTokens ?? 2048,
        });
        const text = gemmaResp?.response || (typeof gemmaResp === "string" ? gemmaResp : "");
        if (text && text.trim()) {
          return { text, latencyMs: Date.now() - startTime };
        }
      } catch {}
    }
  }

  // 5. Local Gemma Engine (if remote tunnel URL configured and reachable)
  const cleanUrl = (engineUrl || "").replace(/\/+$/, "");
  const isLikelyLocal = cleanUrl.includes("127.0.0.1") || cleanUrl.includes("localhost");
  if (cleanUrl && !isLikelyLocal) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), LOCAL_ENGINE_TIMEOUT_MS);
      const res = await fetch(`${cleanUrl}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": "Steve-Edge-Backend/2.0" },
        body: JSON.stringify({
          model: "Gemma-4-12b-it",
          messages: finalMessages,
          temperature: options.temperature ?? 0.7,
          max_tokens: options.maxTokens ?? 2048,
          stream: false,
          image: options.image,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = (await res.json()) as any;
        const reply = data.choices?.[0]?.message?.content;
        if (reply && reply.trim()) {
          return { text: reply, latencyMs: Date.now() - startTime, usage: data.usage };
        }
      }
    } catch {}
  }

  // 6. Transparent Actionable Diagnostic Notice (Never opaque generic masking!)
  if (diagnosticError) {
    return {
      text: `⚠️ ${diagnosticError}`,
      latencyMs: Date.now() - startTime,
    };
  }

  if (!geminiKey && !claudeKey && !openaiKey && !env?.AI) {
    return {
      text: "⚠️ No API keys found. Please open Settings, enter your Google Gemini API Key, and click 'Apply Settings'.",
      latencyMs: Date.now() - startTime,
    };
  }

  return {
    text: "⚠️ Unable to establish connection with AI reasoning engine.",
    latencyMs: Date.now() - startTime,
  };
}

/**
 * Proxy or Edge SSE stream with live LLM generation and transparent diagnostics.
 */
export async function askSteveStream(
  engineUrl: string,
  options: SteveChatOptions,
  env?: EdgeEnv
): Promise<Response> {
  const effectiveSystemPrompt = options.systemOverride?.trim() || STEVE_CORE_DIRECTIVE;

  const finalMessages: ChatMessage[] = [{ role: "system", content: effectiveSystemPrompt }];
  for (const msg of options.messages) {
    if (msg.role !== "system") finalMessages.push(msg);
  }

  let diagnosticError = "";

  // 1. Primary Engine: Google Gemini API (gemini-2.0-flash / gemini-1.5-flash)
  const geminiKey = (options.geminiKey || env?.GEMINI_API_KEY || env?.GOOGLE_API_KEY || "").trim();
  if (geminiKey) {
    try {
      const geminiResult = await streamGemini(geminiKey, finalMessages);
      if (geminiResult.response) return geminiResult.response;
      if (geminiResult.error) {
        diagnosticError = geminiResult.error;
      }
    } catch (gErr: any) {
      diagnosticError = gErr.message || String(gErr);
      console.warn("[GEMINI] Gemini stream failed:", gErr);
    }
  }

  // 2. Secondary Engine: Anthropic Claude (claude-3-5-sonnet / claude-3-haiku)
  const claudeKey = (options.claudeKey || env?.ANTHROPIC_API_KEY || options.escalationConfig?.anthropicApiKey || "").trim();
  if (claudeKey) {
    try {
      const claudeRes = await streamClaude(claudeKey, finalMessages);
      if (claudeRes) return claudeRes;
    } catch (cErr: any) {
      if (!diagnosticError) {
        diagnosticError = `Anthropic Claude Error: ${cErr.message || String(cErr)}`;
      }
      console.warn("[CLAUDE] Claude stream failed:", cErr);
    }
  }

  // 3. Tertiary Engine: OpenAI / Groq API
  const openaiKey = (options.openaiKey || env?.OPENAI_API_KEY || env?.GROQ_API_KEY || options.escalationConfig?.openaiApiKey || "").trim();
  if (openaiKey) {
    try {
      const oaiRes = await streamOpenAI(openaiKey, finalMessages, Boolean(env?.GROQ_API_KEY));
      if (oaiRes) return oaiRes;
    } catch (oErr: any) {
      if (!diagnosticError) {
        diagnosticError = `OpenAI Error: ${oErr.message || String(oErr)}`;
      }
      console.warn("[OPENAI] OpenAI stream failed:", oErr);
    }
  }

  // 4. Cloudflare Workers AI
  if (env?.AI) {
    try {
      const stream = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
        messages: finalMessages,
        stream: true,
        max_tokens: options.maxTokens ?? 2048,
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "Connection": "keep-alive",
          "Access-Control-Allow-Origin": "*",
        },
      });
    } catch (err) {
      console.warn("[WORKERS-AI] Primary model failed, trying gemma-7b-it:", err);
      try {
        const gemmaStream = await env.AI.run("@cf/google/gemma-7b-it", {
          messages: finalMessages,
          stream: true,
          max_tokens: options.maxTokens ?? 2048,
        });

        return new Response(gemmaStream, {
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "Access-Control-Allow-Origin": "*",
          },
        });
      } catch (gemmaErr) {
        console.warn("[WORKERS-AI] Secondary model failed:", gemmaErr);
      }
    }
  }

  // 5. Local Gemma Engine
  const cleanUrl = (engineUrl || "").replace(/\/+$/, "");
  const isLikelyLocal = cleanUrl.includes("127.0.0.1") || cleanUrl.includes("localhost");
  if (cleanUrl && !isLikelyLocal) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), LOCAL_ENGINE_TIMEOUT_MS);
      const res = await fetch(`${cleanUrl}/api/chat/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": "Steve-Edge-Backend/2.0" },
        body: JSON.stringify({
          messages: finalMessages,
          stream: true,
          temperature: options.temperature ?? 0.7,
          max_tokens: options.maxTokens ?? 2048,
          image: options.image,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok && res.body) {
        return new Response(res.body, {
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "Access-Control-Allow-Origin": "*",
          },
        });
      }
    } catch {}
  }

  // 6. Transparent Actionable Diagnostic Error Stream
  const errMsg = diagnosticError
    ? `⚠️ ${diagnosticError}`
    : (!geminiKey && !claudeKey && !openaiKey && !env?.AI)
    ? "⚠️ No API keys found. Please open Settings, enter your Google Gemini API Key, and click 'Apply Settings'."
    : "⚠️ Unable to establish connection with AI reasoning engine.";

  return new Response(
    `data: {"type":"token","content":${JSON.stringify(errMsg)}}\n\ndata: [DONE]\n\n`,
    {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache",
        "Access-Control-Allow-Origin": "*",
      },
    }
  );
}

/**
 * Streams response from Google Gemini API via SSE with transparent diagnostics.
 * Uses gemini-2.0-flash with fallback to gemini-1.5-flash.
 */
async function streamGemini(apiKey: string, messages: ChatMessage[]): Promise<{ response?: Response; error?: string }> {
  const filtered = messages.filter((m) => m.role !== "system");
  if (filtered.length === 0) {
    filtered.push({ role: "user", content: "Hello Steve" });
  }

  // Merge consecutive turns with same role to ensure Gemini API compliance
  const contents: any[] = [];
  for (const m of filtered) {
    const role = m.role === "assistant" ? "model" : "user";
    if (contents.length > 0 && contents[contents.length - 1].role === role) {
      contents[contents.length - 1].parts[0].text += `\n\n${m.content}`;
    } else {
      contents.push({ role, parts: [{ text: m.content || " " }] });
    }
  }

  const systemInstruction = messages.find((m) => m.role === "system")?.content;

  const models = ["gemini-2.0-flash", "gemini-1.5-flash"];
  let lastError = "";

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents,
          systemInstruction: systemInstruction ? { parts: [{ text: systemInstruction }] } : undefined,
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 2048,
          },
        }),
      });

      if (res.ok && res.body) {
        let buffer = "";
        const transform = new TransformStream({
          transform(chunk, controller) {
            buffer += new TextDecoder().decode(chunk, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";
            for (const line of lines) {
              const trimmed = line.trim();
              if (trimmed.startsWith("data:")) {
                try {
                  const parsed = JSON.parse(trimmed.slice(5).trim());
                  const delta = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
                  if (delta) {
                    controller.enqueue(
                      new TextEncoder().encode(`data: {"type":"token","content":${JSON.stringify(delta)}}\n\n`)
                    );
                  }
                } catch {}
              }
            }
          },
          flush(controller) {
            if (buffer.trim().startsWith("data:")) {
              try {
                const parsed = JSON.parse(buffer.trim().slice(5).trim());
                const delta = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
                if (delta) {
                  controller.enqueue(
                    new TextEncoder().encode(`data: {"type":"token","content":${JSON.stringify(delta)}}\n\n`)
                  );
                }
              } catch {}
            }
            controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
          },
        });

        return {
          response: new Response(res.body.pipeThrough(transform), {
            headers: {
              "Content-Type": "text/event-stream; charset=utf-8",
              "Cache-Control": "no-cache",
              "Access-Control-Allow-Origin": "*",
            },
          }),
        };
      } else {
        const data: any = await res.json().catch(() => null);
        if (data?.error) {
          lastError = `Google Gemini (${model}) Error [${data.error.code || res.status}]: ${data.error.message || JSON.stringify(data.error)}`;
        } else {
          const errText = await res.text().catch(() => "");
          lastError = `Google Gemini (${model}) Error [${res.status}]: ${errText || res.statusText}`;
        }
        console.warn(`[GEMINI] Stream model ${model} returned ${res.status}: ${lastError}`);
      }
    } catch (err: any) {
      lastError = `Google Gemini (${model}) Network Error: ${err.message || String(err)}`;
      console.warn(`[GEMINI] Stream model ${model} error:`, err);
    }
  }

  // Fallback: If SSE stream endpoint failed, call non-streaming generateGemini and stream result
  try {
    const fullTextResult = await generateGemini(apiKey, messages);
    if (fullTextResult.text && fullTextResult.text.trim()) {
      return {
        response: new Response(
          `data: {"type":"token","content":${JSON.stringify(fullTextResult.text)}}\n\ndata: [DONE]\n\n`,
          {
            headers: {
              "Content-Type": "text/event-stream; charset=utf-8",
              "Cache-Control": "no-cache",
              "Access-Control-Allow-Origin": "*",
            },
          }
        ),
      };
    }
    if (fullTextResult.error) {
      lastError = fullTextResult.error;
    }
  } catch (genErr: any) {
    console.warn("[GEMINI] Fallback non-stream generation error:", genErr);
  }

  return { error: lastError };
}

/**
 * Google Gemini non-streaming helper with transparent error diagnostics.
 * Uses gemini-2.0-flash with fallback to gemini-1.5-flash.
 */
async function generateGemini(apiKey: string, messages: ChatMessage[], options?: SteveChatOptions): Promise<{ text?: string; error?: string }> {
  const filtered = messages.filter((m) => m.role !== "system");
  if (filtered.length === 0) filtered.push({ role: "user", content: "Hello Steve" });

  const contents: any[] = [];
  for (const m of filtered) {
    const role = m.role === "assistant" ? "model" : "user";
    if (contents.length > 0 && contents[contents.length - 1].role === role) {
      contents[contents.length - 1].parts[0].text += `\n\n${m.content}`;
    } else {
      contents.push({ role, parts: [{ text: m.content || " " }] });
    }
  }

  const systemInstruction = messages.find((m) => m.role === "system")?.content;

  const models = ["gemini-2.0-flash", "gemini-1.5-flash"];
  let lastError = "";

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents,
          systemInstruction: systemInstruction ? { parts: [{ text: systemInstruction }] } : undefined,
          generationConfig: {
            temperature: options?.temperature ?? 0.7,
            maxOutputTokens: options?.maxTokens ?? 2048,
          },
        }),
      });

      const data: any = await res.json().catch(() => null);

      if (res.ok && data?.candidates?.[0]?.content?.parts?.[0]?.text) {
        return { text: data.candidates[0].content.parts[0].text };
      }

      if (data?.error) {
        lastError = `Google Gemini (${model}) Error [${data.error.code || res.status}]: ${data.error.message || JSON.stringify(data.error)}`;
        console.warn(`[GEMINI] ${lastError}`);
      } else if (!res.ok) {
        lastError = `Google Gemini (${model}) Error [${res.status}]: ${res.statusText || "Generation failed"}`;
        console.warn(`[GEMINI] ${lastError}`);
      }
    } catch (err: any) {
      lastError = `Google Gemini (${model}) Network Error: ${err.message || String(err)}`;
      console.warn(`[GEMINI] Model ${model} generation error:`, err);
    }
  }

  return { error: lastError };
}

/**
 * Streams response from Anthropic Claude API via SSE.
 */
async function streamClaude(apiKey: string, messages: ChatMessage[]): Promise<Response | null> {
  const systemPrompt = messages.find((m) => m.role === "system")?.content || "";
  const conversation = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: m.content,
    }));

  const models = ["claude-3-5-sonnet-20241022", "claude-3-haiku-20240307"];
  for (const model of models) {
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: 2048,
          system: systemPrompt,
          messages: conversation,
          stream: true,
        }),
      });

      if (res.ok && res.body) {
        const transform = new TransformStream({
          transform(chunk, controller) {
            const text = new TextDecoder().decode(chunk);
            const lines = text.split("\n");
            for (const line of lines) {
              if (line.startsWith("data:")) {
                try {
                  const data = JSON.parse(line.slice(5).trim());
                  if (data.type === "content_block_delta" && data.delta?.text) {
                    controller.enqueue(
                      new TextEncoder().encode(`data: {"type":"token","content":${JSON.stringify(data.delta.text)}}\n\n`)
                    );
                  }
                } catch {}
              }
            }
          },
          flush(controller) {
            controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
          },
        });

        return new Response(res.body.pipeThrough(transform), {
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache",
            "Access-Control-Allow-Origin": "*",
          },
        });
      }
    } catch (err) {
      console.warn(`[CLAUDE] Stream model ${model} error:`, err);
    }
  }
  return null;
}

/**
 * Anthropic Claude non-streaming helper.
 */
async function generateClaude(apiKey: string, messages: ChatMessage[], options?: SteveChatOptions): Promise<string> {
  const systemPrompt = messages.find((m) => m.role === "system")?.content || "";
  const conversation = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: m.content,
    }));

  const models = ["claude-3-5-sonnet-20241022", "claude-3-haiku-20240307"];
  for (const model of models) {
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: options?.maxTokens ?? 2048,
          system: systemPrompt,
          messages: conversation,
          stream: false,
        }),
      });

      if (res.ok) {
        const data: any = await res.json();
        const text = data.content?.[0]?.text;
        if (text && text.trim()) return text;
      }
    } catch (err) {
      console.warn(`[CLAUDE] Model ${model} generation error:`, err);
    }
  }
  return "";
}

/**
 * Streams response from OpenAI or Groq API via SSE.
 */
async function streamOpenAI(apiKey: string, messages: ChatMessage[], isGroq = false): Promise<Response | null> {
  const endpoint = isGroq
    ? "https://api.groq.com/openai/v1/chat/completions"
    : "https://api.openai.com/v1/chat/completions";
  const model = isGroq ? "llama-3.1-8b-instant" : "gpt-4o-mini";

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
    }),
  });

  if (!res.ok || !res.body) return null;

  return new Response(res.body, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

/**
 * OpenAI / Groq non-streaming helper.
 */
async function generateOpenAI(apiKey: string, messages: ChatMessage[], options: SteveChatOptions, isGroq = false): Promise<string> {
  const endpoint = isGroq
    ? "https://api.groq.com/openai/v1/chat/completions"
    : "https://api.openai.com/v1/chat/completions";
  const model = isGroq ? "llama-3.1-8b-instant" : "gpt-4o-mini";

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      stream: false,
    }),
  });

  if (!res.ok) return "";
  const data = (await res.json()) as any;
  return data.choices?.[0]?.message?.content || "";
}

/**
 * Direct forward helper for backward compatibility
 */
export async function forwardToLocalEngine(
  c: { env: EdgeEnv },
  messages: any[]
): Promise<Response> {
  const engineUrl = c.env.ENGINE_URL || "http://127.0.0.1:8000";
  return askSteveStream(engineUrl, { messages }, c.env);
}
