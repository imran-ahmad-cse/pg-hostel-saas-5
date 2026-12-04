import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { AppError, asyncHandler, audit, parse } from '../lib/http';
import { assertPerm, authenticate, requireRole } from '../middleware/auth';
import { assertProperty } from '../lib/scope';
import { assertFeature } from '../lib/plan';
import { safeName, validateUpload } from '../lib/files';
import { readFile, saveFile } from '../lib/storage';

// Private KYC documents. Every read and write is authorized against the tenant's property (or the tenant themself).
const router = Router();
router.use(authenticate);

async function loadTenant(req: any, tenantId: string) {
  const u = req.user;
  const t = await prisma.tenant.findUnique({ where: { id: tenantId }, include: { property: { select: { ownerId: true } } } });
  if (!t) throw new AppError(404, 'Tenant not found');
  if (u.role === 'TENANT') { if (t.userId !== u.id) throw new AppError(404, 'Tenant not found'); }
  else if (u.role === 'OWNER' || u.role === 'MANAGER') { assertPerm(u, 'tenants'); await assertProperty(u, t.propertyId); }
  else throw new AppError(403, 'Not allowed');
  return t;
}

router.get('/tenant/:tenantId', asyncHandler(async (req, res) => {
  const t = await loadTenant(req, req.params.tenantId);
  const docs = await prisma.tenantDocument.findMany({ where: { tenantId: t.id }, orderBy: { createdAt: 'desc' }, select: { id: true, docType: true, filename: true, mime: true, size: true, createdAt: true } });
  res.json({ data: docs });
}));

router.post('/tenant/:tenantId', asyncHandler(async (req, res) => {
  const b = parse(z.object({ docType: z.enum(['AADHAAR', 'PAN', 'PASSPORT', 'DRIVING_LICENSE', 'PHOTO', 'AGREEMENT', 'OTHER']), filename: z.string().min(1).max(120), mime: z.string(), dataBase64: z.string().min(10) }), req.body);
  const t = await loadTenant(req, req.params.tenantId);
  await assertFeature(t.property.ownerId, 'kyc');
  const buf = validateUpload(b.mime, b.dataBase64);
  const f = await saveFile(buf, b.mime);
  const d = await prisma.tenantDocument.create({ data: { tenantId: t.id, docType: b.docType, filename: safeName(b.filename), mime: b.mime, size: buf.length, storage: f.storage, ref: f.ref, uploadedById: req.user!.id } });
  await audit(prisma, req.user!.id, 'UPLOAD_DOCUMENT', 'TenantDocument', d.id, { tenantId: t.id, docType: b.docType });
  res.status(201).json({ data: { id: d.id } });
}));

router.get('/file/:id', asyncHandler(async (req, res) => {
  const d = await prisma.tenantDocument.findUnique({ where: { id: req.params.id } });
  if (!d) throw new AppError(404, 'Document not found');
  await loadTenant(req, d.tenantId); // same authorization as listing
  await audit(prisma, req.user!.id, 'VIEW_DOCUMENT', 'TenantDocument', d.id);
  res.setHeader('Content-Type', d.mime);
  res.setHeader('Content-Disposition', `inline; filename="${d.filename}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(await readFile(d.storage, d.ref));
}));

router.delete('/file/:id', requireRole('OWNER', 'MANAGER'), asyncHandler(async (req, res) => {
  const d = await prisma.tenantDocument.findUnique({ where: { id: req.params.id } });
  if (!d) throw new AppError(404, 'Document not found');
  await loadTenant(req, d.tenantId);
  await prisma.tenantDocument.delete({ where: { id: d.id } });
  await audit(prisma, req.user!.id, 'DELETE_DOCUMENT', 'TenantDocument', d.id);
  res.json({ data: { id: d.id } });
}));

export default router;
