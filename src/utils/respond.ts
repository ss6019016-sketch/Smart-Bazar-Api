import type { Response } from 'express';
import { type CsvColumn, toCsv } from './csv.js';
import { todayKey } from './dates.js';

/** Sends rows as a CSV download named `<name>-<YYYY-MM-DD>.csv`. */
export function sendCsv<T>(res: Response, name: string, rows: T[], columns: CsvColumn<T>[]): void {
  res.status(200).type('text/csv; charset=utf-8').attachment(`${name}-${todayKey()}.csv`).send(toCsv(rows, columns));
}
