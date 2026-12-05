/**
 * Shared Multimodal Attachment Processor for Chat & App Builder
 * Supports Screenshots (Ctrl+V & upload), Videos (keyframe extraction), Source Files, and Project Folders.
 */

import type { AttachmentItem } from "./api";

const IGNORED_PATH_PARTS = [
  "node_modules/",
  ".git/",
  "dist/",
  ".next/",
  ".venv/",
  "__pycache__/",
  ".wrangler/",
];

const TEXT_EXTENSIONS = new Set([
  "ts", "tsx", "js", "jsx", "mjs", "cjs", "py", "html", "htm", "css", "scss",
  "json", "md", "txt", "log", "sql", "toml", "yml", "yaml", "sh", "ps1",
  "bat", "env", "xml", "svg", "csv", "rs", "go", "java", "c", "cpp", "h", "php",
]);

function isTextFile(file: File): boolean {
  if (file.type.startsWith("text/") || file.type === "application/json") return true;
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  return TEXT_EXTENSIONS.has(ext);
}

/**
 * Resize/compress image to JPEG/PNG dataUrl (max 1280px dimension) for fast inference payloads.
 */
async function compressImageToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image"));
    reader.onload = () => {
      const rawUrl = String(reader.result || "");
      const img = new Image();
      img.onload = () => {
        const maxDim = 1280;
        let { width, height } = img;
        if (width <= maxDim && height <= maxDim) {
          resolve(rawUrl);
          return;
        }
        const scale = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => resolve(rawUrl);
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Extract up to 2 keyframe screenshots from an uploaded video file using an offscreen canvas.
 */
async function extractVideoKeyframes(file: File): Promise<{ poster?: string; frames: string[]; duration?: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.src = url;

    const frames: string[] = [];
    const cleanup = () => {
      URL.revokeObjectURL(url);
      video.remove();
    };

    const captureFrameAt = (timeSec: number): Promise<string | null> =>
      new Promise((res) => {
        const onSeeked = () => {
          video.removeEventListener("seeked", onSeeked);
          try {
            const w = Math.min(720, video.videoWidth || 640);
            const h = video.videoWidth ? Math.round((video.videoHeight / video.videoWidth) * w) : 360;
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.drawImage(video, 0, 0, w, h);
              res(canvas.toDataURL("image/jpeg", 0.78));
              return;
            }
          } catch {}
          res(null);
        };
        video.addEventListener("seeked", onSeeked, { once: true });
        video.currentTime = timeSec;
      });

    video.onloadedmetadata = async () => {
      const dur = Number.isFinite(video.duration) ? video.duration : 1;
      const points = dur > 1.5 ? [0.2, Math.min(dur * 0.5, 10)] : [0];
      for (const pt of points) {
        const frame = await Promise.race([
          captureFrameAt(pt),
          new Promise<null>((r) => setTimeout(() => r(null), 2000)),
        ]);
        if (frame) frames.push(frame);
      }
      cleanup();
      resolve({ poster: frames[0], frames, duration: Math.round(dur) });
    };

    video.onerror = () => {
      cleanup();
      resolve({ frames: [] });
    };

    setTimeout(() => {
      cleanup();
      resolve({ poster: frames[0], frames });
    }, 5000);
  });
}

export async function processFileList(files: FileList | File[], isFolder = false): Promise<AttachmentItem[]> {
  const list = Array.from(files || []);
  const results: AttachmentItem[] = [];
  const maxFiles = isFolder ? 30 : 12;

  for (const file of list) {
    if (results.length >= maxFiles) break;
    const relPath = (file as any).webkitRelativePath || file.name;
    if (IGNORED_PATH_PARTS.some((bad) => relPath.replace(/\\/g, "/").includes(bad))) {
      continue;
    }

    if (file.type.startsWith("image/")) {
      try {
        const dataUrl = await compressImageToDataUrl(file);
        results.push({
          name: file.name,
          kind: "image",
          mimeType: file.type,
          size: file.size,
          dataUrl,
          relativePath: relPath,
        });
      } catch {}
    } else if (file.type.startsWith("video/")) {
      const vid = await extractVideoKeyframes(file);
      results.push({
        name: file.name,
        kind: "video",
        mimeType: file.type,
        size: file.size,
        dataUrl: vid.poster,
        frames: vid.frames,
        content: `Video metadata: ${file.name}, size ${(file.size / 1024 / 1024).toFixed(2)} MB, duration ~${vid.duration ?? "?"}s.`,
        relativePath: relPath,
      });
    } else if (isTextFile(file) && file.size <= 350_000) {
      try {
        const content = await file.text();
        results.push({
          name: file.name,
          kind: isFolder ? "folder" : "file",
          mimeType: file.type || "text/plain",
          size: file.size,
          content: content.slice(0, 24000),
          relativePath: relPath,
        });
      } catch {}
    } else {
      results.push({
        name: file.name,
        kind: isFolder ? "folder" : "file",
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        content: `[Binary / Large File attached: ${relPath} (${(file.size / 1024).toFixed(1)} KB)]`,
        relativePath: relPath,
      });
    }
  }

  return results;
}

export async function extractClipboardAttachments(clipboardData: DataTransfer | null): Promise<AttachmentItem[]> {
  if (!clipboardData) return [];
  const files: File[] = [];

  if (clipboardData.files && clipboardData.files.length > 0) {
    files.push(...Array.from(clipboardData.files));
  } else if (clipboardData.items) {
    for (const item of Array.from(clipboardData.items)) {
      if (item.kind === "file") {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
  }

  if (files.length === 0) return [];
  return processFileList(files, false);
}

async function readEntryRecursively(entry: any, prefix = "", acc: File[] = [], maxFiles = 30): Promise<File[]> {
  if (!entry || acc.length >= maxFiles) return acc;
  if (entry.isFile) {
    await new Promise<void>((resolve) => {
      entry.file(
        (file: File) => {
          const relPath = prefix ? `${prefix}/${file.name}` : file.name;
          if (!IGNORED_PATH_PARTS.some((bad) => relPath.replace(/\\/g, "/").includes(bad))) {
            try {
              Object.defineProperty(file, "webkitRelativePath", { value: relPath, configurable: true });
            } catch {}
            acc.push(file);
          }
          resolve();
        },
        () => resolve()
      );
    });
  } else if (entry.isDirectory) {
    const dirName = entry.name || "";
    const nextPrefix = prefix ? `${prefix}/${dirName}` : dirName;
    if (IGNORED_PATH_PARTS.some((bad) => nextPrefix.includes(bad.replace(/\//g, "")))) return acc;
    const reader = entry.createReader();
    const readAllEntries = async (): Promise<any[]> => {
      const batch: any[] = [];
      while (true) {
        const chunk: any[] = await new Promise((resolve) => reader.readEntries(resolve, () => resolve([])));
        if (!chunk || chunk.length === 0) break;
        batch.push(...chunk);
      }
      return batch;
    };
    const entries = await readAllEntries();
    for (const child of entries) {
      if (acc.length >= maxFiles) break;
      await readEntryRecursively(child, nextPrefix, acc, maxFiles);
    }
  }
  return acc;
}

export async function extractDropAttachments(dataTransfer: DataTransfer | null): Promise<AttachmentItem[]> {
  if (!dataTransfer) return [];
  const items = dataTransfer.items ? Array.from(dataTransfer.items) : [];
  const hasEntries = items.some((it) => typeof (it as any).webkitGetAsEntry === "function");

  if (hasEntries) {
    const collected: File[] = [];
    let hasDirectory = false;
    for (const item of items) {
      const entry = (item as any).webkitGetAsEntry?.();
      if (entry) {
        if (entry.isDirectory) hasDirectory = true;
        await readEntryRecursively(entry, "", collected, 30);
      }
    }
    if (collected.length > 0) {
      return processFileList(collected, hasDirectory);
    }
  }

  if (dataTransfer.files?.length) {
    return processFileList(dataTransfer.files, false);
  }
  return [];
}
