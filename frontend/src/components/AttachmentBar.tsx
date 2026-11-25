import React, { useRef } from "react";
import { Paperclip, FolderUp, Film, FileCode, Image as ImageIcon, X } from "lucide-react";
import type { AttachmentItem } from "../lib/api";
import { processFileList } from "../lib/attachments";

interface AttachmentBarProps {
  attachments: AttachmentItem[];
  onAddAttachments?: (items: AttachmentItem[]) => void;
  onRemoveAttachment: (index: number) => void;
  compact?: boolean;
}

export const AttachmentButtons: React.FC<{
  onAddAttachments: (items: AttachmentItem[]) => void;
  compact?: boolean;
}> = ({ onAddAttachments, compact = false }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>, isFolder: boolean) => {
    if (e.target.files && e.target.files.length > 0) {
      const processed = await processFileList(e.target.files, isFolder);
      if (processed.length > 0) {
        onAddAttachments(processed);
      }
      e.target.value = "";
    }
  };

  return (
    <div className="flex items-center space-x-1 shrink-0">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/*,.ts,.tsx,.js,.jsx,.py,.html,.css,.json,.md,.txt,.log,.sql,.toml,.yml,.yaml,.sh,.ps1,.env"
        onChange={(e) => handleFilesSelected(e, false)}
        className="hidden"
      />
      <input
        ref={folderInputRef}
        type="file"
        // @ts-expect-error webkitdirectory is supported across Chromium/Firefox/Safari
        webkitdirectory=""
        directory=""
        multiple
        onChange={(e) => handleFilesSelected(e, true)}
        className="hidden"
      />

      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className={`${compact ? "p-1.5" : "p-2.5"} rounded-xl text-slate-400 hover:text-cyan-400 hover:bg-[#162338] transition-colors cursor-pointer`}
        title="Attach Screenshot, Video, or Code File (or Ctrl+V paste image)"
      >
        <Paperclip className={compact ? "w-3.5 h-3.5" : "w-5 h-5"} />
      </button>

      <button
        type="button"
        onClick={() => folderInputRef.current?.click()}
        className={`${compact ? "p-1.5" : "p-2.5"} rounded-xl text-slate-400 hover:text-emerald-400 hover:bg-[#162338] transition-colors cursor-pointer`}
        title="Attach Project Folder (Upload directory files)"
      >
        <FolderUp className={compact ? "w-3.5 h-3.5" : "w-5 h-5"} />
      </button>
    </div>
  );
};

export const AttachmentPreviewList: React.FC<AttachmentBarProps> = ({
  attachments,
  onRemoveAttachment,
}) => {
  if (!attachments || attachments.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5 px-1 py-1">
      {attachments.map((att, idx) => (
        <div
          key={`${att.relativePath || att.name}-${idx}`}
          className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-[#0d1626] border border-cyan-500/40 text-[11px] font-mono text-slate-200 shadow-sm max-w-[240px]"
        >
          {att.kind === "image" && att.dataUrl ? (
            <img src={att.dataUrl} alt={att.name} className="w-5 h-5 rounded object-cover shrink-0 border border-white/10" />
          ) : att.kind === "image" ? (
            <ImageIcon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          ) : att.kind === "video" ? (
            <Film className="w-3.5 h-3.5 text-purple-400 shrink-0" />
          ) : (
            <FileCode className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          )}
          <span className="truncate" title={att.relativePath || att.name}>
            {att.relativePath || att.name}
          </span>
          <button
            type="button"
            onClick={() => onRemoveAttachment(idx)}
            className="text-slate-400 hover:text-rose-400 cursor-pointer shrink-0 ml-1"
            title="Remove attachment"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      ))}
    </div>
  );
};
