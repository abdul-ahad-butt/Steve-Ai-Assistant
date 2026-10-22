import React from "react";
import { Camera, Eye, Sparkles, X, Scan, AlertCircle } from "lucide-react";

interface VisionFeedProps {
  isActive: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  error: string | null;
  lastSnapshot: string | null;
  onToggleCamera: () => void;
  onCaptureSnapshot: () => void;
  onClearSnapshot: () => void;
}

export const VisionFeed: React.FC<VisionFeedProps> = ({
  isActive,
  videoRef,
  error,
  lastSnapshot,
  onToggleCamera,
  onCaptureSnapshot,
  onClearSnapshot,
}) => {
  return (
    <div className="relative">
      {/* Active Camera Floating HUD Window */}
      {isActive && (
        <div className="glass-panel p-3 rounded-2xl border border-cyan-500/50 shadow-2xl mb-3 animate-fade-in relative overflow-hidden bg-cyber-950/95 max-w-sm sm:max-w-md">
          {/* Top Camera Header */}
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-cyber-border text-xs font-mono">
            <div className="flex items-center space-x-2 text-cyan-400">
              <Eye className="w-3.5 h-3.5 animate-pulse" />
              <span>OPTICAL SENSOR // ACTIVE</span>
            </div>
            <div className="flex items-center space-x-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <button
                type="button"
                onClick={onToggleCamera}
                className="text-slate-400 hover:text-white transition-colors cursor-pointer"
                title="Close Camera"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Video Feed with Cyber HUD Overlay */}
          <div className="relative aspect-video rounded-xl overflow-hidden bg-black border border-cyber-border/80">
            <video
              ref={(el) => {
                if (videoRef && "current" in videoRef) {
                  (videoRef as React.MutableRefObject<HTMLVideoElement | null>).current = el;
                }
                if (el && el.srcObject) {
                  el.play().catch(() => null);
                }
              }}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={(e) => {
                (e.target as HTMLVideoElement).play().catch(() => null);
              }}
              className="w-full h-full object-cover -scale-x-100"
            />

            {/* Target Reticle Overlay */}
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              {/* Corner brackets */}
              <div className="absolute top-2 left-2 w-4 h-4 border-t-2 border-l-2 border-cyan-400" />
              <div className="absolute top-2 right-2 w-4 h-4 border-t-2 border-r-2 border-cyan-400" />
              <div className="absolute bottom-2 left-2 w-4 h-4 border-b-2 border-l-2 border-cyan-400" />
              <div className="absolute bottom-2 right-2 w-4 h-4 border-b-2 border-r-2 border-cyan-400" />

              {/* Scanning Box */}
              <div className="w-28 h-28 border border-dashed border-cyan-400/60 rounded-lg flex items-center justify-center animate-pulse">
                <Scan className="w-6 h-6 text-cyan-400/40" />
              </div>
            </div>

            {/* Live Scanline Effect */}
            <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%)] bg-[length:100%_4px] opacity-40" />
          </div>

          {/* Snapshot Controls */}
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono text-slate-400">
              Orient screen or document
            </span>
            <button
              type="button"
              onClick={onCaptureSnapshot}
              className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-cyber-950 font-medium text-xs font-mono shadow-glow-cyan flex items-center space-x-1.5 transition-all cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Capture & Attach</span>
            </button>
          </div>
        </div>
      )}

      {/* Snapshot Preview Pill */}
      {lastSnapshot && (
        <div className="mb-2 p-2 rounded-xl bg-cyber-900 border border-cyan-500/40 flex items-center justify-between max-w-sm animate-fade-in">
          <div className="flex items-center space-x-2.5 overflow-hidden">
            <img
              src={lastSnapshot}
              alt="Snapshot capture"
              className="w-10 h-10 object-cover rounded-lg border border-cyber-border flex-shrink-0"
            />
            <div className="truncate text-xs font-mono">
              <span className="text-cyan-400 font-semibold flex items-center space-x-1">
                <Sparkles className="w-3 h-3" />
                <span>Vision Snapshot Ready</span>
              </span>
              <span className="text-[11px] text-slate-400">Will be analyzed by Steve</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClearSnapshot}
            className="p-1 rounded-md text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
            title="Remove Attachment"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Error Callout */}
      {error && !isActive && (
        <div className="mb-2 p-2 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-300 text-xs font-mono flex items-center space-x-2 animate-fade-in">
          <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};
