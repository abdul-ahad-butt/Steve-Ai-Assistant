import React, { useState } from "react";
import {
  Terminal,
  Play,
  Loader2,
  Clock,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { api, type TerminalExecResponse } from "../lib/api";

interface TerminalDrawerProps {
  projectName?: string;
  isOpen?: boolean;
  onClose?: () => void;
}

export const TerminalDrawer: React.FC<TerminalDrawerProps> = ({
  projectName = "workspace",
}) => {
  const [command, setCommand] = useState("npm run build");
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState<TerminalExecResponse | null>(null);
  const [expanded, setExpanded] = useState(true);

  const QUICK_COMMANDS = [
    "npm run build",
    "npx wrangler pages deploy dist",
    "git status",
    "python --version",
    "npx wrangler whoami",
  ];

  const handleExecute = async (cmdToRun?: string) => {
    const cmd = (cmdToRun || command).trim();
    if (!cmd) return;
    setRunning(true);
    setOutput(null);
    try {
      const res = await api.executeTerminalCommand(cmd, projectName, true);
      setOutput(res);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setOutput({
        success: false,
        exit_code: 1,
        stderr: `Failed to execute: ${msg}`,
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="glass-panel rounded-2xl border border-[#1e2e4a] bg-[#070b16] p-4 shadow-lg overflow-hidden my-3">
      {/* Header */}
      <div
        className="flex items-center justify-between cursor-pointer"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center space-x-2.5">
          <div className="p-1.5 rounded-lg bg-emerald-950/80 border border-emerald-500/40 text-emerald-300">
            <Terminal className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-white font-mono flex items-center space-x-2">
              <span>PowerShell & Tool Runner</span>
              <span className="text-[10px] font-sans px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/30 text-emerald-300">
                Brain 2 Local Core
              </span>
            </h4>
            <p className="text-[11px] text-slate-400 font-sans">
              Execute live deployment, build, and audit commands with real-time stdout.
            </p>
          </div>
        </div>
        <button type="button" className="text-slate-400 p-1">
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {expanded && (
        <div className="mt-3.5 pt-3 border-t border-[#142036] space-y-3">
          {/* Quick Command Chips */}
          <div className="flex flex-wrap gap-1.5">
            {QUICK_COMMANDS.map((qCmd, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setCommand(qCmd);
                  handleExecute(qCmd);
                }}
                disabled={running}
                className="text-[10px] font-mono px-2 py-0.5 rounded-lg bg-[#0c1527] hover:bg-[#142340] border border-[#1f3354] text-slate-300 hover:text-emerald-300 transition-colors cursor-pointer disabled:opacity-50"
              >
                {qCmd}
              </button>
            ))}
          </div>

          {/* Command Bar */}
          <div className="flex items-center space-x-2">
            <div className="flex-1 flex items-center bg-[#040710] border border-[#1b2b46] focus-within:border-emerald-500/70 rounded-xl px-3 py-2">
              <span className="text-emerald-400 text-xs font-mono mr-2 select-none">$</span>
              <input
                type="text"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleExecute()}
                placeholder="Enter PowerShell command..."
                className="w-full bg-transparent text-xs text-emerald-200 placeholder-slate-600 outline-none font-mono"
              />
            </div>
            <button
              type="button"
              onClick={() => handleExecute()}
              disabled={running || !command.trim()}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:brightness-110 text-white font-bold text-xs font-mono flex items-center space-x-1.5 transition-all shadow-glow-sm cursor-pointer disabled:opacity-50 shrink-0"
            >
              {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              <span>{running ? "Running..." : "Run"}</span>
            </button>
          </div>

          {/* Terminal Output */}
          {output && (
            <div className="rounded-xl bg-[#03060f] border border-[#182740] overflow-hidden text-[11px] font-mono">
              <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#142238] bg-[#070e1c] text-slate-400">
                <span className="flex items-center space-x-1.5">
                  <span className={`w-2 h-2 rounded-full ${output.success ? "bg-emerald-400" : "bg-rose-500"}`} />
                  <span>Exit: {output.exit_code ?? 0}</span>
                </span>
                {output.duration_ms !== undefined && (
                  <span className="flex items-center space-x-1 text-slate-500">
                    <Clock className="w-3 h-3" />
                    <span>{output.duration_ms}ms</span>
                  </span>
                )}
              </div>

              <div className="p-3 max-h-56 overflow-y-auto space-y-1.5">
                {output.stdout && (
                  <pre className="text-slate-200 whitespace-pre-wrap leading-relaxed">{output.stdout}</pre>
                )}
                {output.stderr && (
                  <pre className="text-rose-400 whitespace-pre-wrap leading-relaxed">{output.stderr}</pre>
                )}
                {!output.stdout && !output.stderr && (
                  <span className="text-slate-500">(No output returned)</span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
