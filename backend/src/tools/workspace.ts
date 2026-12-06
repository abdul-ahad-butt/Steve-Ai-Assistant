/**
 * Workspace Service (Phase 6)
 * Handles sandboxed workspace operations, path traversal validation,
 * human-in-the-loop approvals for mutating operations, and comprehensive audit logging.
 */

export interface AuditLogEntry {
  id: string;
  action: "list_files" | "read_file" | "write_file" | "execute_command" | "approve" | "reject";
  target: string;
  status: "pending" | "approved" | "rejected" | "executed" | "failed" | "blocked_security";
  actor: "steve_agent" | "web_admin" | "telegram_admin";
  details?: string;
  ip_address?: string;
  created_at?: string;
}

export interface WorkspaceApprovalItem {
  id: string;
  tool: "write_workspace_file" | "execute_command";
  target: string;
  payload: string; // JSON string
  status: "pending" | "approved" | "rejected" | "executed" | "failed";
  requested_by: string;
  resolved_by?: string | null;
  result_output?: string;
  created_at: string;
  resolved_at?: string | null;
}

export class WorkspaceService {
  private engineSharedSecret: string;

  constructor(
    private db: any,
    private engineUrl: string = "http://127.0.0.1:8000",
    engineSharedSecret: string = ""
  ) {
    this.engineSharedSecret = String(engineSharedSecret || "").trim();
  }

  private getEngineHeaders(extra: Record<string, string> = {}): Record<string, string> {
    return {
      ...extra,
      ...(this.engineSharedSecret ? { "X-Steve-Engine-Secret": this.engineSharedSecret } : {}),
    };
  }

  /**
   * Log an action to the D1 workspace_audit_log table
   */
  async logAudit(entry: {
    action: string;
    target: string;
    status: string;
    actor: string;
    details?: string;
    ipAddress?: string;
  }): Promise<string> {
    const id = `audit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    if (this.db) {
      try {
        await this.db
          .prepare(
            `INSERT INTO workspace_audit_log (id, action, target, status, actor, details, ip_address, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`
          )
          .bind(
            id,
            entry.action,
            entry.target,
            entry.status,
            entry.actor,
            entry.details || "",
            entry.ipAddress || ""
          )
          .run();
      } catch (e) {
        console.warn("[WORKSPACE-AUDIT] Log insert warning:", e);
      }
    }
    return id;
  }

  /**
   * Retrieve audit logs with optional limit and filter
   */
  async getAuditLogs(limit = 50, action?: string): Promise<AuditLogEntry[]> {
    if (!this.db) return [];
    try {
      let query = `SELECT * FROM workspace_audit_log`;
      const params: any[] = [];
      if (action) {
        query += ` WHERE action = ?`;
        params.push(action);
      }
      query += ` ORDER BY created_at DESC LIMIT ?`;
      params.push(limit);

      const res = await this.db.prepare(query).bind(...params).all();
      return (res.results || []) as AuditLogEntry[];
    } catch (e) {
      console.warn("[WORKSPACE-AUDIT] Failed to fetch audit logs:", e);
      return [];
    }
  }

  /**
   * Create a pending approval request for a mutating or shell command action
   */
  async createApproval(
    tool: "write_workspace_file" | "execute_command",
    target: string,
    payload: any,
    requestedBy = "steve_agent",
    ipAddress = ""
  ): Promise<WorkspaceApprovalItem> {
    const id = `appr-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const payloadStr = typeof payload === "string" ? payload : JSON.stringify(payload);

    if (this.db) {
      try {
        await this.db
          .prepare(
            `INSERT INTO workspace_approvals (id, tool, target, payload, status, requested_by, created_at)
             VALUES (?, ?, ?, ?, 'pending', ?, CURRENT_TIMESTAMP)`
          )
          .bind(id, tool, target, payloadStr, requestedBy)
          .run();
      } catch (e) {
        console.warn("[WORKSPACE-APPROVAL] Create approval warning:", e);
      }
    }

    await this.logAudit({
      action: tool === "write_workspace_file" ? "write_file" : "execute_command",
      target,
      status: "pending",
      actor: requestedBy,
      details: `Created approval request ${id}`,
      ipAddress,
    });

    return {
      id,
      tool,
      target,
      payload: payloadStr,
      status: "pending",
      requested_by: requestedBy,
      created_at: new Date().toISOString(),
    };
  }

  /**
   * Retrieve approvals list
   */
  async getApprovals(status?: string): Promise<WorkspaceApprovalItem[]> {
    if (!this.db) return [];
    try {
      let query = `SELECT * FROM workspace_approvals`;
      const params: any[] = [];
      if (status) {
        query += ` WHERE status = ?`;
        params.push(status);
      }
      query += ` ORDER BY created_at DESC LIMIT 50`;
      const res = await this.db.prepare(query).bind(...params).all();
      return (res.results || []) as WorkspaceApprovalItem[];
    } catch (e) {
      console.warn("[WORKSPACE-APPROVAL] Failed to fetch approvals:", e);
      return [];
    }
  }

  /**
   * Approve and execute a pending approval request
   */
  async approve(
    approvalId: string,
    resolvedBy = "admin",
    ipAddress = ""
  ): Promise<{ success: boolean; result?: any; error?: string }> {
    let approval: WorkspaceApprovalItem | null = null;
    if (this.db) {
      const res = await this.db
        .prepare(`SELECT * FROM workspace_approvals WHERE id = ?`)
        .bind(approvalId)
        .first();
      approval = res as WorkspaceApprovalItem | null;
    }

    if (!approval) {
      return { success: false, error: `Approval request '${approvalId}' not found.` };
    }

    if (approval.status !== "pending") {
      return { success: false, error: `Approval '${approvalId}' is already ${approval.status}.` };
    }

    let payload: any = {};
    try {
      payload = JSON.parse(approval.payload);
    } catch {
      payload = {};
    }

    let execResult: any = null;
    try {
      if (approval.tool === "write_workspace_file") {
        const res = await fetch(`${this.engineUrl.replace(/\/+$/, "")}/v1/workspace/write`, {
          method: "POST",
          headers: this.getEngineHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            path: payload.path || approval.target,
            content: payload.content || "",
          }),
        });
        execResult = await res.json();
      } else if (approval.tool === "execute_command") {
        const res = await fetch(`${this.engineUrl.replace(/\/+$/, "")}/v1/workspace/execute`, {
          method: "POST",
          headers: this.getEngineHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            command: payload.command || approval.target,
          }),
        });
        execResult = await res.json();
      }
    } catch (e: any) {
      execResult = { success: false, error: e.message || String(e) };
    }

    const finalStatus = execResult?.success ? "executed" : "failed";
    const resultOutput = JSON.stringify(execResult);

    if (this.db) {
      await this.db
        .prepare(
          `UPDATE workspace_approvals
           SET status = ?, resolved_by = ?, resolved_at = CURRENT_TIMESTAMP, result_output = ?
           WHERE id = ?`
        )
        .bind(finalStatus, resolvedBy, resultOutput, approvalId)
        .run();
    }

    await this.logAudit({
      action: "approve",
      target: approval.target,
      status: finalStatus,
      actor: resolvedBy,
      details: `Approved ${approvalId} (${approval.tool}): ${resultOutput}`,
      ipAddress,
    });

    return {
      success: execResult?.success ?? false,
      result: execResult,
      error: execResult?.success ? undefined : execResult?.error,
    };
  }

  /**
   * Reject a pending approval request
   */
  async reject(
    approvalId: string,
    resolvedBy = "admin",
    reason = "",
    ipAddress = ""
  ): Promise<{ success: boolean; error?: string }> {
    if (this.db) {
      const res = await this.db
        .prepare(`SELECT * FROM workspace_approvals WHERE id = ?`)
        .bind(approvalId)
        .first();
      if (!res) {
        return { success: false, error: `Approval request '${approvalId}' not found.` };
      }
      if (res.status !== "pending") {
        return { success: false, error: `Approval '${approvalId}' is already ${res.status}.` };
      }

      await this.db
        .prepare(
          `UPDATE workspace_approvals
           SET status = 'rejected', resolved_by = ?, resolved_at = CURRENT_TIMESTAMP, result_output = ?
           WHERE id = ?`
        )
        .bind(resolvedBy, reason || "Rejected by administrator.", approvalId)
        .run();
    }

    await this.logAudit({
      action: "reject",
      target: approvalId,
      status: "rejected",
      actor: resolvedBy,
      details: reason || "Rejected by administrator.",
      ipAddress,
    });

    return { success: true };
  }

  /**
   * List files within the sandboxed workspace
   */
  async listFiles(
    path = ".",
    actor = "web_admin",
    ipAddress = ""
  ): Promise<{ success: boolean; items?: any[]; count?: number; error?: string }> {
    try {
      const res = await fetch(
        `${this.engineUrl.replace(/\/+$/, "")}/v1/workspace/files?path=${encodeURIComponent(path)}`,
        { headers: this.getEngineHeaders() }
      );
      const data = (await res.json()) as any;

      const isSecViolation = data?.security_violation || res.status === 403;
      await this.logAudit({
        action: "list_files",
        target: path,
        status: isSecViolation ? "blocked_security" : res.ok ? "executed" : "failed",
        actor,
        details: isSecViolation ? data.error : `Count: ${data.count || 0}`,
        ipAddress,
      });

      if (isSecViolation) {
        return { success: false, error: data.error || "Security violation: path traversal blocked." };
      }
      return data;
    } catch (e: any) {
      return { success: false, error: e.message || String(e) };
    }
  }

  /**
   * Read file content within the sandboxed workspace
   */
  async readFile(
    path: string,
    actor = "web_admin",
    ipAddress = ""
  ): Promise<{ success: boolean; content?: string; size_bytes?: number; error?: string }> {
    try {
      const res = await fetch(
        `${this.engineUrl.replace(/\/+$/, "")}/v1/workspace/file?path=${encodeURIComponent(path)}`,
        { headers: this.getEngineHeaders() }
      );
      const data = (await res.json()) as any;

      const isSecViolation = data?.security_violation || res.status === 403;
      await this.logAudit({
        action: "read_file",
        target: path,
        status: isSecViolation ? "blocked_security" : res.ok ? "executed" : "failed",
        actor,
        details: isSecViolation ? data.error : `Read ${data.size_bytes || 0} bytes`,
        ipAddress,
      });

      if (isSecViolation) {
        return { success: false, error: data.error || "Security violation: path traversal blocked." };
      }
      return data;
    } catch (e: any) {
      return { success: false, error: e.message || String(e) };
    }
  }
}
