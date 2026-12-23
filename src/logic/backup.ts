// Backup files and in-app copies (V2 spec §6.1).
// Export writes the shape the data is in now (version 2 after the upgrade). Import accepts
// version 1 (upgraded on the way in) and version 2. Before any import replaces the data, the
// current data is kept as an in-app copy so the import can be undone from Settings.
import { DATA_TABLES, db, getMeta } from '../db';
import type { Snapshot } from '../types';
import { toISODate } from '../util';
import { DATA_VERSION, migrateV1ToV2, type Tables } from './migrate';
import { ensureBodyDefaults } from './bodyData';

export const BACKUP_FORMAT = 'workout-tracker-backup';
/** Tables in a Version 1 backup. */
export const V1_TABLES = ['exercises', 'templates', 'sessions', 'meta', 'profile', 'readiness'] as const;

export const V1_COPY = 'v1-before-upgrade';
export const BEFORE_IMPORT = 'before-import';

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number; // 1 or 2
  exportedAt: string;
  tables: Tables;
}

/** Everything in the data tables, in the shape it is stored now. */
export async function exportBackup(): Promise<Backup> {
  const version = (await getMeta('dataVersion')) ?? 1;
  const names: readonly string[] = version >= 2 ? DATA_TABLES : V1_TABLES;
  const tables: Tables = {};
  await db.transaction('r', names.map((t) => db.table(t)), async () => {
    for (const t of names) tables[t] = await db.table(t).toArray();
  });
  return { format: BACKUP_FORMAT, version, exportedAt: new Date().toISOString(), tables };
}

export function backupFileName(b?: Backup): string {
  const day = b ? b.exportedAt.slice(0, 10) : toISODate();
  return b && b.version < 2 ? `workout-backup-v1-${day}.json` : `workout-backup-${day}.json`;
}

/** Downloads (or shares, on iPhone) a backup file: the current data, or a saved copy. */
export async function downloadBackup(backup?: Backup): Promise<void> {
  const data = backup ?? (await exportBackup());
  const json = JSON.stringify(data, null, 2);
  const name = backupFileName(backup);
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

/** Checks a backup file. Version 1 and 2 are accepted; a missing version means 1. */
export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  return checkBackup(data);
}

export function checkBackup(data: unknown): Backup {
  const b = data as Partial<Backup>;
  if (!b || b.format !== BACKUP_FORMAT || typeof b.tables !== 'object' || !b.tables) {
    throw new Error('This file is not a Workout Tracker backup.');
  }
  const version = b.version ?? 1;
  if (version !== 1 && version !== 2) {
    throw new Error(
      version > DATA_VERSION
        ? `This backup is from a newer version of the app (version ${version}). Update the app, then import it again.`
        : `Unknown backup version: ${String(version)}.`,
    );
  }
  for (const t of ['exercises', 'templates', 'sessions', 'meta'] as const) {
    if (!Array.isArray(b.tables[t])) throw new Error(`Backup is missing the "${t}" table.`);
  }
  return { ...(b as Backup), version };
}

/** The tables to store for a backup: Version 1 is upgraded first (pure, so a bad file fails here). */
function tablesFor(b: Backup): { tables: Tables; notes: string[] } {
  if (b.version < 2) return migrateV1ToV2(b.tables);
  const meta = (b.tables.meta as { key: string; value: unknown }[]).filter((m) => m.key !== 'dataVersion');
  meta.push({ key: 'dataVersion', value: DATA_VERSION });
  return { tables: { ...b.tables, meta }, notes: [] };
}

/**
 * Replaces all data with the backup's contents, in one transaction. The data it replaces is kept
 * first as the "before import" copy (in the same transaction: if anything fails, nothing changes).
 */
export async function importBackup(b: Backup): Promise<{ notes: string[] }> {
  const { tables, notes } = tablesFor(b);
  const current = await exportBackup();
  await db.transaction('rw', [...DATA_TABLES.map((t) => db.table(t)), db.snapshots], async () => {
    await db.snapshots.put({ id: BEFORE_IMPORT, label: 'Data before the last import', createdAt: new Date().toISOString(), backup: current });
    for (const t of DATA_TABLES) {
      await db.table(t).clear();
      const rows = tables[t];
      if (Array.isArray(rows) && rows.length) await db.table(t).bulkPut(rows);
    }
  });
  await ensureBodyDefaults();
  return { notes };
}

export async function getSnapshot(id: string): Promise<(Snapshot & { backup: Backup }) | undefined> {
  const s = await db.snapshots.get(id);
  return s ? { ...s, backup: s.backup as Backup } : undefined;
}

/** Puts a saved copy back (it becomes the current data; the data it replaces is kept as "before import"). */
export async function restoreSnapshot(id: string): Promise<{ notes: string[] }> {
  const s = await getSnapshot(id);
  if (!s) throw new Error('That copy is no longer saved.');
  return importBackup(checkBackup(s.backup));
}
