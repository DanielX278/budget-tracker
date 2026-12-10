/**
 * Pure TypeScript, zero-dependency PKZIP archive builder (STORE method 0).
 * Produces standard ZIP files compatible with macOS Archive Utility, Windows Explorer,
 * Android Files, iOS Files, and Python/Node unzip tools.
 */

export interface ZipEntry {
  path: string;
  data?: string | Uint8Array;
  isDirectory?: boolean;
}

const textEncoder = new TextEncoder();

// Standard IEEE 802.3 CRC-32 lookup table (polynomial 0xEDB88320).
const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let bit = 0; bit < 8; bit++) {
    c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC32_TABLE[i] = c >>> 0;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(date.getFullYear(), 1980);
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);

  return { dosTime, dosDate };
}

function normalizeEntryPath(rawPath: string, isDir: boolean): string {
  let normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (isDir) {
    if (!normalized.endsWith('/')) {
      normalized += '/';
    }
  } else {
    normalized = normalized.replace(/\/+$/, '');
  }
  return normalized;
}

interface PreparedEntry {
  nameBytes: Uint8Array;
  dataBytes: Uint8Array;
  crc: number;
  isDir: boolean;
  localHeaderOffset: number;
}

/**
 * Builds a standard PKZIP archive (STORE method 0, UTF-8 filenames) as raw bytes.
 */
export function buildZipBytes(entries: ZipEntry[], timestamp: Date = new Date()): Uint8Array {
  const { dosTime, dosDate } = toDosDateTime(timestamp);
  const prepared: PreparedEntry[] = [];

  let localSectionSize = 0;
  let centralSectionSize = 0;

  for (const entry of entries) {
    const isDir = Boolean(entry.isDirectory) || entry.path.endsWith('/');
    const path = normalizeEntryPath(entry.path, isDir);
    if (!path || path === '/') continue;

    const nameBytes = textEncoder.encode(path);
    const dataBytes = isDir
      ? new Uint8Array(0)
      : entry.data === undefined
        ? new Uint8Array(0)
        : typeof entry.data === 'string'
          ? textEncoder.encode(entry.data)
          : entry.data;

    const crc = isDir ? 0 : crc32(dataBytes);
    const localHeaderOffset = localSectionSize;

    prepared.push({
      nameBytes,
      dataBytes,
      crc,
      isDir,
      localHeaderOffset,
    });

    localSectionSize += 30 + nameBytes.length + dataBytes.length;
    centralSectionSize += 46 + nameBytes.length;
  }

  const totalSize = localSectionSize + centralSectionSize + 22;
  const output = new Uint8Array(totalSize);
  const view = new DataView(output.buffer);

  // 1. Write Local File Headers + file payloads
  let offset = 0;
  for (const item of prepared) {
    view.setUint32(offset, 0x04034b50, true); // Local file header signature
    view.setUint16(offset + 4, 20, true); // Version needed to extract (2.0)
    view.setUint16(offset + 6, 0x0800, true); // General purpose bit flag (UTF-8)
    view.setUint16(offset + 8, 0, true); // Compression method (0 = STORE)
    view.setUint16(offset + 10, dosTime, true); // Last mod file time
    view.setUint16(offset + 12, dosDate, true); // Last mod file date
    view.setUint32(offset + 14, item.crc, true); // CRC-32
    view.setUint32(offset + 18, item.dataBytes.length, true); // Compressed size
    view.setUint32(offset + 22, item.dataBytes.length, true); // Uncompressed size
    view.setUint16(offset + 26, item.nameBytes.length, true); // File name length
    view.setUint16(offset + 28, 0, true); // Extra field length
    offset += 30;

    output.set(item.nameBytes, offset);
    offset += item.nameBytes.length;

    if (item.dataBytes.length > 0) {
      output.set(item.dataBytes, offset);
      offset += item.dataBytes.length;
    }
  }

  // 2. Write Central Directory File Headers
  const centralDirStart = offset;
  for (const item of prepared) {
    view.setUint32(offset, 0x02014b50, true); // Central directory signature
    view.setUint16(offset + 4, 20, true); // Version made by (MS-DOS, 2.0)
    view.setUint16(offset + 6, 20, true); // Version needed to extract (2.0)
    view.setUint16(offset + 8, 0x0800, true); // General purpose bit flag (UTF-8)
    view.setUint16(offset + 10, 0, true); // Compression method (0 = STORE)
    view.setUint16(offset + 12, dosTime, true); // Last mod file time
    view.setUint16(offset + 14, dosDate, true); // Last mod file date
    view.setUint32(offset + 16, item.crc, true); // CRC-32
    view.setUint32(offset + 20, item.dataBytes.length, true); // Compressed size
    view.setUint32(offset + 24, item.dataBytes.length, true); // Uncompressed size
    view.setUint16(offset + 28, item.nameBytes.length, true); // File name length
    view.setUint16(offset + 30, 0, true); // Extra field length
    view.setUint16(offset + 32, 0, true); // File comment length
    view.setUint16(offset + 34, 0, true); // Disk number start
    view.setUint16(offset + 36, 0, true); // Internal file attributes
    view.setUint32(offset + 38, item.isDir ? 0x10 : 0x00, true); // External file attributes (0x10 = DOS directory)
    view.setUint32(offset + 42, item.localHeaderOffset, true); // Relative offset of local header
    offset += 46;

    output.set(item.nameBytes, offset);
    offset += item.nameBytes.length;
  }

  // 3. Write End of Central Directory (EOCD) record
  const centralDirSize = offset - centralDirStart;
  view.setUint32(offset, 0x06054b50, true); // EOCD signature
  view.setUint16(offset + 4, 0, true); // Number of this disk
  view.setUint16(offset + 6, 0, true); // Disk where central directory starts
  view.setUint16(offset + 8, prepared.length, true); // Entries on this disk
  view.setUint16(offset + 10, prepared.length, true); // Total entries
  view.setUint32(offset + 12, centralDirSize, true); // Size of central directory
  view.setUint32(offset + 16, centralDirStart, true); // Offset of central directory
  view.setUint16(offset + 20, 0, true); // Comment length

  return output;
}

/**
 * Builds a standard PKZIP archive as a browser `Blob` (`application/zip`).
 */
export function buildZipBlob(entries: ZipEntry[], timestamp?: Date): Blob {
  const bytes = buildZipBytes(entries, timestamp);
  return new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' });
}
