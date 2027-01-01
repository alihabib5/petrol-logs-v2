/* Phones may clear web storage when space is low, so every change is also written to a file, in two files used in turn: a crash while
   writing never damages both. Sign-in tokens never come here (see secrets.js): after a loss the person signs in again and finds their records. */
import { isSecret } from "./secrets.js";

const MARK = "petrol-vault-seq", SLOTS = ["safri-a.json", "safri-b.json"];
const isRecord = (k) => /^(petrol|safri)-/.test(k) && k !== MARK && !isSecret(k);

export function createVault({ storage, read, write, onError, delay = 300 }) {
  let seq = 0, timer = null, both = false, queue = Promise.resolve();
  const snapshot = () => Object.fromEntries(Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(isRecord).map((k) => [k, storage.getItem(k)]));
  const load = async (slot) => {
    try { const v = JSON.parse(await read(slot)); return v?.seq > 0 && v.data ? v : null; } catch { return null; }   // missing or half-written: use the other one
  };
  const save = async () => {
    const times = both ? 2 : 1;                                     // something was deleted: it must leave the older file too
    both = false;
    for (let i = 0; i < times; i++) {
      const next = seq + 1;
      await write(SLOTS[next % 2], JSON.stringify({ seq: next, data: snapshot() }));
      seq = next;
      storage.setItem(MARK, String(next));
    }
  };
  const flush = () => { clearTimeout(timer); queue = queue.then(save).catch(onError); return queue; };
  return {
    flush,
    touch(key, removed = false) { if (!isRecord(key)) return; both ||= removed; clearTimeout(timer); timer = setTimeout(flush, delay); },
    /* before the app starts: true when records were put back */
    async restore() {
      const newest = (await Promise.all(SLOTS.map(load))).filter(Boolean).sort((a, b) => b.seq - a.seq)[0];
      if (!newest) return false;
      seq = newest.seq;
      if (storage.getItem(MARK)) return false;                      // web storage is intact, so it is the newest
      Object.entries(newest.data).forEach(([k, v]) => storage.setItem(k, v));
      storage.setItem(MARK, String(seq));
      return true;
    },
  };
}
