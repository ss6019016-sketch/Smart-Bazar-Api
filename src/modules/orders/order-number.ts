import { randomInt } from 'node:crypto';
import type { Tx } from '../../prisma/client.js';
import { fail } from '../../utils/http-error.js';

/** SB-YYMMDD-XXXX with a random 4-digit part (not a counter, so it does not reveal sales volume). */
export function createOrderNumber(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const stamp = `${String(date.getFullYear()).slice(2)}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  return `SB-${stamp}-${randomInt(1000, 10000)}`;
}

export async function uniqueOrderNumber(tx: Tx, date: Date): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const number = createOrderNumber(date);
    if (!(await tx.order.findUnique({ where: { orderNumber: number }, select: { id: true } }))) {
      return number;
    }
  }
  return fail(503, 'Too many orders today. Please try again in a minute.');
}
