import React, { useCallback, useEffect, useState } from "react";
import {
  X,
  RefreshCw,
  Smartphone,
  HardDrive,
  Terminal,
  Stethoscope,
  Cpu,
  DownloadCloud,
  CheckCircle2,
  AlertTriangle,
  Play,
  Loader2,
  FolderCode,
} from "lucide-react";
import {
  api,
  type DeviceInstallResponse,
  type DeviceScanResponse,
  type SoftwareDiagnoseResponse,
  type WslExecResponse,
} from "../lib/api";

interface DevicesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeProjectId?: string;
  activeProjectName?: string;
}

export const DevicesDrawer: React.FC<DevicesDrawerProps> = ({
  isOpen,
  onClose,
  activeProjectId,
  activeProjectName,
}) => {
  const [scanData, setScanData] = useState<DeviceScanResponse | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  // Install / Push state
  const [installTarget, setInstallTarget] = useState<"android" | "usb" | "laptop">("android");
  const [selectedSerial, setSelectedSerial] = useState("");
  const [selectedDrive, setSelectedDrive] = useState("");
  const [isInstalling, setIsInstalling] = useState(false);
  const [installResult, setInstallResult] = useState<DeviceInstallResponse | null>(null);

  // Software Doctor state
  const [issueText, setIssueText] = useState("");
  const [diagScope, setDiagScope] = useState<"laptop" | "android" | "project">("laptop");
  const [autoFix, setAutoFix] = useState(true);
  const [isDiagnosing, setIsDiagnosing] = useState(false);
  const [diagResult, setDiagResult] = useState<SoftwareDiagnoseResponse | null>(null);

  // WSL / Linux Runner state
  const [wslCommand, setWslCommand] = useState("uname -a && python3 --version");
  const [wslDistro, setWslDistro] = useState("");
  const [isRunningWsl, setIsRunningWsl] = useState(false);
  const [wslResult, setWslResult] = useState<WslExecResponse | null>(null);

  const handleScan = useCallback(async () => {
    setIsScanning(true);
    try {
      const res = await api.scanDevices();
      setScanData(res);
      const firstAndroid = res.androidDevices?.[0]?.serial;
      const firstUsb = res.usbDrives?.[0]?.letter;
      const firstDistro = res.wslDistros?.[0]?.name;
      if (firstAndroid && !selectedSerial) setSelectedSerial(firstAndroid);
      if (firstUsb && !selectedDrive) setSelectedDrive(firstUsb);
      if (firstDistro && !wslDistro) setWslDistro(firstDistro);
    } catch (err: any) {
      setScanData({ offline: true, error: err?.message || "Failed to contact device bridge." });
    } finally {
      setIsScanning(false);
    }
  }, [selectedDrive, selectedSerial, wslDistro]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    api
      .scanDevices()
      .then((res) => {
        if (cancelled) return;
        setScanData(res);
        const firstAndroid = res.androidDevices?.[0]?.serial;
        const firstUsb = res.usbDrives?.[0]?.letter;
        const firstDistro = res.wslDistros?.[0]?.name;
        if (firstAndroid) setSelectedSerial((prev) => prev || firstAndroid);
        if (firstUsb) setSelectedDrive((prev) => prev || firstUsb);
        if (firstDistro) setWslDistro((prev) => prev || firstDistro);
      })
      .catch((err: any) => {
        if (!cancelled) {
          setScanData({ offline: true, error: err?.message || "Failed to contact device bridge." });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleInstallActiveProject = async () => {
    setIsInstalling(true);
    setInstallResult(null);
    try {
      const res = await api.installToDevice({
        target: installTarget,
        projectId: activeProjectId || undefined,
        projectName: activeProjectName || "steve-app",
        deviceSerial: installTarget === "android" ? selectedSerial || undefined : undefined,
        driveLetter: installTarget === "usb" ? selectedDrive || undefined : undefined,
        launch: true,
      });
      setInstallResult(res);
    } catch (err: any) {
      setInstallResult({ success: false, error: err?.message || "Deployment request failed." });
    } finally {
      setIsInstalling(false);
    }
  };

  const handleDiagnose = async () => {
    setIsDiagnosing(true);
    setDiagResult(null);
    try {
      const res = await api.diagnoseSoftware({
        targetIssue: issueText.trim(),
        scope: diagScope,
        projectName: activeProjectName || undefined,
        autoFix,
        deviceSerial: selectedSerial || undefined,
      });
      setDiagResult(res);
    } catch (err: any) {
      setDiagResult({ success: false, error: err?.message || "Software Doctor request failed." });
    } finally {
      setIsDiagnosing(false);
    }
  };

  const handleRunWsl = async () => {
    if (!wslCommand.trim()) return;
    setIsRunningWsl(true);
    setWslResult(null);
    try {
      const res = await api.execWsl({
        command: wslCommand.trim(),
        distro: wslDistro || undefined,
        projectName: activeProjectName || undefined,
      });
      setWslResult(res);
    } catch (err: any) {
      setWslResult({ success: false, error: err?.message || "WSL execution failed." });
    } finally {
      setIsRunningWsl(false);
    }
  };

  const androidList = scanData?.androidDevices || [];
  const usbList = scanData?.usbDrives || [];
  const wslList = scanData?.wslDistros || [];
  const peripheralList = scanData?.peripherals || [];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-2xl h-full bg-[#060b14]/95 border-l border-cyan-500/25 shadow-2xl flex flex-col text-slate-200">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 bg-[#091120]/95 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 border border-cyan-400/35 flex items-center justify-center shrink-0">
              <Cpu className="w-4 h-4 text-cyan-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white tracking-tight truncate">
                Devices, Software Doctor &amp; WSL Hub
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Plugged Android ADB, USB Storage, Linux/WSL &amp; Self-Repair Bridge via Brain 2
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleScan}
              disabled={isScanning}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? "animate-spin" : ""}`} />
              <span>{isScanning ? "Scanning..." : "Scan Hardware"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              aria-label="Close Devices Hub"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* Brain 2 Offline Banner */}
          {scanData?.offline && (
            <div className="p-3.5 rounded-xl bg-amber-950/50 border border-amber-500/40 text-amber-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold">Brain 2 Hardware Bridge Offline</div>
                <p className="text-[11px] text-amber-200/80">
                  {scanData.error ||
                    "Run `python wake_gemma_brain2.py` on your laptop to stream live USB, ADB, WSL, and Software Doctor actions."}
                </p>
              </div>
            </div>
          )}

          {/* Host Summary Bar */}
          {scanData?.host && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-xl bg-[#0a1222] border border-white/10">
                <div className="text-[10px] uppercase text-slate-400">Host OS</div>
                <div className="font-semibold text-white mt-0.5 truncate">
                  {scanData.host.os || `${scanData.host.platform || "Windows"} ${scanData.host.release || ""}`}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#0a1222] border border-white/10">
                <div className="text-[10px] uppercase text-slate-400">Runtimes</div>
                <div className="font-semibold text-cyan-300 mt-0.5 truncate">
                  {scanData.host.runtimes
                    ? `Py ${scanData.host.runtimes.python ? "OK" : "—"} · Node ${scanData.host.runtimes.node ? "OK" : "—"}`
                    : `Py ${scanData.host.python || "?"} · Node ${scanData.host.nodeVersion || "—"}`}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#0a1222] border border-white/10">
                <div className="text-[10px] uppercase text-slate-400">Free Disk</div>
                <div className="font-semibold text-emerald-300 mt-0.5">
                  {scanData.host.workspaceDiskFreeGB != null
                    ? `${scanData.host.workspaceDiskFreeGB} GB`
                    : scanData.host.freeDiskGB != null
                    ? `${scanData.host.freeDiskGB} GB`
                    : "—"}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#0a1222] border border-white/10">
                <div className="text-[10px] uppercase text-slate-400">ADB Bridge</div>
                <div className={`font-semibold mt-0.5 ${scanData.adbAvailable ? "text-emerald-400" : "text-amber-300"}`}>
                  {scanData.adbAvailable ? "Ready" : "Not Installed"}
                </div>
              </div>
            </div>
          )}

          {/* 1. Plugged Android Phones (ADB) & USB Drives */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="p-4 rounded-2xl bg-[#09101f]/90 border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-bold text-white">
                  <Smartphone className="w-4 h-4 text-cyan-400" />
                  <span>Android Phones (ADB)</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 text-[10px]">
                  {androidList.length} detected
                </span>
              </div>
              {androidList.length === 0 ? (
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {scanData?.adbAvailable === false
                    ? "ADB binary not found on host PATH. Install Android Platform-Tools to push/install APKs via USB."
                    : "No Android device attached via USB Debugging yet."}
                </p>
              ) : (
                <div className="space-y-2">
                  {androidList.map((dev) => (
                    <div
                      key={dev.serial}
                      onClick={() => setSelectedSerial(dev.serial)}
                      className={`p-2.5 rounded-xl border cursor-pointer transition-colors ${
                        selectedSerial === dev.serial
                          ? "bg-cyan-500/15 border-cyan-400/50"
                          : "bg-black/30 border-white/10 hover:border-cyan-500/30"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white truncate">{dev.model || dev.serial}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded ${
                            dev.usbDebuggingReady
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-amber-500/20 text-amber-300"
                          }`}
                        >
                          {dev.state}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1 flex items-center justify-between">
                        <span className="font-mono truncate">{dev.serial}</span>
                        <span>
                          {dev.androidVersion ? `Android ${dev.androidVersion}` : ""}{" "}
                          {dev.batteryPercent != null ? `· ${dev.batteryPercent}%` : ""}
                        </span>
                      </div>
                      {dev.warning && <div className="text-[10px] text-amber-300 mt-1">{dev.warning}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-[#09101f]/90 border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-bold text-white">
                  <HardDrive className="w-4 h-4 text-emerald-400" />
                  <span>USB Drives &amp; WSL Distros</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px]">
                  {usbList.length} USB · {wslList.length} WSL
                </span>
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                {usbList.map((usb) => (
                  <div
                    key={usb.letter}
                    onClick={() => setSelectedDrive(usb.letter)}
                    className={`p-2 rounded-xl border cursor-pointer flex items-center justify-between ${
                      selectedDrive === usb.letter
                        ? "bg-emerald-500/15 border-emerald-400/50"
                        : "bg-black/30 border-white/10"
                    }`}
                  >
                    <span className="font-semibold text-white">
                      {usb.letter} ({usb.label || "Removable"})
                    </span>
                    <span className="text-[10px] text-emerald-300">
                      {usb.freeGB != null ? `${usb.freeGB} GB free` : "Mounted"}
                    </span>
                  </div>
                ))}
                {wslList.map((distro) => (
                  <div
                    key={distro.name}
                    onClick={() => setWslDistro(distro.name)}
                    className={`p-2 rounded-xl border cursor-pointer flex items-center justify-between ${
                      wslDistro === distro.name
                        ? "bg-purple-500/15 border-purple-400/50"
                        : "bg-black/30 border-white/10"
                    }`}
                  >
                    <span className="font-semibold text-purple-200">
                      WSL: {distro.name} {distro.isDefault ? "(default)" : ""}
                    </span>
                    <span className="text-[10px] text-slate-400">{distro.state || "Installed"}</span>
                  </div>
                ))}
                {usbList.length === 0 && wslList.length === 0 && (
                  <p className="text-[11px] text-slate-400">
                    No external USB volumes or WSL distributions reported in last scan.
                  </p>
                )}
              </div>
              {peripheralList.length > 0 && (
                <div className="pt-1 flex flex-wrap gap-1">
                  {peripheralList.slice(0, 4).map((p, idx) => (
                    <span
                      key={p.deviceId || idx}
                      className="text-[10px] px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-400 truncate max-w-[200px]"
                    >
                      {p.name || p.pnpClass}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 2. Install Active Builder Project to Device */}
          <div className="p-4 rounded-2xl bg-[#09101f]/90 border border-cyan-500/20 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-white">
                <DownloadCloud className="w-4 h-4 text-cyan-400" />
                <span>Deploy Active Builder Project to Hardware</span>
              </div>
              {activeProjectName && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] text-cyan-300">
                  <FolderCode className="w-3 h-3" />
                  {activeProjectName}
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(["android", "usb", "laptop"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setInstallTarget(t)}
                  className={`py-2 px-3 rounded-xl border text-[11px] font-semibold capitalize cursor-pointer transition-colors ${
                    installTarget === t
                      ? "bg-cyan-500/20 border-cyan-400/60 text-cyan-200"
                      : "bg-black/30 border-white/10 text-slate-400 hover:text-white"
                  }`}
                >
                  {t === "android" ? "Android (ADB)" : t === "usb" ? "USB Drive" : "Laptop Workspace"}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={handleInstallActiveProject}
                disabled={isInstalling || (!activeProjectId && !activeProjectName)}
                className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                {isInstalling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <DownloadCloud className="w-3.5 h-3.5" />}
                <span>{isInstalling ? "Deploying..." : `Push to ${installTarget.toUpperCase()}`}</span>
              </button>
              {!activeProjectId && !activeProjectName && (
                <span className="text-[11px] text-slate-400 self-center">
                  Generate or select a project in App Builder first to push it directly.
                </span>
              )}
            </div>

            {installResult && (
              <div
                className={`p-2.5 rounded-xl border text-[11px] flex items-start gap-2 ${
                  installResult.success
                    ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-200"
                    : "bg-rose-950/40 border-rose-500/40 text-rose-200"
                }`}
              >
                {installResult.success ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div>{installResult.message || installResult.error}</div>
                  {installResult.remotePath && (
                    <div className="text-[10px] opacity-80 font-mono mt-0.5">Path: {installResult.remotePath}</div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 3. Autonomous Software Doctor */}
          <div className="p-4 rounded-2xl bg-[#09101f]/90 border border-amber-500/20 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-white">
                <Stethoscope className="w-4 h-4 text-amber-400" />
                <span>Autonomous Software Doctor</span>
              </div>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoFix}
                  onChange={(e) => setAutoFix(e.target.checked)}
                  className="accent-amber-400"
                />
                <span>Auto-Repair Issues</span>
              </label>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value={diagScope}
                onChange={(e) => setDiagScope(e.target.value as "laptop" | "android" | "project")}
                className="bg-[#050912] border border-white/15 rounded-xl px-2.5 py-2 text-xs text-slate-200"
              >
                <option value="laptop">Laptop Environment</option>
                <option value="android">Android Device &amp; Logcat</option>
                <option value="project">Active Project Folder</option>
              </select>
              <input
                type="text"
                value={issueText}
                onChange={(e) => setIssueText(e.target.value)}
                placeholder="Optional: paste error, broken port (e.g. 5173), or crash symptom..."
                className="flex-1 bg-[#050912] border border-white/15 rounded-xl px-3 py-2 text-xs text-slate-100 placeholder-slate-500"
              />
              <button
                type="button"
                onClick={handleDiagnose}
                disabled={isDiagnosing}
                className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 font-semibold cursor-pointer disabled:opacity-50"
              >
                {isDiagnosing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Stethoscope className="w-3.5 h-3.5" />}
                <span>{isDiagnosing ? "Scanning..." : "Run Doctor"}</span>
              </button>
            </div>

            {diagResult && (
              <div className="space-y-2 pt-1">
                {diagResult.error && (
                  <div className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/35 text-rose-200 text-[11px]">
                    {diagResult.error}
                  </div>
                )}
                {Array.isArray(diagResult.findings) && diagResult.findings.length > 0 && (
                  <div className="space-y-1.5">
                    {diagResult.findings.map((f, idx) => (
                      <div key={idx} className="p-2.5 rounded-xl bg-black/35 border border-white/10">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white">{f.component || "System"}</span>
                          <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">
                            {f.severity || "info"}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 mt-1">{f.issue || f.message}</p>
                        {f.suggestion && <p className="text-[10px] text-cyan-300/90 mt-1">Fix: {f.suggestion}</p>}
                      </div>
                    ))}
                  </div>
                )}
                {Array.isArray(diagResult.actionsTaken) && diagResult.actionsTaken.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-500/30 space-y-1">
                    <div className="font-semibold text-emerald-300 text-[11px]">Repairs Executed</div>
                    {diagResult.actionsTaken.map((a, idx) => (
                      <div key={idx} className="text-[11px] text-slate-200">
                        {typeof a === "string"
                          ? `✅ ${a}`
                          : `${a.ok === false ? "⚠️" : "✅"} ${a.action || "Repair"}: ${a.detail || ""}`}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 4. Linux / WSL Shell Bridge */}
          <div className="p-4 rounded-2xl bg-[#09101f]/90 border border-purple-500/20 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-white">
                <Terminal className="w-4 h-4 text-purple-400" />
                <span>Linux / WSL Quick Runner</span>
              </div>
              {wslDistro && <span className="text-[10px] text-purple-300 font-mono">distro: {wslDistro}</span>}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={wslCommand}
                onChange={(e) => setWslCommand(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleRunWsl();
                }}
                placeholder="e.g. uname -a && nmap --version"
                className="flex-1 bg-[#050912] border border-white/15 rounded-xl px-3 py-2 font-mono text-xs text-slate-100"
              />
              <button
                type="button"
                onClick={handleRunWsl}
                disabled={isRunningWsl}
                className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/45 text-purple-200 font-semibold cursor-pointer disabled:opacity-50"
              >
                {isRunningWsl ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                <span>Execute</span>
              </button>
            </div>

            {wslResult && (
              <div className="rounded-xl bg-[#03060c] border border-white/10 p-3 font-mono text-[11px] space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span>env: {wslResult.environment || "wsl"}</span>
                  <span>
                    exit: {wslResult.exitCode ?? (wslResult.success ? 0 : 1)} · {wslResult.durationMs ?? 0}ms
                  </span>
                </div>
                {wslResult.stdout && (
                  <pre className="text-emerald-300 whitespace-pre-wrap break-all max-h-40 overflow-y-auto">
                    {wslResult.stdout}
                  </pre>
                )}
                {(wslResult.stderr || wslResult.error) && (
                  <pre className="text-rose-300 whitespace-pre-wrap break-all max-h-32 overflow-y-auto">
                    {wslResult.stderr || wslResult.error}
                  </pre>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
