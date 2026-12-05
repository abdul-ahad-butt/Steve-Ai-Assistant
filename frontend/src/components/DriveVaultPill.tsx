import React, { useState, useEffect } from "react";
import { Cloud } from "lucide-react";
import { api, type DriveVaultStatusResponse } from "../lib/api";

export const DriveVaultPill: React.FC<{ onOpenModal?: () => void }> = ({ onOpenModal }) => {
  const [status, setStatus] = useState<DriveVaultStatusResponse | null>(null);

  useEffect(() => {
    let active = true;
    const syncOnce = () => {
      api
        .getDriveVaultStatus()
        .then((res) => {
          if (active) setStatus(res);
        })
        .catch(() => {});
    };

    const kick = setTimeout(syncOnce, 0);
    const interval = setInterval(syncOnce, 15000);
    window.addEventListener("steve:drive-vault-updated", syncOnce);

    return () => {
      active = false;
      clearTimeout(kick);
      clearInterval(interval);
      window.removeEventListener("steve:drive-vault-updated", syncOnce);
    };
  }, []);

  const isLinked = status?.linked ?? false;

  const handleClick = () => {
    if (onOpenModal) {
      onOpenModal();
    } else {
      window.dispatchEvent(new CustomEvent("steve:open-drive-vault"));
    }
  };

  return (
    <div
      onClick={handleClick}
      className={`hidden md:flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border transition-all cursor-pointer group ${
        isLinked
          ? "bg-cyan-950/60 border-cyan-500/50 hover:border-cyan-400 text-cyan-200 shadow-glow-cyan"
          : "bg-slate-900/60 border-slate-700/60 hover:border-cyan-500/50 text-slate-400"
      }`}
      title={`5TB Google Drive Storage Vault (${isLinked ? `Linked — ${status?.vaultFolder}` : "Unconfigured"}). Click to configure/sync.`}
    >
      <span
        className={`w-2 h-2 rounded-full flex-shrink-0 ${
          isLinked ? "bg-cyan-400 animate-pulse shadow-glow-cyan" : "bg-slate-600"
        }`}
      />
      <Cloud className={`w-3.5 h-3.5 flex-shrink-0 ${isLinked ? "text-cyan-400" : "text-slate-500"}`} />
      <span className="font-semibold whitespace-nowrap">
        5TB Vault:{" "}
        <span className={isLinked ? "text-cyan-300 font-bold" : "text-slate-400 font-medium"}>
          {isLinked ? "Linked" : "Configure"}
        </span>
      </span>
    </div>
  );
};

