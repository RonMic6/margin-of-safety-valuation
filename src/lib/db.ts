import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { CompanyData, CompanyRecord } from './types';

// מסד נתונים מקומי בקובץ אחד. כל חברה נשמרת כמסמך JSON.
let db: DatabaseSync | null = null;

function open(): DatabaseSync {
  if (db) return db;
  const dir = path.join(process.cwd(), 'data');
  mkdirSync(dir, { recursive: true });
  db = new DatabaseSync(path.join(dir, 'app.db'));
  db.exec(`CREATE TABLE IF NOT EXISTS companies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    data TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  return db;
}

type Row = { id: number; data: string; updated_at: string };
const toRecord = (r: Row): CompanyRecord => ({ id: r.id, data: JSON.parse(r.data), updatedAt: r.updated_at });

export function listCompanies(): CompanyRecord[] {
  const rows = open().prepare('SELECT id, data, updated_at FROM companies ORDER BY id').all() as unknown as Row[];
  return rows.map(toRecord);
}

export function getCompany(id: number): CompanyRecord | null {
  const row = open().prepare('SELECT id, data, updated_at FROM companies WHERE id = ?').get(id) as unknown as Row | undefined;
  return row ? toRecord(row) : null;
}

export function createCompany(data: CompanyData): number {
  const r = open()
    .prepare('INSERT INTO companies (data, updated_at) VALUES (?, ?)')
    .run(JSON.stringify(data), new Date().toISOString());
  return Number(r.lastInsertRowid);
}

function write(id: number, data: CompanyData): boolean {
  const r = open()
    .prepare('UPDATE companies SET data = ?, updated_at = ? WHERE id = ?')
    .run(JSON.stringify(data), new Date().toISOString(), id);
  return Number(r.changes) > 0;
}

/**
 * שמירת המודל מהדפדפן. תיבת הממצאים, הארכיון והקבצים שהועלו מנוהלים בשרת,
 * ולכן נשמרים מהמסד ולא ממה שהדפדפן שלח: כך שמירה אוטומטית לא דורסת ממצא שהגיע בינתיים.
 */
export function updateCompany(id: number, data: CompanyData): boolean {
  const current = getCompany(id);
  if (!current) return false;
  const { inbox, archive, uploads, filingNotes, managementCase, analysis, snapshots, sector, held, adrRatio, myCase, refreshedAt, requests, managementHistory, dealModel, dealHistory, opusValuation, opusValuationHistory, myProb, myEdits } = current.data;
  return write(id, { ...data, inbox, archive, uploads, filingNotes, managementCase, analysis, snapshots, sector, held, adrRatio, myCase, refreshedAt, requests, managementHistory, dealModel, dealHistory, opusValuation, opusValuationHistory, myProb, myEdits });
}

/** עדכון אטומי של חברה בצד השרת. מחזיר את הנתונים החדשים, או null אם החברה לא קיימת. */
export function mutateCompany(id: number, fn: (data: CompanyData) => CompanyData): CompanyData | null {
  const current = getCompany(id);
  if (!current) return null;
  const next = fn(current.data);
  write(id, next);
  return next;
}

export function uploadsDir(id: number): string {
  return path.join(process.cwd(), 'data', 'uploads', String(id));
}

export function deleteCompany(id: number): boolean {
  return Number(open().prepare('DELETE FROM companies WHERE id = ?').run(id).changes) > 0;
}

/** הגדרות כלליות של האתר, שחלות על כל החברות (למשל cap rate אחיד לצנרת). מפתח וערך JSON. */
function settingsTable(): DatabaseSync {
  const d = open();
  d.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  return d;
}

export function getSettings(): Record<string, unknown> {
  const rows = settingsTable().prepare('SELECT key, value FROM settings').all() as unknown as { key: string; value: string }[];
  return Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value)]));
}

export function setSetting(key: string, value: unknown): void {
  if (value == null) settingsTable().prepare('DELETE FROM settings WHERE key = ?').run(key);
  else settingsTable().prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
}
