/**
 * Lightweight Zero-Dependency PKZIP Archive Generator
 * Creates valid .zip files directly in browser memory and triggers instant download.
 * Compatible with Windows Explorer, macOS Archive Utility, Linux unzip, and 7-Zip.
 */

// CRC-32 table generator
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function calculateCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function createZipArchive(files: Record<string, string>): Blob {
  const encoder = new TextEncoder();
  const fileRecords: Array<{
    nameBytes: Uint8Array;
    contentBytes: Uint8Array;
    crc: number;
    offset: number;
  }> = [];

  const localChunks: Uint8Array[] = [];
  let currentOffset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xffff;
  const dosDate =
    (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;

  // 1. Build Local File Entries
  for (const [rawName, content] of Object.entries(files)) {
    const cleanName = rawName.replace(/\\/g, "/").replace(/^\/+/, "");
    const nameBytes = encoder.encode(cleanName);
    const contentBytes = encoder.encode(content);
    const crc = calculateCrc32(contentBytes);

    fileRecords.push({
      nameBytes,
      contentBytes,
      crc,
      offset: currentOffset,
    });

    const header = new Uint8Array(30);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true); // Local file header signature
    view.setUint16(4, 20, true);         // Version needed to extract (2.0)
    view.setUint16(6, 0x0800, true);     // General purpose bit flag (UTF-8 name)
    view.setUint16(8, 0, true);          // Compression method (0 = Store)
    view.setUint16(10, dosTime, true);   // Last mod file time
    view.setUint16(12, dosDate, true);   // Last mod file date
    view.setUint32(14, crc, true);       // CRC-32
    view.setUint32(18, contentBytes.length, true); // Compressed size
    view.setUint32(22, contentBytes.length, true); // Uncompressed size
    view.setUint16(26, nameBytes.length, true);    // File name length
    view.setUint16(28, 0, true);                   // Extra field length

    localChunks.push(header);
    localChunks.push(nameBytes);
    localChunks.push(contentBytes);

    currentOffset += 30 + nameBytes.length + contentBytes.length;
  }

  // 2. Build Central Directory
  const centralDirOffset = currentOffset;
  const centralChunks: Uint8Array[] = [];
  let centralDirSize = 0;

  for (const rec of fileRecords) {
    const cdHeader = new Uint8Array(46);
    const view = new DataView(cdHeader.buffer);
    view.setUint32(0, 0x02014b50, true); // Central directory file header signature
    view.setUint16(4, 20, true);         // Version made by
    view.setUint16(6, 20, true);         // Version needed to extract
    view.setUint16(8, 0x0800, true);     // General purpose bit flag (UTF-8)
    view.setUint16(10, 0, true);         // Compression method (0 = Store)
    view.setUint16(12, dosTime, true);
    view.setUint16(14, dosDate, true);
    view.setUint32(16, rec.crc, true);
    view.setUint32(20, rec.contentBytes.length, true);
    view.setUint32(24, rec.contentBytes.length, true);
    view.setUint16(28, rec.nameBytes.length, true);
    view.setUint16(30, 0, true);         // Extra field length
    view.setUint16(32, 0, true);         // File comment length
    view.setUint16(34, 0, true);         // Disk number start
    view.setUint16(36, 0, true);         // Internal file attributes
    view.setUint32(38, 0, true);         // External file attributes
    view.setUint32(42, rec.offset, true);// Relative offset of local header

    centralChunks.push(cdHeader);
    centralChunks.push(rec.nameBytes);
    centralDirSize += 46 + rec.nameBytes.length;
  }

  // 3. Build End of Central Directory Record (EOCD)
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true); // EOCD signature
  eocdView.setUint16(4, 0, true);          // Number of this disk
  eocdView.setUint16(6, 0, true);          // Disk where central directory starts
  eocdView.setUint16(8, fileRecords.length, true);  // Number of central directory records on this disk
  eocdView.setUint16(10, fileRecords.length, true); // Total number of central directory records
  eocdView.setUint32(12, centralDirSize, true);     // Size of central directory
  eocdView.setUint32(16, centralDirOffset, true);   // Offset of start of central directory
  eocdView.setUint16(20, 0, true);                  // Comment length

  const parts: BlobPart[] = [...localChunks, ...centralChunks, eocd] as unknown as BlobPart[];
  return new Blob(parts, {
    type: "application/zip",
  });
}

export function downloadZip(files: Record<string, string>, filename = "project.zip"): void {
  const blob = createZipArchive(files);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".zip") ? filename : `${filename}.zip`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1000);
}
