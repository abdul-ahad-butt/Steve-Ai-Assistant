import { useState, useEffect } from "react";
import {
  Send,
  Link,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  ExternalLink,
  Key,
  Users,
  CheckCircle,
  Info,
} from "lucide-react";
import { api } from "../lib/api";
import type { TelegramStatusResponse } from "../lib/api";

export const TelegramSettings: React.FC = () => {
  const [botToken, setBotToken] = useState("");
  const [webhookUrl, setWebhookUrl] = useState(() => {
    if (typeof window !== "undefined") {
      return `${window.location.origin}/api/telegram/webhook`;
    }
    return "https://steve-edge-backend.workers.dev/api/telegram/webhook";
  });
  const [secretToken, setSecretToken] = useState("steve_webhook_guard_token_2026");
  const [allowedChatIds, setAllowedChatIds] = useState("");

  const [loading, setLoading] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusData, setStatusData] = useState<TelegramStatusResponse | null>(null);
  const [message, setMessage] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  // Load status
  const fetchStatus = async (tokenToUse?: string) => {
    setStatusLoading(true);
    try {
      const data = await api.getTelegramStatus(tokenToUse || botToken);
      setStatusData(data);
      if (data.allowedChatIds) {
        setAllowedChatIds(data.allowedChatIds);
      }
    } catch (err: unknown) {
      console.warn("Could not fetch webhook status:", err);
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    api
      .getTelegramStatus()
      .then((data) => {
        if (!active) return;
        setStatusData(data);
        if (data.allowedChatIds) {
          setAllowedChatIds(data.allowedChatIds);
        }
      })
      .catch((err: unknown) => {
        console.warn("Could not fetch webhook status:", err);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSetupWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);

    if (!botToken.trim()) {
      setMessage({ type: "error", text: "Please enter your Telegram Bot Token from @BotFather." });
      return;
    }
    if (!webhookUrl.trim()) {
      setMessage({ type: "error", text: "Please provide a valid Webhook URL." });
      return;
    }

    setLoading(true);
    try {
      const res = await api.setupTelegram(webhookUrl.trim(), botToken.trim(), secretToken.trim());
      setMessage({
        type: "success",
        text: `Webhook successfully linked to Telegram! ${JSON.stringify(res.result)}`,
      });
      await fetchStatus(botToken.trim());
    } catch (err: unknown) {
      const errText = err instanceof Error ? err.message : "Failed to link webhook.";
      setMessage({ type: "error", text: errText });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 sm:p-8 max-w-5xl mx-auto space-y-6 animate-fade-in text-slate-200">
      {/* Top Banner */}
      <div className="glass-panel rounded-2xl p-6 sm:p-8 border border-cyber-border shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-80 h-80 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start space-x-4">
            <div className="w-12 h-12 rounded-2xl bg-cyan-950/80 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shadow-glow-cyan flex-shrink-0">
              <Send className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-white flex items-center space-x-2">
                <span>Telegram Bot Integration</span>
                <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-cyan-950 border border-cyan-500/30 text-cyan-300 font-normal">
                  Edge Webhook
                </span>
              </h1>
              <p className="text-sm text-slate-400 mt-1 max-w-2xl">
                Bind Steve directly to your private Telegram Bot. Forward prompts to your active Dual-Brain architecture (Mythos + Qwen2.5-Coder-7B) and enforce strict Chat ID access control at the Cloudflare edge.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => fetchStatus()}
            disabled={statusLoading}
            className="self-start sm:self-center px-3.5 py-2 rounded-xl bg-cyber-900 border border-cyber-border text-xs font-mono text-slate-300 hover:text-cyan-300 transition-colors flex items-center space-x-2 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${statusLoading ? "animate-spin text-cyan-400" : ""}`} />
            <span>Refresh Telemetry</span>
          </button>
        </div>
      </div>

      {/* Notification Banner */}
      {message && (
        <div
          className={`p-4 rounded-xl border flex items-start space-x-3 text-sm animate-fade-in ${
            message.type === "success"
              ? "bg-emerald-950/50 border-emerald-500/50 text-emerald-300"
              : message.type === "error"
              ? "bg-rose-950/50 border-rose-500/50 text-rose-300"
              : "bg-cyan-950/50 border-cyan-500/50 text-cyan-300"
          }`}
        >
          {message.type === "success" ? (
            <CheckCircle className="w-5 h-5 flex-shrink-0 text-emerald-400 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 flex-shrink-0 text-rose-400 mt-0.5" />
          )}
          <div className="flex-1">
            <p className="font-medium font-mono text-xs">
              {message.type === "success" ? "STATUS CONFIRMED" : "ALERT NOTICE"}
            </p>
            <p className="text-xs mt-0.5 break-all">{message.text}</p>
          </div>
        </div>
      )}

      {/* Main Grid: Form & Diagnostics */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Setup Form */}
        <div className="lg:col-span-2 glass-panel rounded-2xl p-6 border border-cyber-border space-y-5">
          <div className="flex items-center space-x-2 pb-3 border-b border-cyber-border/80">
            <Key className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200 font-mono">
              Webhook Provisioning Form
            </h2>
          </div>

          <form onSubmit={handleSetupWebhook} className="space-y-4">
            {/* Bot Father Token */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-mono text-slate-300 uppercase tracking-wider flex items-center space-x-1.5">
                  <span>BotFather API Token</span>
                  <span className="text-rose-400">*</span>
                </label>
                <a
                  href="https://t.me/BotFather"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-cyan-400 hover:underline flex items-center space-x-1"
                >
                  <span>Open @BotFather</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <input
                type="password"
                value={botToken}
                onChange={(e) => setBotToken(e.target.value)}
                placeholder="e.g. 7123456789:AAHq_mY7exampleToken123"
                className="glass-input w-full p-2.5 rounded-xl text-sm font-mono text-white placeholder-slate-600"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Issued by @BotFather when you execute <code>/newbot</code>.
              </p>
            </div>

            {/* Webhook Destination URL */}
            <div>
              <label className="block text-xs font-mono text-slate-300 uppercase tracking-wider mb-1.5">
                Cloudflare Worker Webhook URL
              </label>
              <input
                type="text"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://your-worker.workers.dev/api/telegram/webhook"
                className="glass-input w-full p-2.5 rounded-xl text-sm font-mono text-white placeholder-slate-600"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Public URL of this Cloudflare Worker endpoint where Telegram delivers update payloads.
              </p>
            </div>

            {/* Secret Token Header */}
            <div>
              <label className="text-xs font-mono text-slate-300 uppercase tracking-wider mb-1.5 flex items-center space-x-1.5">
                <span>Webhook Guard Secret Token</span>
                <span className="text-[10px] text-emerald-400 font-mono">(Security Header)</span>
              </label>
              <input
                type="text"
                value={secretToken}
                onChange={(e) => setSecretToken(e.target.value)}
                className="glass-input w-full p-2.5 rounded-xl text-sm font-mono text-white placeholder-slate-600"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Sent in <code>X-Telegram-Bot-Api-Secret-Token</code> to authenticate legitimate Telegram servers.
              </p>
            </div>

            {/* Action Buttons */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl text-sm font-medium text-cyber-950 bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 transition-all shadow-glow-cyan flex items-center justify-center space-x-2 disabled:opacity-50 cursor-pointer"
              >
                {loading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-cyber-950 border-t-transparent rounded-full animate-spin" />
                    <span>Communicating with Telegram Bot API...</span>
                  </>
                ) : (
                  <>
                    <Link className="w-4 h-4" />
                    <span>Test & Link Bot Webhook</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Access Control & Live Diagnostics Column */}
        <div className="space-y-6">
          {/* Access Control Card */}
          <div className="glass-panel rounded-2xl p-6 border border-cyber-border space-y-4">
            <div className="flex items-center space-x-2 pb-2 border-b border-cyber-border/80">
              <Users className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200 font-mono">
                Chat Access Control
              </h2>
            </div>

            <div>
              <label className="block text-xs font-mono text-slate-300 uppercase tracking-wider mb-1.5">
                Authorized Telegram Chat IDs
              </label>
              <input
                type="text"
                value={allowedChatIds}
                onChange={(e) => setAllowedChatIds(e.target.value)}
                placeholder="e.g. 123456789, 987654321"
                className="glass-input w-full p-2.5 rounded-xl text-sm font-mono text-white placeholder-slate-600"
              />
              <p className="text-[11px] text-slate-500 mt-1.5">
                Comma-separated numeric Chat IDs. Update in <code>.dev.vars</code> or via Worker secret <code>wrangler secret put TELEGRAM_ALLOWED_CHAT_IDS</code>.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-cyber-900 border border-cyber-border text-xs space-y-2">
              <div className="flex items-center space-x-1.5 text-cyan-300 font-medium">
                <Info className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0" />
                <span>How to find your Chat ID:</span>
              </div>
              <ol className="list-decimal list-inside text-slate-400 space-y-1 text-[11px]">
                <li>Message <code className="text-slate-300">@userinfobot</code> on Telegram.</li>
                <li>Or send any message to your bot and inspect the webhook payload.</li>
              </ol>
            </div>
          </div>

          {/* Webhook Status Diagnostic Card */}
          <div className="glass-panel rounded-2xl p-6 border border-cyber-border space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-cyber-border/80">
              <div className="flex items-center space-x-2">
                <ShieldCheck className="w-4 h-4 text-cyan-400" />
                <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200 font-mono">
                  Live Telegram State
                </h2>
              </div>
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  statusData?.webhookInfo?.ok
                    ? "bg-emerald-400 shadow-glow-emerald"
                    : "bg-amber-400"
                }`}
              />
            </div>

            {statusData?.webhookInfo?.result ? (
              <div className="space-y-2.5 text-xs font-mono">
                <div>
                  <span className="text-slate-500 block">Registered Webhook URL:</span>
                  <span className="text-cyan-300 break-all select-all">
                    {statusData.webhookInfo.result.url || "None (Polling Mode)"}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-t border-cyber-border/60">
                  <span className="text-slate-400">Pending Updates:</span>
                  <span className="text-emerald-400">
                    {statusData.webhookInfo.result.pending_update_count}
                  </span>
                </div>
                {statusData.webhookInfo.result.last_error_message && (
                  <div className="p-2 rounded bg-rose-950/60 border border-rose-500/40 text-rose-300 text-[11px]">
                    <span className="font-bold">Last Error: </span>
                    {statusData.webhookInfo.result.last_error_message}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-xs text-slate-500 font-mono text-center py-3">
                {statusData?.message || "Enter bot token above to query live Telegram status."}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
