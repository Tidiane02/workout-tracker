// One-time upgrade of the data on this device to Version 2 (V2 spec §6.1).
//  1. Save a full Version 1 copy inside the app (Settings → Data safety can download or restore it).
//  2. Move the data to the new shape in ONE transaction. If anything fails, IndexedDB rolls the
//     whole transaction back: the old data stays exactly as it was, and the app keeps working on it.
import { DATA_TABLES, db, getMeta } from '../db';
import { exportBackup, V1_COPY } from './backup';
import { DATA_VERSION, migrateV1ToV2, type Tables } from './migrate';

export async function runUpgrade(): Promise<{ upgraded: boolean; notes: string[] }> {
  if (((await getMeta('dataVersion')) ?? 1) >= DATA_VERSION) return { upgraded: false, notes: [] };

  const copy = await exportBackup();
  await db.snapshots.put({ id: V1_COPY, label: 'Version 1 copy (before the upgrade)', createdAt: new Date().toISOString(), backup: copy });

  let notes: string[] = [];
  let upgraded = false;
  await db.transaction('rw', DATA_TABLES.map((t) => db.table(t)), async () => {
    const v = (await db.meta.get('dataVersion'))?.value as number | undefined;
    if ((v ?? 1) >= DATA_VERSION) return; // already done (e.g. in another tab)
    const tables: Tables = {};
    for (const t of DATA_TABLES) tables[t] = await db.table(t).toArray();
    const result = migrateV1ToV2(tables);
    for (const t of DATA_TABLES) {
      await db.table(t).clear();
      const rows = result.tables[t];
      if (rows?.length) await db.table(t).bulkPut(rows);
    }
    notes = result.notes;
    upgraded = true;
  });
  return { upgraded, notes };
}
