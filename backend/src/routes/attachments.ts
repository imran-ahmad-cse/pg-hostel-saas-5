import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError, asyncHandler, audit, parse } from '../lib/http';
import { assertPerm, authenticate } from '../middleware/auth';
import { assertProperty } from '../lib/scope';
import { safeName, validateUpload } from '../lib/files';
import { readFile, saveFile } from '../lib/storage';

// Property photos, complaint attachments and expense receipts. Same private storage and the same authorization as KYC.
const router = Router();
router.use(authenticate);

const LIMITS: Record<string, number> = { PROPERTY: 8, COMPLAINT: 4, EXPENSE: 3 };

async function resolve(req: any, kind: string, entityId: string): Promise<{ propertyId: string; canWrite: boolean }> {
  const u = req.user;
  if (kind === 'PROPERTY') {
    if (u.role !== 'OWNER' && u.role !== 'MANAGER') throw new AppError(403, 'Not allowed');
    await assertProperty(u, entityId);
    return { propertyId: entityId, canWrite: u.role === 'OWNER' };
  }
  if (kind === 'COMPLAINT') {
    const c = await prisma.complaint.findUnique({ where: { id: entityId }, include: { tenant: { select: { userId: true } } } });
    if (!c) throw new AppError(404, 'Not found');
    if (u.role === 'TENANT') { if (c.tenant.userId !== u.id) throw new AppError(404, 'Not found'); return { propertyId: c.propertyId, canWrite: c.status === 'OPEN' }; }
    if (u.role === 'OWNER' || u.role === 'MANAGER') { assertPerm(u, 'complaints'); await assertProperty(u, c.propertyId); return { propertyId: c.propertyId, canWrite: true }; }
    throw new AppError(403, 'Not allowed');
  }
  if (kind === 'EXPENSE') {
    if (u.role !== 'OWNER' && u.role !== 'MANAGER') throw new AppError(403, 'Not allowed');
    assertPerm(u, 'expenses');
    const e = await prisma.expense.findUnique({ where: { id: entityId } });
    if (!e) throw new AppError(404, 'Not found');
    await assertProperty(u, e.propertyId);
    return { propertyId: e.propertyId, canWrite: true };
  }
  throw new AppError(404, 'Unknown kind');
}

router.get('/:kind/:entityId', asyncHandler(async (req, res) => {
  const kind = req.params.kind.toUpperCase();
  await resolve(req, kind, req.params.entityId);
  const data = await prisma.attachment.findMany({ where: { kind, entityId: req.params.entityId }, orderBy: { createdAt: 'asc' }, select: { id: true, filename: true, mime: true, size: true, createdAt: true } });
  res.json({ data });
}));

router.post('/:kind/:entityId', asyncHandler(async (req, res) => {
  const kind = req.params.kind.toUpperCase();
  const b = parse(z.object({ filename: z.string().min(1).max(120), mime: z.string(), dataBase64: z.string().min(10) }), req.body);
  const r = await resolve(req, kind, req.params.entityId);
  if (!r.canWrite) throw new AppError(403, kind === 'COMPLAINT' ? 'Attachments can only be added while the complaint is open' : 'Only the owner can change property photos');
  if (kind === 'PROPERTY' && b.mime === 'application/pdf') throw new AppError(400, 'Property photos must be JPG or PNG');
  if ((await prisma.attachment.count({ where: { kind, entityId: req.params.entityId } })) >= LIMITS[kind]) throw new AppError(400, `You can attach at most ${LIMITS[kind]} files here`);
  const buf = validateUpload(b.mime, b.dataBase64);
  const f = await saveFile(buf, b.mime);
  const a = await prisma.attachment.create({ data: { kind, entityId: req.params.entityId, propertyId: r.propertyId, filename: safeName(b.filename), mime: b.mime, size: buf.length, storage: f.storage, ref: f.ref, uploadedById: req.user!.id } });
  await audit(prisma, req.user!.id, 'UPLOAD_ATTACHMENT', 'Attachment', a.id, { kind });
  res.status(201).json({ data: { id: a.id } });
}));

router.get('/file/:id', asyncHandler(async (req, res) => {
  const a = await prisma.attachment.findUnique({ where: { id: req.params.id } });
  if (!a) throw new AppError(404, 'File not found');
  await resolve(req, a.kind, a.entityId);
  res.setHeader('Content-Type', a.mime); res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `inline; filename="${a.filename}"`);
  res.send(await readFile(a.storage, a.ref));
}));

router.delete('/file/:id', asyncHandler(async (req, res) => {
  const a = await prisma.attachment.findUnique({ where: { id: req.params.id } });
  if (!a) throw new AppError(404, 'File not found');
  const r = await resolve(req, a.kind, a.entityId);
  if (!r.canWrite) throw new AppError(403, 'You cannot remove this file now');
  await prisma.attachment.delete({ where: { id: a.id } });
  await audit(prisma, req.user!.id, 'DELETE_ATTACHMENT', 'Attachment', a.id);
  res.json({ data: { id: a.id } });
}));

export default router;
