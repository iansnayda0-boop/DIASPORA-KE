import { describe, expect, it } from 'vitest';
import { hasValidAttachmentSignature } from '../src/modules/messaging/attachmentSignature.js';

describe('message attachment signatures', () => {
  it.each([
    ['image/jpeg', Buffer.from([0xff, 0xd8, 0xff, 0xe0])],
    ['image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
    ['image/webp', Buffer.from('RIFF0000WEBP')],
    ['image/gif', Buffer.from('GIF89a')],
    ['application/pdf', Buffer.from('%PDF-1.7')],
    ['application/msword', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])],
    ['text/plain', Buffer.from('Hello diaspora')],
  ])('accepts valid %s bytes', (mimeType, bytes) => {
    expect(hasValidAttachmentSignature(mimeType, bytes)).toBe(true);
  });

  it('rejects spoofed MIME types, binary text, and empty files', () => {
    expect(hasValidAttachmentSignature('image/png', Buffer.from('not an image'))).toBe(false);
    expect(hasValidAttachmentSignature('text/plain', Buffer.from([0x68, 0x00, 0x69]))).toBe(false);
    expect(hasValidAttachmentSignature('application/pdf', Buffer.alloc(0))).toBe(false);
  });

  it('requires Office ZIP package entries for DOCX and XLSX', () => {
    const archive = storedZipEntries({
      '[Content_Types].xml': '<Types></Types>',
      'word/document.xml': '<w:document></w:document>',
    });
    expect(
      hasValidAttachmentSignature(
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        archive,
      ),
    ).toBe(true);
    expect(
      hasValidAttachmentSignature(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        archive,
      ),
    ).toBe(false);
  });
});

function storedZipEntries(files: Record<string, string>): Buffer {
  const localEntries: Buffer[] = [];
  const centralEntries: Buffer[] = [];
  let localOffset = 0;

  for (const [path, content] of Object.entries(files)) {
    const name = Buffer.from(path);
    const data = Buffer.from(content);
    const local = Buffer.alloc(30 + name.length + data.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    data.copy(local, 30 + name.length);
    localEntries.push(local);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(localOffset, 42);
    name.copy(central, 46);
    centralEntries.push(central);
    localOffset += local.length;
  }

  const centralDirectory = Buffer.concat(centralEntries);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(centralEntries.length, 8);
  end.writeUInt16LE(centralEntries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...localEntries, centralDirectory, end]);
}
