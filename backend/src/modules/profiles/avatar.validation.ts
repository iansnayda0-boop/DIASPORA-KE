export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

export async function isValidAvatarImage(blob: Blob): Promise<boolean> {
  if (blob.size === 0 || blob.size > AVATAR_MAX_BYTES) return false;

  const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const isJpeg =
    bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng =
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;
  const isWebp =
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;

  const detected = isJpeg ? 'image/jpeg' : isPng ? 'image/png' : isWebp ? 'image/webp' : null;
  if (!detected) return false;

  const type = blob.type.toLowerCase();
  if (
    type &&
    type !== 'application/octet-stream' &&
    type !== 'binary/octet-stream' &&
    type !== detected
  ) {
    return false;
  }

  return true;
}
