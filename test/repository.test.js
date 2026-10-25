import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRepository } from '../extension/repository.js';
import { initialState, STORAGE_KEY } from '../extension/model.js';

function memoryStorage() {
  const data = {};
  let fail = false;
  return {
    data,
    set fail(value) { fail = value; },
    async get(key) { await new Promise(resolve => setTimeout(resolve, 2)); return structuredClone({ [key]: data[key] }); },
    async set(value) { if (fail) throw new Error('Storage quota exceeded'); Object.assign(data, structuredClone(value)); },
  };
}
const saveAction = index => ({ type: 'save', title: `Chat ${index}`, categoryId: 'emotional', url: `https://chatgpt.com/c/00000000-0000-4000-8000-${String(index).padStart(12, '0')}` });

test('missing storage gives a clean tracker without writing sample chats', async () => {
  const storage = memoryStorage();
  assert.deepEqual(await createRepository(storage).read(), initialState());
  assert.deepEqual(storage.data, {});
});

test('concurrent popup/dashboard actions are serialized without lost records', async () => {
  const repository = createRepository(memoryStorage());
  await Promise.all(Array.from({ length: 20 }, (_, index) => repository.dispatch(saveAction(index))));
  assert.equal((await repository.read()).chats.length, 20);
});

test('simultaneous duplicate saves persist only the first record and never write on a duplicate', async () => {
  const storage = memoryStorage(), repository = createRepository(storage);
  const results = await Promise.allSettled([
    repository.dispatch(saveAction(1)),
    repository.dispatch({ ...saveAction(1), title: 'Changed title', categoryId: 'development' }),
  ]);
  assert.equal(results[0].status, 'fulfilled');
  assert.equal(results[1].status, 'rejected');
  assert.equal(results[1].reason.code, 'CHAT_ALREADY_ADDED');
  assert.deepEqual(await repository.read(), results[0].value);
  const before = structuredClone(storage.data);
  storage.fail = true;
  await assert.rejects(repository.dispatch(saveAction(1)), { code: 'CHAT_ALREADY_ADDED' });
  assert.deepEqual(storage.data, before);
});

test('storage failure never reports success or changes data; next write still works', async () => {
  const storage = memoryStorage(), repository = createRepository(storage);
  await repository.dispatch(saveAction(1));
  const before = structuredClone(storage.data);
  storage.fail = true;
  await assert.rejects(repository.dispatch(saveAction(2)), /quota/);
  assert.deepEqual(storage.data, before);
  storage.fail = false;
  await repository.dispatch(saveAction(2));
  assert.equal((await repository.read()).chats.length, 2);
});

test('fresh worker reads persisted records, including archive and category changes', async () => {
  const storage = memoryStorage();
  const first = createRepository(storage);
  await first.dispatch(saveAction(1));
  const id = (await first.read()).chats[0].id;
  await first.dispatch({ type: 'archive', id });
  await first.dispatch({ type: 'renameCategory', id: 'emotional', name: 'Personal' });
  const restarted = createRepository(storage);
  assert.deepEqual(await restarted.read(), storage.data[STORAGE_KEY]);
  await restarted.dispatch({ type: 'restore', id });
  assert.equal((await restarted.read()).chats[0].archivedAt, null);
});

test('corrupt persisted data is not silently replaced', async () => {
  const storage = memoryStorage();
  storage.data[STORAGE_KEY] = { version: 999 };
  const repository = createRepository(storage);
  await assert.rejects(repository.read(), /unsupported/);
  await assert.rejects(repository.dispatch(saveAction(1)), /unsupported/);
  assert.deepEqual(storage.data[STORAGE_KEY], { version: 999 });
  await repository.dispatch({ type: 'replace', state: initialState() });
  assert.deepEqual(await repository.read(), initialState());
});

test('a fresh worker retains stars and concurrent category changes', async () => {
  const storage = memoryStorage(), repository = createRepository(storage);
  await repository.dispatch(saveAction(1));
  const chat = (await repository.read()).chats[0];
  await Promise.all([
    repository.dispatch({ type: 'setStarred', id: chat.id, starred: true }),
    repository.dispatch({ type: 'move', id: chat.id, categoryId: 'development' }),
  ]);
  const restored = (await createRepository(storage).read()).chats[0];
  assert.equal(restored.starred, true);
  assert.equal(restored.categoryId, 'development');
  assert.equal(restored.savedAt, chat.savedAt);
});
