import { describe, expect, it } from 'vitest';
import crypto from 'crypto';
import { validateUpload } from '../src/lib/files';
import { summarize } from '../src/lib/deposit';
import { csvCell } from '../src/routes/reports';
import { verifyPaymentSignature } from '../src/lib/razorpay';
import { periodOf } from '../src/lib/http';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64');

describe('file validation', () => {
  it('accepts a real PNG', () => expect(validateUpload('image/png', PNG).length).toBeGreaterThan(0));
  it('rejects disallowed types', () => expect(() => validateUpload('text/html', PNG)).toThrow(/JPG, PNG or PDF/));
  it('rejects content that does not match the declared type', () => expect(() => validateUpload('image/png', Buffer.from('<script>alert(1)</script>').toString('base64'))).toThrow(/does not match/));
  it('rejects files over 5 MB', () => {
    const big = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(5 * 1024 * 1024)]).toString('base64');
    expect(() => validateUpload('application/pdf', big)).toThrow(/5 MB/);
  });
  it('rejects empty files', () => expect(() => validateUpload('image/png', '')).toThrow());
});

describe('deposit summary', () => {
  it('computes held balance from the ledger', () => {
    const s = summarize([{ type: 'COLLECTED', amountPaise: 1000 }, { type: 'DEDUCTION', amountPaise: 200 }, { type: 'REFUND', amountPaise: 300 }], 1000);
    expect(s.balancePaise).toBe(500);
  });
});

describe('exports', () => {
  it('neutralises spreadsheet formula injection', () => expect(csvCell('=HYPERLINK("x")')).toContain("'="));
  it('quotes commas', () => expect(csvCell('a,b')).toBe('"a,b"'));
  it('leaves numbers alone', () => expect(csvCell(-5)).toBe('-5'));
});

describe('payment signature', () => {
  const sig = (o: string, p: string) => crypto.createHmac('sha256', 'dummy_secret_for_signature_tests').update(`${o}|${p}`).digest('hex');
  it('accepts a valid signature', () => expect(verifyPaymentSignature('order_1', 'pay_1', sig('order_1', 'pay_1'))).toBe(true));
  it('rejects a forged signature', () => expect(verifyPaymentSignature('order_1', 'pay_1', sig('order_1', 'pay_2'))).toBe(false));
  it('rejects an empty signature', () => expect(verifyPaymentSignature('order_1', 'pay_1', '')).toBe(false));
});

describe('periods', () => {
  it('formats YYYY-MM', () => expect(periodOf(new Date('2030-02-10T00:00:00Z'))).toBe('2030-02'));
});
