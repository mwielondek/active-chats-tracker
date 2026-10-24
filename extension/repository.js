import { initialState, mutate, STORAGE_KEY, validateState } from './model.js';

// One writer prevents popup/dashboard saves from overwriting each other.
// Always reread persisted state: the browser can stop and restart the worker.
export function createRepository(storage) {
  let queue = Promise.resolve();
  const read = async () => {
    const result = await storage.get(STORAGE_KEY);
    return result[STORAGE_KEY] === undefined ? initialState() : validateState(result[STORAGE_KEY]);
  };
  function dispatch(action) {
    const task = queue.then(async () => {
      // A validated, explicitly confirmed backup can recover corrupt local data.
      const next = action?.type === 'replace' ? validateState(action.state) : mutate(await read(), action);
      await storage.set({ [STORAGE_KEY]: next });
      return next;
    });
    queue = task.catch(() => {});
    return task;
  }
  return { read: () => queue.then(read), dispatch };
}
