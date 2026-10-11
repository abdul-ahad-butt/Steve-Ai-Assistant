/**
 * Self-Improvement Subsystem (Lessons & System Prompt Versioning)
 * Steve improves safely through audited lessons, research study, and reviewed prompt versions.
 * No self-modification of underlying engine code or weights.
 */

export interface LessonItem {
  id: string;
  task_query: string;
  what_worked: string;
  what_failed: string;
  what_to_do_differently: string;
  created_at: string;
}

export interface PromptVersionItem {
  id: string;
  version: string;
  prompt_text: string;
  diff_patch: string;
  reason: string;
  status: "proposed" | "active" | "rolled_back" | "archived";
  eval_score_before: number;
  eval_score_after: number;
  created_at: string;
  approved_at?: string | null;
}

/**
 * Lightweight unified diff generator between two strings
 */
export function generateUnifiedDiff(oldStr: string, newStr: string): string {
  const oldLines = oldStr.split("\n");
  const newLines = newStr.split("\n");
  const diffLines: string[] = ["--- Active System Directive", "+++ Proposed System Directive"];

  let i = 0;
  let j = 0;
  while (i < oldLines.length || j < newLines.length) {
    if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
      diffLines.push(`  ${oldLines[i]}`);
      i++;
      j++;
    } else {
      if (i < oldLines.length && (j >= newLines.length || !newLines.includes(oldLines[i]))) {
        diffLines.push(`- ${oldLines[i]}`);
        i++;
      }
      if (j < newLines.length && (i >= oldLines.length || !oldLines.includes(newLines[j]))) {
        diffLines.push(`+ ${newLines[j]}`);
        j++;
      }
    }
  }

  return diffLines.join("\n");
}

export class SelfImprovementService {
  constructor(private db: any) {}

  // -----------------------------------------------------------------
  // 1. Lessons
  // -----------------------------------------------------------------
  async logLesson(data: {
    taskQuery: string;
    whatWorked: string;
    whatFailed?: string;
    whatToDoDifferently?: string;
  }): Promise<LessonItem> {
    const id = `lsn-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();

    if (this.db) {
      await this.db
        .prepare(
          "INSERT INTO lessons (id, task_query, what_worked, what_failed, what_to_do_differently, created_at) VALUES (?, ?, ?, ?, ?, ?)"
        )
        .bind(
          id,
          data.taskQuery.trim(),
          data.whatWorked.trim(),
          data.whatFailed?.trim() || "",
          data.whatToDoDifferently?.trim() || "",
          now
        )
        .run();
    }

    return {
      id,
      task_query: data.taskQuery,
      what_worked: data.whatWorked,
      what_failed: data.whatFailed || "",
      what_to_do_differently: data.whatToDoDifferently || "",
      created_at: now,
    };
  }

  async listLessons(limit = 50): Promise<LessonItem[]> {
    if (!this.db) return [];
    const res = await this.db.prepare("SELECT * FROM lessons ORDER BY created_at DESC LIMIT ?").bind(limit).all();
    return (res.results || []) as LessonItem[];
  }

  // -----------------------------------------------------------------
  // 2. Prompt Versions
  // -----------------------------------------------------------------
  async listPromptVersions(): Promise<PromptVersionItem[]> {
    if (!this.db) return [];
    const res = await this.db.prepare("SELECT * FROM prompt_versions ORDER BY created_at DESC").all();
    return (res.results || []) as PromptVersionItem[];
  }

  async getActivePrompt(): Promise<PromptVersionItem | null> {
    if (!this.db) return null;
    const res = await this.db
      .prepare("SELECT * FROM prompt_versions WHERE status = 'active' ORDER BY created_at DESC LIMIT 1")
      .first();
    return (res as PromptVersionItem) || null;
  }

  async proposePrompt(data: {
    promptText: string;
    reason: string;
    evalScoreBefore?: number;
    evalScoreAfter?: number;
  }): Promise<PromptVersionItem> {
    if (!data.promptText.trim()) throw new Error("Prompt text cannot be empty.");
    if (!data.reason.trim()) throw new Error("A reason must be provided for proposed prompt changes.");

    const active = await this.getActivePrompt();
    const activeText = active ? active.prompt_text : "";
    const diffPatch = generateUnifiedDiff(activeText, data.promptText.trim());

    // Compute next version string
    const existing = await this.listPromptVersions();
    const nextVer = `v1.${existing.length}.0`;
    const id = `pv-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();

    const scoreBefore = data.evalScoreBefore ?? (active ? active.eval_score_after : 4.5);
    const scoreAfter = data.evalScoreAfter ?? scoreBefore;

    if (this.db) {
      await this.db
        .prepare(
          "INSERT INTO prompt_versions (id, version, prompt_text, diff_patch, reason, status, eval_score_before, eval_score_after, created_at) VALUES (?, ?, ?, ?, ?, 'proposed', ?, ?, ?)"
        )
        .bind(id, nextVer, data.promptText.trim(), diffPatch, data.reason.trim(), scoreBefore, scoreAfter, now)
        .run();
    }

    return {
      id,
      version: nextVer,
      prompt_text: data.promptText.trim(),
      diff_patch: diffPatch,
      reason: data.reason.trim(),
      status: "proposed",
      eval_score_before: scoreBefore,
      eval_score_after: scoreAfter,
      created_at: now,
    };
  }

  async approvePrompt(id: string): Promise<PromptVersionItem> {
    if (!this.db) throw new Error("D1 database binding missing.");

    const target = await this.db.prepare("SELECT * FROM prompt_versions WHERE id = ?").bind(id).first();
    if (!target) throw new Error(`Prompt version '${id}' not found.`);

    if (target.status === "active") return target as PromptVersionItem;

    // Rule: proposed prompt change must not lower the eval average
    if (target.eval_score_after < target.eval_score_before) {
      throw new Error(
        `Cannot approve prompt version: Eval score dropped from ${target.eval_score_before.toFixed(2)} to ${target.eval_score_after.toFixed(2)}. Prompt regression prohibited.`
      );
    }

    const now = new Date().toISOString();

    // Archive currently active versions
    await this.db.prepare("UPDATE prompt_versions SET status = 'archived' WHERE status = 'active'").run();

    // Activate target
    await this.db
      .prepare("UPDATE prompt_versions SET status = 'active', approved_at = ? WHERE id = ?")
      .bind(now, id)
      .run();

    return { ...(target as PromptVersionItem), status: "active", approved_at: now };
  }

  async rollbackPrompt(targetId?: string): Promise<PromptVersionItem> {
    if (!this.db) throw new Error("D1 database binding missing.");

    // Find the latest archived version or target version to restore
    let restoreTarget: any = null;
    if (targetId) {
      restoreTarget = await this.db.prepare("SELECT * FROM prompt_versions WHERE id = ?").bind(targetId).first();
    } else {
      restoreTarget = await this.db
        .prepare("SELECT * FROM prompt_versions WHERE status IN ('archived', 'proposed') ORDER BY created_at DESC LIMIT 1")
        .first();
    }

    if (!restoreTarget) throw new Error("No previous prompt version available for rollback.");

    // Mark current active as rolled_back
    await this.db.prepare("UPDATE prompt_versions SET status = 'rolled_back' WHERE status = 'active'").run();

    // Re-activate selected version
    const now = new Date().toISOString();
    await this.db
      .prepare("UPDATE prompt_versions SET status = 'active', approved_at = ? WHERE id = ?")
      .bind(now, restoreTarget.id)
      .run();

    return { ...(restoreTarget as PromptVersionItem), status: "active", approved_at: now };
  }
}
