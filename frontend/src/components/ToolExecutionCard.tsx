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
        return <ShieldAlert className="w-4 h-4 text-emerald-400" />;
      case "send_to_app_builder":
        return <Code2 className="w-4 h-4 text-cyan-400" />;
      case "http_api_tester":
        return <Globe className="w-4 h-4 text-sky-400" />;
      case "memory_store_and_recall":
        return <Database className="w-4 h-4 text-purple-400" />;
      case "create_custom_tool":
        return <Layers className="w-4 h-4 text-amber-400" />;
      default:
        return <Wrench className="w-4 h-4 text-cyan-400" />;
    }
  };

  const getToolLabel = () => {
    switch (tool) {
      case "security_audit_code_or_url":
        return "AppSec & Vulnerability Audit";
      case "send_to_app_builder":
        return "App & Web Builder Bridge";
      case "http_api_tester":
        return "Edge HTTP / API Tester";
      case "memory_store_and_recall":
        return "D1 Memory Core";
      case "create_custom_tool":
        return "Custom Tool Scaffolder";
      default:
        return tool.replace(/_/g, " ").toUpperCase();
    }
  };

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
      <div className="px-3 py-2 text-slate-300 font-sans text-xs bg-[#070d1a] flex items-center justify-between border-b border-white/5">
        <span className="truncate mr-2">{execution.formattedSummary}</span>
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
      </div>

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
