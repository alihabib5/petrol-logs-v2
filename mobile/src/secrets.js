/* Sign-in tokens: encrypted with a key the phone's Keystore holds (SafriPlugin.java), never in web storage or the record files.
   The app reads them like localStorage, so they are loaded once at start and every change is written through. */
export const isSecret = (k) => /^petrol-(acct$|token$|gtoken:|signup$)/.test(k);

export function createSecrets({ load, save, onError }) {
  let all = {}, queue = Promise.resolve();
  const put = (next) => { all = next; const json = JSON.stringify(all); queue = queue.then(() => save(json)).catch(onError); };
  return {
    async open() { try { all = JSON.parse(await load()) || {}; } catch (e) { onError(e); all = {}; } },      // unreadable: the person signs in again
    settled: () => queue,
    getItem: (k) => all[k] ?? null,
    setItem: (k, v) => put({ ...all, [k]: String(v) }),
    removeItem: (k) => { if (k in all) { const { [k]: _, ...rest } = all; put(rest); } },
  };
}
