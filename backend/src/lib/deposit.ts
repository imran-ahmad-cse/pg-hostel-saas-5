export function summarize(txs: { type: string; amountPaise: number }[], agreedPaise: number) {
  const sum = (t: string) => txs.filter((x) => x.type === t).reduce((s, x) => s + x.amountPaise, 0);
  const collected = sum('COLLECTED'), deductions = sum('DEDUCTION'), refunded = sum('REFUND');
  return { agreedPaise, collectedPaise: collected, deductionsPaise: deductions, refundedPaise: refunded, balancePaise: collected - deductions - refunded };
}
