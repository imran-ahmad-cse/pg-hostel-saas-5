import { Prisma } from '@prisma/client';

const TABLES = new Set(['Invoice', 'ElectricityBill', 'Tenant', 'Bed']);

// MySQL row lock (SELECT ... FOR UPDATE). Two simultaneous payments or refunds on the same record
// run one after the other instead of both reading the same balance.
export async function lockRow(tx: Prisma.TransactionClient, table: 'Invoice' | 'ElectricityBill' | 'Tenant' | 'Bed', id: string) {
  if (!TABLES.has(table)) throw new Error('bad table');
  await tx.$queryRawUnsafe(`SELECT id FROM \`${table}\` WHERE id = ? FOR UPDATE`, id);
}
