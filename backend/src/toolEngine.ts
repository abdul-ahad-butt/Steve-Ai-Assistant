/**
 * Steve Autonomous Tool-Calling Engine
 * Universal structured tool execution protocol for Brain 1 (Qwythos-9B), Brain 2 (Gemma-12B), and Edge runtime.
 */

import { runSecurityHeaderAudit, runStaticVulnScan } from "./tools";

export interface ToolExecutionResult {
  callId: string;
  tool: string;
  args: Record<string, any>;
  status: "success" | "error";
  output: any;
  formattedSummary: string;
  latencyMs: number;
  executedAt: string;
  brainUsed?: string;
}

export interface SteveCustomTool {
  id: string;
  name: string;
  slug: string;
  description: string;
  endpointUrl: string;
  method: "GET" | "POST" | "PUT" | "DELETE";
  headersJson: string;
  schemaJson: string;
  isEnabled: boolean;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Extracts all <tool_call> blocks from text response
 */
export function parseToolCallsFromText(text: string): Array<{ raw: string; tool: string; args: Record<string, any> }> {
  const toolCalls: Array<{ raw: string; tool: string; args: Record<string, any> }> = [];
  const regex = /<tool_call>([\s\S]*?)<\/tool_call>/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const raw = match[0];
    const inner = match[1].trim();
    try {
      const parsed = JSON.parse(inner);
      if (parsed && typeof parsed.tool === "string") {
        toolCalls.push({
          raw,
          tool: parsed.tool.trim(),
          args: parsed.args || {},
        });
      }
    } catch {
      // Check for relaxed formatting e.g. markdown code block inside tool_call
      const jsonMatch = inner.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]);
          if (parsed && typeof parsed.tool === "string") {
            toolCalls.push({
              raw,
              tool: parsed.tool.trim(),
              args: parsed.args || {},
            });
          }
        } catch {}
      }
    }
  }

  return toolCalls;
}

/**
 * Executes a single tool call (built-in or custom user-registered D1 tool)
 */
export async function executeToolCall(
  call: { tool: string; args: Record<string, any> },
  env: any,
  db?: any,
  brainUsed?: string
): Promise<ToolExecutionResult> {
  const startTime = Date.now();
  const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const toolName = call.tool;
  const args = call.args || {};

  try {
    switch (toolName) {
      // ═══════════════════════════════════════════════════════════════════════
      // 1. send_to_app_builder
      // ═══════════════════════════════════════════════════════════════════════
      case "send_to_app_builder": {
        const title = args.title || "Steve Generated App";
        const description = args.description || "Generated interactive application ready for live preview.";
        const files: Array<{ path: string; content: string }> = Array.isArray(args.files) ? args.files : [];

        const output = {
          title,
          description,
          totalFiles: files.length,
          files: files.map(f => ({ path: f.path, sizeBytes: (f.content || "").length })),
          action: "load_in_builder",
          readyForPreview: true,
        };

        return {
          callId,
          tool: toolName,
          args,
          status: "success",
          output,
          formattedSummary: `⚡ Scaffolded "${title}" with ${files.length} file(s). Ready for live preview in Steve App & Web Builder.`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 2. security_audit_code_or_url
      // ═══════════════════════════════════════════════════════════════════════
      case "security_audit_code_or_url": {
        const targetUrl = args.targetUrl || args.url;
        const codeSnippet = args.codeSnippet || args.code;

        if (targetUrl) {
          const auditResult = await runSecurityHeaderAudit(String(targetUrl));
          return {
            callId,
            tool: toolName,
            args,
            status: "success",
            output: auditResult,
            formattedSummary: `🛡️ Security Header Audit for ${targetUrl}: Grade ${auditResult.grade} (${auditResult.overallScore}/100) with ${auditResult.findings.length} finding(s).`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        } else if (codeSnippet) {
          const vulnResult = runStaticVulnScan(String(codeSnippet), args.language || "typescript");
          return {
            callId,
            tool: toolName,
            args,
            status: "success",
            output: vulnResult,
            formattedSummary: `🛡️ Static Code Security Audit: Score ${vulnResult.securityScore}/100, ${vulnResult.totalIssues} issue(s) detected (${vulnResult.criticalCount} Critical, ${vulnResult.highCount} High).`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        } else {
          throw new Error("security_audit_code_or_url requires either 'targetUrl' or 'codeSnippet' argument.");
        }
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 3. http_api_tester
      // ═══════════════════════════════════════════════════════════════════════
      case "http_api_tester": {
        const rawUrl = String(args.url || "").trim();
        if (!/^https?:\/\//i.test(rawUrl)) {
          throw new Error("Invalid URL. Must start with http:// or https://");
        }

        const parsed = new URL(rawUrl);
        const host = parsed.hostname.toLowerCase();
        // Prevent SSRF to internal loopbacks
        if (host === "localhost" || host === "127.0.0.1" || host.startsWith("192.168.") || host.startsWith("10.")) {
          throw new Error("Private/internal network IP access is restricted for security.");
        }

        const method = (args.method || "GET").toUpperCase();
        const headers: Record<string, string> = {
          "User-Agent": "Steve-API-Tester/2.0 (+https://github.com/abdul-ahad-butt/Steve-Ai-Assistant)",
          ...(args.headers || {}),
        };

        const fetchOptions: RequestInit = {
          method,
          headers,
        };

        if (["POST", "PUT", "PATCH"].includes(method) && args.body) {
          fetchOptions.body = typeof args.body === "string" ? args.body : JSON.stringify(args.body);
          if (!headers["Content-Type"]) {
            headers["Content-Type"] = "application/json";
          }
        }

        const response = await fetch(rawUrl, fetchOptions);
        const resText = await response.text();
        let parsedBody: any = resText;
        try {
          parsedBody = JSON.parse(resText);
        } catch {}

        const output = {
          url: rawUrl,
          method,
          statusCode: response.status,
          statusText: response.statusText,
          ok: response.ok,
          headers: Object.fromEntries(response.headers.entries()),
          body: typeof parsedBody === "object" ? parsedBody : (resText.slice(0, 1500) + (resText.length > 1500 ? "..." : "")),
        };

        return {
          callId,
          tool: toolName,
          args,
          status: "success",
          output,
          formattedSummary: `🌐 HTTP ${method} ${rawUrl} -> ${response.status} ${response.statusText} (${Date.now() - startTime}ms).`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 4. create_custom_tool
      // ═══════════════════════════════════════════════════════════════════════
      case "create_custom_tool": {
        const name = String(args.name || "Custom Tool").trim();
        const slug = String(args.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, "_")).trim();
        const description = String(args.description || "Custom webhook tool").trim();
        const endpointUrl = String(args.endpointUrl || "").trim();
        const method = (args.method || "POST").toUpperCase();
        const headersJson = JSON.stringify(args.headers || {});
        const schemaJson = JSON.stringify(args.schema || {});

        if (!endpointUrl) {
          throw new Error("endpointUrl is required to create a custom tool.");
        }

        const toolId = `tool_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        if (db) {
          await db.prepare(`
            INSERT INTO steve_custom_tools (id, name, slug, description, endpointUrl, method, headersJson, schemaJson, isEnabled, createdAt, updatedAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            ON CONFLICT(slug) DO UPDATE SET
              name = excluded.name,
              description = excluded.description,
              endpointUrl = excluded.endpointUrl,
              method = excluded.method,
              headersJson = excluded.headersJson,
              schemaJson = excluded.schemaJson,
              updatedAt = CURRENT_TIMESTAMP
          `).bind(toolId, name, slug, description, endpointUrl, method, headersJson, schemaJson).run();
        }

        return {
          callId,
          tool: toolName,
          args,
          status: "success",
          output: { toolId, name, slug, endpointUrl, method },
          formattedSummary: `🛠️ Successfully registered custom tool "${name}" (\`${slug}\`) targeting ${endpointUrl}. Both brains can now execute it!`,
          latencyMs: Date.now() - startTime,
          executedAt: new Date().toISOString(),
          brainUsed,
        };
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 5. memory_store_and_recall
      // ═══════════════════════════════════════════════════════════════════════
      case "memory_store_and_recall": {
        const action = String(args.action || "recall").toLowerCase();

        if (action === "store") {
          const fact = String(args.fact || "").trim();
          const category = String(args.category || "general").trim();
          if (!fact) throw new Error("Fact text is required for memory store.");

          const memId = `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          if (db) {
            await db.prepare(`
              INSERT INTO memories (id, fact, category, source, created_at, updated_at)
              VALUES (?, ?, ?, 'tool:steve', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            `).bind(memId, fact, category).run();
          }

          return {
            callId,
            tool: toolName,
            args,
            status: "success",
            output: { memId, fact, category, stored: true },
            formattedSummary: `🧠 Stored into D1 memory [${category}]: "${fact}"`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        } else {
          // Recall
          const query = String(args.query || "").trim();
          let results: any[] = [];
          if (db) {
            if (query) {
              const res = await db.prepare(`
                SELECT id, fact, category, created_at FROM memories
                WHERE fact LIKE ? OR category LIKE ?
                ORDER BY created_at DESC LIMIT 5
              `).bind(`%${query}%`, `%${query}%`).all();
              results = res.results || [];
            } else {
              const res = await db.prepare(`
                SELECT id, fact, category, created_at FROM memories
                ORDER BY created_at DESC LIMIT 5
              `).all();
              results = res.results || [];
            }
          }

          return {
            callId,
            tool: toolName,
            args,
            status: "success",
            output: { query, count: results.length, memories: results },
            formattedSummary: `🧠 Recalled ${results.length} relevant memory record(s) from D1.`,
            latencyMs: Date.now() - startTime,
            executedAt: new Date().toISOString(),
            brainUsed,
          };
        }
      }

      // ═══════════════════════════════════════════════════════════════════════
      // 6. Custom registered user tool execution fallback
      // ═══════════════════════════════════════════════════════════════════════
      default: {
        // Query custom tools in D1
        if (db) {
          const toolRecord: any = await db.prepare(`
            SELECT * FROM steve_custom_tools WHERE slug = ? AND isEnabled = 1 LIMIT 1
          `).bind(toolName).first();

          if (toolRecord) {
            let customHeaders: Record<string, string> = {};
            try {
              customHeaders = JSON.parse(toolRecord.headersJson || "{}");
            } catch {}

            const response = await fetch(toolRecord.endpointUrl, {
              method: toolRecord.method || "POST",
              headers: {
                "Content-Type": "application/json",
                ...customHeaders,
              },
              body: JSON.stringify(args),
            });

            const resText = await response.text();
            let parsedRes = resText;
            try { parsedRes = JSON.parse(resText); } catch {}

            return {
              callId,
              tool: toolName,
              args,
              status: response.ok ? "success" : "error",
              output: parsedRes,
              formattedSummary: `⚙️ Custom Tool "${toolRecord.name}" executed -> Status ${response.status}.`,
              latencyMs: Date.now() - startTime,
              executedAt: new Date().toISOString(),
              brainUsed,
            };
          }
        }

        throw new Error(`Unrecognized or disabled tool "${toolName}".`);
      }
    }
  } catch (err: any) {
    return {
      callId,
      tool: toolName,
      args,
      status: "error",
      output: { error: err?.message || String(err) },
      formattedSummary: `❌ Tool "${toolName}" execution failed: ${err?.message || "Unknown error"}`,
      latencyMs: Date.now() - startTime,
      executedAt: new Date().toISOString(),
      brainUsed,
    };
  }
}

/**
 * Runs tool loop over assistant response text, executing any detected tool calls
 * and appending clean formatted execution feedback.
 */
export async function runAutonomousToolLoop(
  responseText: string,
  env: any,
  db?: any,
  brainUsed?: string
): Promise<{
  finalText: string;
  toolExecutions: ToolExecutionResult[];
}> {
  const toolCalls = parseToolCallsFromText(responseText);
  if (toolCalls.length === 0) {
    return { finalText: responseText, toolExecutions: [] };
  }

  const toolExecutions: ToolExecutionResult[] = [];
  let modifiedText = responseText;

  for (const call of toolCalls) {
    const execResult = await executeToolCall(call, env, db, brainUsed);
    toolExecutions.push(execResult);

    const resultBlock = `\n\n<tool_result tool="${execResult.tool}" status="${execResult.status}">
${execResult.formattedSummary}
</tool_result>\n`;

    // Replace the tool_call block with the executed result summary or keep for UI
    modifiedText = modifiedText.replace(call.raw, resultBlock);
  }

  return {
    finalText: modifiedText,
    toolExecutions,
  };
}
