import React, { useEffect, useMemo, useState } from "react";
import {
  Smartphone,
  Download,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Laptop,
  CheckCircle2,
  Copy,
  Check,
  AlertTriangle,
} from "lucide-react";
import { api, type AppReleaseManifest } from "../lib/api";
import { encodeQrMatrix } from "../lib/qr";

interface AppInstallPageProps {
  projectId: string;
}

function detectClientPlatform(): "android" | "ios" | "desktop" {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent || "";
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua)) return "ios";
  return "desktop";
}

function androidApiToVersionName(apiLevel = 36): string {
  if (apiLevel <= 31) return "Android 12";
  if (apiLevel === 32) return "Android 12L";
  if (apiLevel === 33) return "Android 13";
  if (apiLevel === 34) return "Android 14";
  if (apiLevel === 35) return "Android 15";
  return "Android 16";
}

export const QrSvgCode: React.FC<{ value: string; size?: number }> = ({ value, size = 160 }) => {
  const matrix = useMemo(() => encodeQrMatrix(value), [value]);
  const cells = matrix.length;
  const viewSize = cells + 8;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      shapeRendering="crispEdges"
      className="rounded-xl bg-white p-2 shadow-lg"
      role="img"
      aria-label={`QR Code for ${value}`}
    >
      <rect width={viewSize} height={viewSize} fill="#ffffff" />
      {matrix.map((row, rIdx) =>
        row.map((dark, cIdx) =>
          dark ? (
            <rect
              key={`${rIdx}-${cIdx}`}
              x={cIdx + 4}
              y={rIdx + 4}
              width={1}
              height={1}
              fill="#060913"
            />
          ) : null
        )
      )}
    </svg>
  );
};

export const AppInstallPage: React.FC<AppInstallPageProps> = ({ projectId }) => {
  const [manifest, setManifest] = useState<AppReleaseManifest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const clientPlatform = useMemo(() => detectClientPlatform(), []);
  const shareUrl = useMemo(() => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://steve-ai-assistant.pages.dev";
    return `${origin}/install/${encodeURIComponent(projectId)}`;
  }, [projectId]);

  useEffect(() => {
    let cancelled = false;
    api
      .getAppManifest(projectId)
      .then((m) => {
        if (!cancelled) {
          setManifest(m);
          setLoading(false);
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setError(err?.message || "Could not load application release manifest.");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const handleCopy = () => {
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#060913] text-slate-200 flex flex-col items-center justify-center p-6 font-mono text-xs space-y-3">
        <RefreshCw className="w-6 h-6 text-cyan-400 animate-spin" />
        <span>Loading Steve App Release Manifest...</span>
      </div>
    );
  }

  if (error || !manifest) {
    return (
      <div className="min-h-screen bg-[#060913] text-slate-200 flex items-center justify-center p-6">
        <div className="max-w-md w-full p-6 rounded-2xl bg-[#0a1222] border border-rose-500/40 space-y-4 text-center">
          <AlertTriangle className="w-8 h-8 text-rose-400 mx-auto" />
          <h1 className="text-lg font-bold text-white">App Release Not Found</h1>
          <p className="text-xs text-slate-400">{error || "This install link is unavailable or has not been published yet."}</p>
          <a
            href="/"
            className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs"
          >
            Open Steve Workspace
          </a>
        </div>
      </div>
    );
  }

  const standaloneLaunchUrl = manifest.bundleUrl || `/api/apps/${encodeURIComponent(projectId)}/download?format=html`;
  const directDownloadUrl = `${standaloneLaunchUrl}${standaloneLaunchUrl.includes("?") ? "&" : "?"}dl=1`;

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(6,182,212,0.14),_transparent_55%),_#060913] text-slate-100 px-4 py-8 flex items-center justify-center">
      <div className="max-w-2xl w-full rounded-3xl bg-[#0a1120]/95 border border-cyan-500/30 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-6 border-b border-white/10 bg-gradient-to-r from-cyan-950/50 via-[#0b1324] to-emerald-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-400 to-emerald-500 text-slate-950 flex items-center justify-center shadow-glow-cyan shrink-0">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center flex-wrap gap-2">
                <h1 className="text-xl font-black text-white tracking-tight">{manifest.name}</h1>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-mono text-[11px] font-bold">
                  v{manifest.version}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1 font-mono">
                Target: {androidApiToVersionName(manifest.minAndroidApi)} – {androidApiToVersionName(manifest.maxAndroidApi)} (API {manifest.minAndroidApi}–{manifest.maxAndroidApi}) · iOS · Desktop
              </p>
            </div>
          </div>

          <a
            href={`/?project=${encodeURIComponent(projectId)}`}
            className="text-xs font-mono text-cyan-300 hover:text-cyan-200 underline underline-offset-4 shrink-0"
          >
            Open in Studio
          </a>
        </div>

        {/* Body */}
        <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          {/* Left: Download & Device Actions */}
          <div className="md:col-span-2 space-y-4">
            <div className="p-3.5 rounded-2xl bg-black/35 border border-white/10 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-cyan-300 font-bold">
                <span>RELEASE NOTES &amp; OTA CHANGELOG</span>
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  SteveAutoUpdater Active
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{manifest.changelog}</p>
            </div>

            {/* Primary Install Actions */}
            <div className="space-y-2.5">
              {clientPlatform === "android" && manifest.apkUrl?.endsWith(".apk") && (
                <a
                  href={manifest.apkUrl}
                  className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-black text-sm flex items-center justify-center space-x-2 shadow-glow-cyan"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>Download Android APK (v{manifest.version})</span>
                </a>
              )}

              <a
                href={standaloneLaunchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:brightness-110 text-slate-950 font-black text-sm flex items-center justify-center space-x-2 transition-all shadow-glow-cyan"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Launch Self-Updating App Now</span>
              </a>

              <a
                href={directDownloadUrl}
                download
                className="w-full py-2.5 px-4 rounded-2xl bg-[#0f192e] hover:bg-[#14223d] border border-cyan-500/35 text-cyan-200 font-semibold text-xs flex items-center justify-center space-x-2 transition-all"
              >
                <Download className="w-4 h-4" />
                <span>Download Standalone App Package (.html)</span>
              </a>
            </div>

            {/* Platform Guidance */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
              <div className="p-3 rounded-xl bg-black/30 border border-white/10 space-y-1">
                <div className="font-bold text-white flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Android / iPhone</span>
                </div>
                <p className="text-slate-400 leading-relaxed">
                  {clientPlatform === "ios"
                    ? "Tap Launch App in Safari, then tap Share → Add to Home Screen for instant full-screen install."
                    : "Launch app in Chrome and tap Install / Add to Home Screen, or push native APK via USB ADB from Builder."}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-black/30 border border-white/10 space-y-1">
                <div className="font-bold text-white flex items-center gap-1.5">
                  <Laptop className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Automatic OTA Updates</span>
                </div>
                <p className="text-slate-400 leading-relaxed">
                  Every launch automatically checks Steve OTA manifest and updates installed devices when new features ship.
                </p>
              </div>
            </div>

            {/* Copyable Link Bar */}
            <div className="flex items-center gap-2 bg-black/40 border border-white/10 rounded-xl px-3 py-2">
              <span className="flex-1 text-[11px] font-mono text-cyan-300 truncate">{shareUrl}</span>
              <button
                type="button"
                onClick={handleCopy}
                className="px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-500/35 text-cyan-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? "Copied" : "Copy Link"}</span>
              </button>
            </div>
          </div>

          {/* Right: Scannable QR Card */}
          <div className="flex flex-col items-center justify-center p-4 rounded-2xl bg-[#070d1a] border border-white/10 space-y-3 text-center">
            <QrSvgCode value={shareUrl} size={164} />
            <div className="space-y-1">
              <div className="text-xs font-bold text-white inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Scan on Phone</span>
              </div>
              <p className="text-[10px] text-slate-400 font-mono">
                Point Android or iOS camera to open this exact install &amp; OTA page.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
