import { inflateRawSync } from 'node:zlib';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function startsWithBytes(bytes: Buffer, signature: readonly number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte);
}

function zipEntry(bytes: Buffer, expectedPath: string): Buffer | null {
  const minimumEndRecordLength = 22;
  const maximumCommentLength = 0xffff;
  const searchStart = Math.max(0, bytes.length - minimumEndRecordLength - maximumCommentLength);
  let endRecord = -1;

  for (let offset = bytes.length - minimumEndRecordLength; offset >= searchStart; offset -= 1) {
    if (bytes.readUInt32LE(offset) === 0x06054b50) {
      endRecord = offset;
      break;
    }
  }
  if (endRecord < 0) return null;

  const entryCount = bytes.readUInt16LE(endRecord + 10);
  let cursor = bytes.readUInt32LE(endRecord + 16);
  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > bytes.length || bytes.readUInt32LE(cursor) !== 0x02014b50) return null;
    const nameLength = bytes.readUInt16LE(cursor + 28);
    const extraLength = bytes.readUInt16LE(cursor + 30);
    const commentLength = bytes.readUInt16LE(cursor + 32);
    const entryPath = bytes.toString('utf8', cursor + 46, cursor + 46 + nameLength);
    if (entryPath === expectedPath) {
      const compression = bytes.readUInt16LE(cursor + 10);
      const compressedSize = bytes.readUInt32LE(cursor + 20);
      const uncompressedSize = bytes.readUInt32LE(cursor + 24);
      const localOffset = bytes.readUInt32LE(cursor + 42);
      if (localOffset + 30 > bytes.length || bytes.readUInt32LE(localOffset) !== 0x04034b50) return null;
      const localNameLength = bytes.readUInt16LE(localOffset + 26);
      const localExtraLength = bytes.readUInt16LE(localOffset + 28);
      const localName = bytes.toString('utf8', localOffset + 30, localOffset + 30 + localNameLength);
      const contentStart = localOffset + 30 + localNameLength + localExtraLength;
      const contentEnd = contentStart + compressedSize;
      if (localName !== expectedPath || contentEnd > bytes.length || uncompressedSize > 16 * 1024 * 1024) return null;
      try {
        const content = bytes.subarray(contentStart, contentEnd);
        const expanded = compression === 0
          ? Buffer.from(content)
          : compression === 8
            ? inflateRawSync(content, { maxOutputLength: 16 * 1024 * 1024 })
            : null;
        return expanded && expanded.length === uncompressedSize ? expanded : null;
      } catch {
        return null;
      }
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return null;
}

function zipEntryIsXml(bytes: Buffer, expectedPath: string, expectedTag: string): boolean {
  const entry = zipEntry(bytes, expectedPath);
  if (!entry) return false;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(entry).includes(expectedTag);
  } catch {
    return false;
  }
}

export function hasValidAttachmentSignature(mimeType: string, bytes: Buffer): boolean {
  if (bytes.length === 0) return false;

  switch (mimeType) {
    case 'image/jpeg':
      return bytes.length >= 3 && startsWithBytes(bytes, [0xff, 0xd8, 0xff]);
    case 'image/png':
      return bytes.length >= 8 && startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'image/webp':
      return bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
    case 'image/gif': {
      const header = bytes.toString('ascii', 0, 6);
      return header === 'GIF87a' || header === 'GIF89a';
    }
    case 'application/pdf':
      return bytes.toString('latin1', 0, Math.min(bytes.length, 1024)).includes('%PDF-');
    case 'application/msword':
      return bytes.length >= 8 && startsWithBytes(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    case DOCX:
      return zipEntryIsXml(bytes, '[Content_Types].xml', '<Types') && zipEntryIsXml(bytes, 'word/document.xml', '<w:document');
    case XLSX:
      return zipEntryIsXml(bytes, '[Content_Types].xml', '<Types') && zipEntryIsXml(bytes, 'xl/workbook.xml', '<workbook');
    case 'text/plain': {
      if (bytes.includes(0)) return false;
      try {
        new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        return true;
      } catch {
        return false;
      }
    }
    default:
      return false;
  }
}
