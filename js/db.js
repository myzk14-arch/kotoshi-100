// スマホの中（IndexedDB）への保存
const NAME = 'kotoshi100';
const STORE = 'kv';
const KEY = 'state';
let opening = null;

function open() {
  opening ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => {
      // iPhoneでは裏に回っている間に接続が切れることがある。次回は開き直す
      req.result.onclose = () => { opening = null; };
      resolve(req.result);
    };
    req.onerror = () => { opening = null; reject(req.error); };
  });
  return opening;
}

async function run(mode, work) {
  const attempt = async () => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  };
  try {
    return await attempt();
  } catch {
    opening = null;
    return attempt();
  }
}

export const loadState = () => run('readonly', (s) => s.get(KEY));
export const saveState = (state) => run('readwrite', (s) => s.put(state, KEY));
