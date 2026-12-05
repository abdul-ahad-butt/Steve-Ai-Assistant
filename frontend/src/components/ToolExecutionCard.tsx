import React, { useState } from "react";
import {
  Wrench,
  CheckCircle2,
  AlertCircle,
  Clock,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  ExternalLink,
  ShieldAlert,
  ShieldCheck,
  Globe,
  Layers,
  Database,
  Code2,
  Mail,
  Sparkles,
  Monitor,
  Terminal,
  Smartphone,
  Stethoscope,
  Languages,
} from "lucide-react";
import type { ToolExecutionItem } from "../lib/api";

interface ToolExecutionCardProps {
  execution: ToolExecutionItem;
  onOpenAppBuilder?: () => void;
}

export const ToolExecutionCard: React.FC<ToolExecutionCardProps> = ({
  execution,
  onOpenAppBuilder,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const isSuccess = execution.status === "success";
  const tool = execution.tool;

  const handleCopy = () => {
    navigator.clipboard.writeText(JSON.stringify(execution.output, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getToolIcon = () => {
    switch (tool) {
      case "security_audit_code_or_url":
      case "web_recon_and_bug_bounty_audit":
        return <ShieldAlert className="w-4 h-4 text-emerald-400" />;
      case "send_to_app_builder":
        return <Code2 className="w-4 h-4 text-cyan-400" />;
      case "http_api_tester":
        return <Globe className="w-4 h-4 text-sky-400" />;
      case "memory_store_and_recall":
        return <Database className="w-4 h-4 text-purple-400" />;
      case "create_custom_tool":
      case "synthesize_and_run_tool":
        return <Layers className="w-4 h-4 text-amber-400" />;
      case "self_evolve_skill":
      case "learn_and_save_skill":
        return <Sparkles className="w-4 h-4 text-emerald-400" />;
      case "run_terminal_command":
      case "linux_wsl_and_shell_runner":
      case "run_linux_or_shell_tool":
        return <Terminal className="w-4 h-4 text-emerald-400" />;
      case "device_scan_and_inspect":
      case "detect_plugged_devices":
      case "device_install_and_push_app":
      case "deploy_or_install_to_device":
        return <Smartphone className="w-4 h-4 text-cyan-400" />;
      case "software_diagnose_and_repair":
      case "diagnose_and_fix_software":
        return <Stethoscope className="w-4 h-4 text-amber-400" />;
      case "set_conversation_language":
        return <Languages className="w-4 h-4 text-sky-400" />;
      case "gmail_search_emails":
      case "gmail_read_thread":
      case "gmail_create_draft":
      case "gmail_send_email":
      case "gmail_reply_thread":
        return <Mail className="w-4 h-4 text-rose-400" />;
      case "browser_open_and_inspect":
      case "browser_interact_and_run_online_tool":
      case "browser_verify_built_app":
        return <Monitor className="w-4 h-4 text-cyan-400" />;
      default:
        return <Wrench className="w-4 h-4 text-cyan-400" />;
    }
  };

  const getToolLabel = () => {
    switch (tool) {
      case "security_audit_code_or_url":
        return "AppSec & Vulnerability Audit";
      case "web_recon_and_bug_bounty_audit":
        return "Authorized Web Recon & Audit";
      case "send_to_app_builder":
        return "App & Web Builder Bridge";
      case "publish_and_share_app":
        return "Shareable Release & OTA Publisher";
      case "http_api_tester":
        return "Edge HTTP / API Tester";
      case "memory_store_and_recall":
        return "D1 Memory Core";
      case "create_custom_tool":
        return "Custom Tool Scaffolder";
      case "synthesize_and_run_tool":
        return "Synthesize & Execute Tool";
      case "self_evolve_skill":
        return "Self-Evolve Brain Skill";
      case "learn_and_save_skill":
        return "Persist D1 Skill";
      case "run_terminal_command":
        return "Brain 2 Shell Executor";
      case "linux_wsl_and_shell_runner":
      case "run_linux_or_shell_tool":
        return "Linux / WSL & Shell Runner";
      case "device_scan_and_inspect":
      case "detect_plugged_devices":
        return "Plugged Device & Hardware Scan";
      case "device_install_and_push_app":
      case "deploy_or_install_to_device":
        return "Install / Push App to Device";
      case "software_diagnose_and_repair":
      case "diagnose_and_fix_software":
        return "Autonomous Software Doctor";
      case "set_conversation_language":
        return "Multilingual Session Lock";
      case "gmail_search_emails":
        return "Gmail Inbox Search (Account A)";
      case "gmail_read_thread":
        return "Gmail Thread Reader (Account A)";
      case "gmail_create_draft":
        return "Gmail Draft Composer (Account A)";
      case "gmail_send_email":
        return "Gmail Dispatch (Account A)";
      case "gmail_reply_thread":
        return "Gmail Thread Reply (Account A)";
      case "browser_open_and_inspect":
        return "Live Chrome Open & Inspect";
      case "browser_interact_and_run_online_tool":
        return "Live Chrome Interactive Runner";
      case "browser_verify_built_app":
        return "Live Chrome QA Verification";
      default:
        return tool.replace(/_/g, " ").toUpperCase();
    }
  };

  const isBrowserTool = tool.startsWith("browser_");
  const isGmailTool = tool.startsWith("gmail_");
  const isDeviceOrDoctorTool =
    tool.includes("device_") ||
    tool.includes("plugged_devices") ||
    tool.includes("deploy_or_install") ||
    tool.includes("diagnose") ||
    tool.includes("wsl");
  const screenshotB64 = execution.output?.screenshotBase64 || execution.output?.screenshot;
  const consoleErrCount = Array.isArray(execution.output?.consoleErrors)
    ? execution.output.consoleErrors.length
    : 0;

  return (
    <div className="my-2.5 rounded-xl border border-white/10 bg-[#060a14]/90 overflow-hidden shadow-lg transition-all text-xs font-mono">
      {/* Header Bar */}
      <div
        onClick={() => setExpanded(!expanded)}
        className="flex items-center justify-between p-2.5 sm:p-3 bg-[#0a1020]/90 hover:bg-[#0e162c] cursor-pointer border-b border-white/5 transition-colors"
      >
        <div className="flex items-center space-x-2.5 min-w-0">
          <div className="p-1.5 rounded-lg bg-cyber-900/80 border border-white/10 shrink-0">
            {getToolIcon()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center space-x-2">
              <span className="font-bold text-slate-200 truncate">{getToolLabel()}</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-white/5 text-slate-400 border border-white/5 hidden sm:inline">
                {execution.tool}
              </span>
            </div>
            {execution.brainUsed && (
              <span className="text-[10px] text-cyan-400/80 block truncate">
                Executed via {execution.brainUsed}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center space-x-2 shrink-0">
          <div
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center space-x-1 border ${
              isSuccess
                ? "bg-emerald-950/80 text-emerald-400 border-emerald-500/40"
                : "bg-rose-950/80 text-rose-400 border-rose-500/40"
            }`}
          >
            {isSuccess ? (
              <CheckCircle2 className="w-3 h-3" />
            ) : (
              <AlertCircle className="w-3 h-3" />
            )}
            <span>{isSuccess ? "Success" : "Failed"}</span>
          </div>

          <div className="text-[10px] text-slate-500 hidden sm:flex items-center space-x-0.5">
            <Clock className="w-2.5 h-2.5" />
            <span>{execution.latencyMs}ms</span>
          </div>

          <button
            type="button"
            className="p-1 text-slate-400 hover:text-white"
            aria-label={expanded ? "Collapse" : "Expand"}
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Summary Line */}
      <div className="px-3 py-2 text-slate-300 font-sans text-xs bg-[#070d1a] flex items-center justify-between gap-2 border-b border-white/5">
        <span className="truncate mr-2">{execution.formattedSummary}</span>
        <div className="flex items-center space-x-1.5 shrink-0">
          {isBrowserTool && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (execution.output) {
                  window.dispatchEvent(new CustomEvent("steve:browser-updated", { detail: execution.output }));
                }
                window.dispatchEvent(new CustomEvent("steve:open-browser-drawer"));
              }}
              className="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 font-bold font-mono text-[11px] flex items-center space-x-1 hover:bg-cyan-500/25 cursor-pointer"
            >
              <Monitor className="w-3 h-3" />
              <span>Open Live Browser</span>
            </button>
          )}
          {tool === "send_to_app_builder" && onOpenAppBuilder && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenAppBuilder();
              }}
              className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-bold font-mono text-[11px] flex items-center space-x-1 hover:brightness-110 cursor-pointer shrink-0 shadow-glow-cyan"
            >
              <span>Open in Builder</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          )}
          {tool === "publish_and_share_app" && execution.output?.installUrl && (
            <a
              href={String(execution.output.installUrl)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-bold font-mono text-[11px] flex items-center space-x-1 hover:brightness-110 shrink-0 shadow-glow-cyan"
            >
              <span>Open Install Link</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>

      {/* Inline Chrome Screenshot Strip */}
      {isBrowserTool && (screenshotB64 || consoleErrCount > 0) && (
        <div className="px-3 py-2 bg-[#060b16] border-b border-white/5 flex flex-wrap items-center justify-between gap-2">
          {screenshotB64 && (
            <button
              type="button"
              onClick={() => {
                window.dispatchEvent(new CustomEvent("steve:browser-updated", { detail: execution.output }));
                window.dispatchEvent(new CustomEvent("steve:open-browser-drawer"));
              }}
              className="flex items-center space-x-2 text-left group cursor-pointer"
            >
              <img
                src={
                  String(screenshotB64).startsWith("data:")
                    ? String(screenshotB64)
                    : `data:image/jpeg;base64,${screenshotB64}`
                }
                alt={execution.output?.title || "Live Chrome Snapshot"}
                className="w-24 h-14 object-cover rounded border border-cyan-500/40 group-hover:border-cyan-300 transition-colors"
              />
              <div className="min-w-0 max-w-xs">
                <div className="text-[11px] text-cyan-300 font-semibold truncate">
                  {execution.output?.title || "Browser Snapshot"}
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  {execution.output?.url || ""}
                </div>
              </div>
            </button>
          )}
          <div className="flex items-center space-x-1.5 text-[10px]">
            <span
              className={`px-2 py-0.5 rounded-full border ${
                consoleErrCount > 0
                  ? "bg-rose-950/70 border-rose-500/40 text-rose-300"
                  : "bg-emerald-950/70 border-emerald-500/40 text-emerald-300"
              }`}
            >
              {consoleErrCount} console errors
            </span>
          </div>
        </div>
      )}

      {/* Inline Gmail Snippets Strip */}
      {isGmailTool && execution.output && (
        <div className="px-3 py-2 bg-[#060b16] border-b border-white/5 space-y-1.5">
          {execution.output.needsConfirmation ? (
            <div className="p-2 rounded bg-amber-950/50 border border-amber-500/40 text-amber-200 text-[11px]">
              Confirmation required before sending email via Gmail Account A.
            </div>
          ) : execution.output.draftId || execution.output.id ? (
            <div className="flex items-center justify-between text-[11px] text-emerald-300">
              <span>
                {tool === "gmail_create_draft" ? "Draft saved" : "Email dispatched"} via{" "}
                <strong>{execution.output.accountEmail || "gmail_primary"}</strong>
              </span>
              <span className="text-[10px] text-slate-400">
                ID: {execution.output.draftId || execution.output.id}
              </span>
            </div>
          ) : null}
          {Array.isArray(execution.output.messages) && execution.output.messages.length > 0 && (
            <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
              {execution.output.messages.slice(0, 4).map((m: any, i: number) => (
                <div key={m.id || i} className="p-1.5 rounded bg-[#0a1224] border border-white/10 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-200 truncate">{m.subject || "(No Subject)"}</span>
                    <span className="text-[9px] text-slate-400 shrink-0">{m.date || ""}</span>
                  </div>
                  <div className="text-[10px] text-rose-300/90 truncate">{m.from || ""}</div>
                  {m.snippet && <p className="text-[10px] text-slate-400 line-clamp-1">{m.snippet}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Inline Device / Software Doctor / WSL Strip */}
      {isDeviceOrDoctorTool && execution.output && (
        <div className="px-3 py-2 bg-[#060b16] border-b border-white/5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            {Array.isArray(execution.output.androidDevices) && (
              <span className="px-2 py-0.5 rounded-full bg-cyan-950/70 border border-cyan-500/35 text-cyan-300">
                Android ADB: {execution.output.androidDevices.length}
              </span>
            )}
            {Array.isArray(execution.output.usbDrives) && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/35 text-emerald-300">
                USB: {execution.output.usbDrives.length}
              </span>
            )}
            {Array.isArray(execution.output.wslDistros) && (
              <span className="px-2 py-0.5 rounded-full bg-purple-950/70 border border-purple-500/35 text-purple-300">
                WSL: {execution.output.wslDistros.length}
              </span>
            )}
            {Array.isArray(execution.output.findings) && (
              <span className="px-2 py-0.5 rounded-full bg-amber-950/70 border border-amber-500/35 text-amber-300">
                Findings: {execution.output.findings.length} · Actions:{" "}
                {Array.isArray(execution.output.actionsTaken) ? execution.output.actionsTaken.length : 0}
              </span>
            )}
            {execution.output.remotePath && (
              <span className="px-2 py-0.5 rounded bg-white/5 text-slate-300 truncate max-w-[220px]">
                {execution.output.remotePath}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              window.dispatchEvent(new CustomEvent("steve:open-devices-drawer"));
            }}
            className="px-2 py-0.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 text-[10px] font-semibold cursor-pointer"
          >
            Open Devices Hub
          </button>
        </div>
      )}

      {/* Expanded Details Body */}
      {expanded && (
        <div className="p-3 bg-[#050811] space-y-2.5 animate-fade-in text-[11px]">
          {/* Arguments */}
          <div>
            <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider block mb-1">
              Input Parameters:
            </span>
            <pre className="p-2 rounded-lg bg-[#0a0f1d] border border-white/5 text-slate-300 overflow-x-auto max-h-32">
              {JSON.stringify(execution.args, null, 2)}
            </pre>
          </div>

          {/* Special Visual Render for Security Audit */}
          {tool === "security_audit_code_or_url" && execution.output && (
            <div className="space-y-2">
              {execution.output.overallScore !== undefined && (
                <div className="flex items-center justify-between p-2 rounded-lg bg-[#0e172a] border border-white/10">
                  <div className="flex items-center space-x-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span className="font-bold text-slate-200">
                      Overall Security Score: {execution.output.overallScore}/100 (Grade {execution.output.grade})
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {execution.output.findings?.length || 0} findings evaluated
                  </span>
                </div>
              )}

              {Array.isArray(execution.output.findings) && execution.output.findings.length > 0 && (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {execution.output.findings.slice(0, 5).map((f: any, idx: number) => (
                    <div
                      key={idx}
                      className="p-2 rounded bg-[#0a1020] border border-white/5 space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-200">{f.check}</span>
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.2 rounded uppercase ${
                            f.severity === "Critical"
                              ? "bg-rose-950 text-rose-400 border border-rose-500/50"
                              : f.severity === "High"
                              ? "bg-orange-950 text-orange-400 border border-orange-500/50"
                              : "bg-cyan-950 text-cyan-400 border border-cyan-500/50"
                          }`}
                        >
                          {f.severity}
                        </span>
                      </div>
                      <p className="text-slate-400 text-[10px]">{f.remediation}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Raw Output Block */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">
                Full Response Payload:
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center space-x-1 text-[10px] text-cyan-400 hover:text-cyan-300 cursor-pointer"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? "Copied" : "Copy Output"}</span>
              </button>
            </div>
            <pre className="p-2.5 rounded-lg bg-[#080d1a] border border-white/10 text-slate-300 overflow-x-auto max-h-48">
              {JSON.stringify(execution.output, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
