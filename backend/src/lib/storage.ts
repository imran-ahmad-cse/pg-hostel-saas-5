import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { env, integrations } from './env';
import { AppError } from './http';

// Files are private. LOCAL: written outside any public/static folder. CLOUDINARY: uploaded as type=authenticated.
// Either way they are only ever served through an authorized API endpoint.
const dir = path.join(__dirname, '..', '..', env.isTest ? 'storage-test' : 'storage');

const sign = (params: Record<string, string>) =>
  crypto.createHash('sha1').update(Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&') + env.cloudinary.secret).digest('hex');

export async function saveFile(buf: Buffer, mime: string): Promise<{ storage: 'LOCAL' | 'CLOUDINARY'; ref: string }> {
  if (integrations.cloudinary()) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const public_id = 'pg/' + crypto.randomUUID();
    const params = { public_id, timestamp, type: 'authenticated' };
    const form = new FormData();
    form.append('file', new Blob([buf], { type: mime }), 'upload');
    Object.entries(params).forEach(([k, v]) => form.append(k, v));
    form.append('api_key', env.cloudinary.key);
    form.append('signature', sign(params));
    const res = await fetch(`https://api.cloudinary.com/v1_1/${env.cloudinary.cloud}/auto/upload`, { method: 'POST', body: form });
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new AppError(502, `Cloudinary upload failed: ${body?.error?.message || res.status}`);
    return { storage: 'CLOUDINARY', ref: JSON.stringify({ public_id: body.public_id, resource_type: body.resource_type, format: body.format }) };
  }
  fs.mkdirSync(dir, { recursive: true });
  const name = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, name), buf, { mode: 0o600 });
  return { storage: 'LOCAL', ref: name };
}

export async function readFile(storage: string, ref: string): Promise<Buffer> {
  if (storage === 'CLOUDINARY') {
    const r = JSON.parse(ref);
    const params = { format: r.format, public_id: r.public_id, timestamp: String(Math.floor(Date.now() / 1000)), type: 'authenticated' };
    const url = `https://api.cloudinary.com/v1_1/${env.cloudinary.cloud}/${r.resource_type}/download?` + new URLSearchParams({ ...params, api_key: env.cloudinary.key, signature: sign(params) });
    const res = await fetch(url);
    if (!res.ok) throw new AppError(502, 'Could not fetch the file from Cloudinary');
    return Buffer.from(await res.arrayBuffer());
  }
  const safe = path.basename(ref);
  const p = path.join(dir, safe);
  if (!fs.existsSync(p)) throw new AppError(404, 'File not found');
  return fs.readFileSync(p);
}
