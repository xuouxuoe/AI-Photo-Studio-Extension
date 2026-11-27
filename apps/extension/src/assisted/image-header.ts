import { ASSISTED_LIMITS, AssistedError } from './model';

/** Reject excessive dimensions before native image decoding allocates a bitmap. */
export function inspectImageHeader(bytes: Uint8Array, mimeType: string) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0,
    height = 0;
  try {
    if (mimeType === 'image/png') {
      if (String.fromCharCode(...bytes.slice(12, 16)) !== 'IHDR')
        throw new Error();
      width = view.getUint32(16);
      height = view.getUint32(20);
    } else if (mimeType === 'image/jpeg') {
      let position = 2;
      while (position < bytes.length) {
        if (bytes[position++] !== 255) throw new Error();
        while (bytes[position] === 255) position++;
        const marker = bytes[position++];
        if (marker === undefined || marker === 218 || marker === 217) break;
        if (marker === 1 || (marker >= 208 && marker <= 215)) continue;
        const length = view.getUint16(position);
        if (length < 2 || position + length > bytes.length) throw new Error();
        if (
          [
            192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207,
          ].includes(marker)
        ) {
          if (length < 8) throw new Error();
          height = view.getUint16(position + 3);
          width = view.getUint16(position + 5);
          break;
        }
        position += length;
      }
    } else if (mimeType === 'image/webp') {
      const chunk = String.fromCharCode(...bytes.slice(12, 16));
      if (chunk === 'VP8X') {
        width =
          1 +
          view.getUint8(24) +
          view.getUint8(25) * 256 +
          view.getUint8(26) * 65536;
        height =
          1 +
          view.getUint8(27) +
          view.getUint8(28) * 256 +
          view.getUint8(29) * 65536;
      } else if (chunk === 'VP8L' && view.getUint8(20) === 47) {
        const packed = view.getUint32(21, true);
        width = 1 + (packed & 16383);
        height = 1 + ((packed >>> 14) & 16383);
      } else if (
        chunk === 'VP8 ' &&
        bytes[23] === 157 &&
        bytes[24] === 1 &&
        bytes[25] === 42
      ) {
        width = view.getUint16(26, true) & 16383;
        height = view.getUint16(28, true) & 16383;
      }
    }
    if (
      !width ||
      !height ||
      width > ASSISTED_LIMITS.dimension ||
      height > ASSISTED_LIMITS.dimension ||
      width * height > ASSISTED_LIMITS.pixels
    )
      throw new Error();
    return { width, height };
  } catch {
    throw new AssistedError('INVALID_IMAGE');
  }
}
