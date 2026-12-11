import { ALL_TABLES, db } from '../db';
import { toISODate } from '../util';

export const BACKUP_FORMAT = 'workout-tracker-backup';

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: 1;
  exportedAt: string;
  tables: Record<(typeof ALL_TABLES)[number], unknown[]>;
}

export async function exportBackup(): Promise<Backup> {
  const tables = {} as Backup['tables'];
  await db.transaction('r', ALL_TABLES.map((t) => db.table(t)), async () => {
    for (const t of ALL_TABLES) tables[t] = await db.table(t).toArray();
  });
  return { format: BACKUP_FORMAT, version: 1, exportedAt: new Date().toISOString(), tables };
}

export function backupFileName(): string {
  return `workout-backup-${toISODate()}.json`;
}

/** Downloads (or shares, on iPhone) the backup file. */
export async function downloadBackup(): Promise<void> {
  const data = await exportBackup();
  const json = JSON.stringify(data, null, 2);
  const name = backupFileName();
  const file = new File([json], name, { type: 'application/json' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] }) && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
    try {
      await nav.share({ files: [file], title: name });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  const b = data as Partial<Backup>;
  if (!b || b.format !== BACKUP_FORMAT || typeof b.tables !== 'object' || !b.tables) {
    throw new Error('This file is not a Workout Tracker backup.');
  }
  for (const t of ['exercises', 'templates', 'sessions', 'meta'] as const) {
    if (!Array.isArray(b.tables[t])) throw new Error(`Backup is missing the "${t}" table.`);
  }
  return b as Backup;
}

/** Replaces ALL data with the backup's contents. */
export async function restoreBackup(b: Backup): Promise<void> {
  await db.transaction('rw', ALL_TABLES.map((t) => db.table(t)), async () => {
    for (const t of ALL_TABLES) {
      await db.table(t).clear();
      const rows = b.tables[t];
      if (Array.isArray(rows) && rows.length) await db.table(t).bulkPut(rows);
    }
  });
}
