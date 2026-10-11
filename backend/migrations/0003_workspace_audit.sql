-- 0003_workspace_audit.sql
-- Cloudflare D1 Schema for Phase 6: Workspace Tools, Approval Workflow, and Audit Log

-- 1. Workspace Audit Log Table
CREATE TABLE IF NOT EXISTS workspace_audit_log (
    id TEXT PRIMARY KEY,
    action TEXT NOT NULL,                -- 'list_files', 'read_file', 'write_file', 'execute_command', 'approve', 'reject'
    target TEXT NOT NULL,                -- filepath or command string
    status TEXT NOT NULL,                -- 'pending', 'approved', 'rejected', 'executed', 'failed', 'blocked_security'
    actor TEXT NOT NULL,                 -- 'steve_agent', 'web_admin', 'telegram_admin'
    details TEXT DEFAULT '',             -- execution result, diff patch, or security violation notes
    ip_address TEXT DEFAULT '',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON workspace_audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_action ON workspace_audit_log(action);
CREATE INDEX IF NOT EXISTS idx_audit_status ON workspace_audit_log(status);

-- 2. Workspace Approvals Table (Human-in-the-Loop for Mutating/Shell Operations)
CREATE TABLE IF NOT EXISTS workspace_approvals (
    id TEXT PRIMARY KEY,                 -- 'appr-...'
    tool TEXT NOT NULL,                  -- 'write_workspace_file', 'execute_command'
    target TEXT NOT NULL,                -- target file or command
    payload TEXT NOT NULL,               -- JSON payload: { path, content } or { command }
    status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'approved', 'rejected', 'executed', 'failed'
    requested_by TEXT DEFAULT 'steve_agent',
    resolved_by TEXT,
    result_output TEXT DEFAULT '',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    resolved_at TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_approvals_status ON workspace_approvals(status);
CREATE INDEX IF NOT EXISTS idx_approvals_created ON workspace_approvals(created_at DESC);
