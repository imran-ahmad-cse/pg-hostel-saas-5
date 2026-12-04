import jwt from 'jsonwebtoken';
import { NextFunction, Request, Response } from 'express';
import { env } from '../lib/env';
import { prisma } from '../lib/prisma';
import { AppError, asyncHandler } from '../lib/http';

export type Role = 'SUPER_ADMIN' | 'OWNER' | 'MANAGER' | 'TENANT';
export interface AuthUser { id: string; name: string; email: string; role: Role; ownerId: string | null; permissions: string[] }

// Feature keys an owner can grant to a manager.
export const PERMISSIONS = ['tenants', 'rent', 'electricity', 'deposits', 'complaints', 'visitors', 'leave', 'food', 'staff', 'expenses', 'bookings', 'reports'] as const;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { user?: AuthUser }
  }
}

// Identity always comes from the signed cookie + database, never from request bodies.
export const authenticate = asyncHandler(async (req, _res, next) => {
  const token = req.cookies?.access_token;
  if (!token) throw new AppError(401, 'Please sign in');
  let payload: any;
  try { payload = jwt.verify(token, env.jwtAccessSecret); } catch { throw new AppError(401, 'Session expired'); }
  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user || user.status !== 'ACTIVE') throw new AppError(401, 'Account unavailable');
  req.user = {
    id: user.id, name: user.name, email: user.email, role: user.role as Role,
    ownerId: user.role === 'OWNER' ? user.id : user.ownerId,
    permissions: user.role === 'OWNER' ? [...PERMISSIONS] : (() => { try { return JSON.parse(user.permissions || '[]'); } catch { return []; } })(),
  };
  next();
});

export const requireRole = (...roles: Role[]) => (req: Request, _res: Response, next: NextFunction) =>
  roles.includes(req.user!.role) ? next() : next(new AppError(403, 'You do not have permission to do this'));

// Owners always pass. Managers need the feature switched on by their owner. Other roles are not affected here.
export function assertPerm(u: AuthUser, key: (typeof PERMISSIONS)[number]) {
  if (u.role === 'MANAGER' && !u.permissions.includes(key)) throw new AppError(403, `Your owner has not given you access to ${key}.`);
}
export const requirePerm = (key: (typeof PERMISSIONS)[number]) => (req: Request, _res: Response, next: NextFunction) => {
  try { assertPerm(req.user!, key); next(); } catch (e) { next(e); }
};
// Role check plus feature permission, usable as an array argument in routes.
export const staffWith = (key: (typeof PERMISSIONS)[number]) => [requireRole('OWNER', 'MANAGER'), requirePerm(key)];
