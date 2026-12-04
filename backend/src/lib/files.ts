import { AppError } from './http';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED: Record<string, (b: Buffer) => boolean> = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'application/pdf': (b) => b.subarray(0, 5).toString('latin1') === '%PDF-',
};

// Validates declared type, size AND the real file signature (not just the extension the client claims).
export function validateUpload(mime: string, base64: string): Buffer {
  if (!ALLOWED[mime]) throw new AppError(400, 'Only JPG, PNG or PDF files are allowed');
  const buf = Buffer.from(base64, 'base64');
  if (buf.length === 0) throw new AppError(400, 'The file is empty');
  if (buf.length > MAX_UPLOAD_BYTES) throw new AppError(400, 'The file is larger than 5 MB');
  if (!ALLOWED[mime](buf)) throw new AppError(400, 'The file content does not match its type');
  return buf;
}

export const safeName = (n: string) => n.replace(/[^\w.\- ]/g, '_').slice(0, 100);
