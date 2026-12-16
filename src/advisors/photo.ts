import { open } from 'node:fs/promises';
export const advisorPhotoLimit = 2 * 1024 * 1024;
export function photoType(bytes: Buffer): 'image/png' | 'image/jpeg' {
  if (!bytes.length || bytes.length > advisorPhotoLimit) throw new Error('INVALID_PHOTO_SIZE');
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (
    bytes.length >= 45 &&
    bytes.subarray(0, 8).equals(png) &&
    bytes.readUInt32BE(8) === 13 &&
    bytes.toString('ascii', 12, 16) === 'IHDR' &&
    bytes.readUInt32BE(16) > 0 &&
    bytes.readUInt32BE(20) > 0 &&
    bytes.toString('ascii', bytes.length - 8, bytes.length - 4) === 'IEND'
  )
    return 'image/png';
  if (
    bytes.length >= 4 &&
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[2] === 255 &&
    bytes[bytes.length - 2] === 255 &&
    bytes[bytes.length - 1] === 217
  )
    return 'image/jpeg';
  throw new Error('INVALID_PHOTO_TYPE');
}
// La carga es administrativa. Se limita la lectura incluso si el archivo crece después del stat.
export async function readPhoto(path: string): Promise<Buffer> {
  const file = await open(path, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > advisorPhotoLimit) throw new Error('INVALID_PHOTO_SIZE');
    const bytes = Buffer.alloc(advisorPhotoLimit + 1);
    let length = 0;
    while (length < bytes.length) {
      const read = await file.read(bytes, length, bytes.length - length, null);
      if (!read.bytesRead) break;
      length += read.bytesRead;
    }
    const result = bytes.subarray(0, length);
    photoType(result);
    return result;
  } finally {
    await file.close();
  }
}
