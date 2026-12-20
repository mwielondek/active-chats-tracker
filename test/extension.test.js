import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { initialState } from '../extension/model.js';

const extensionOrigin = 'chrome-extension://active-chats-test/';
let importNumber = 0;
async function workerHarness() {
  const data = {};
  let listener, failWrites = false;
  globalThis.chrome = {
    runtime: { id: 'active-chats-test', getURL: path => extensionOrigin + path, onMessage: { addListener: callback => { listener = callback; } } },
    storage: { local: {
      async get(key) { return structuredClone({ [key]: data[key] }); },
      async set(value) { if (failWrites) throw new Error('Storage quota exceeded'); Object.assign(data, structuredClone(value)); },
    } },
  };
  await import(`../extension/background.js?harness=${++importNumber}`);
  const sender = { id: 'active-chats-test', url: `${extensionOrigin}popup.html` };
  return {
    data, listener, sender,
    set failWrites(value) { failWrites = value; },
    request(action) {
      return new Promise(resolve => {
        const keptOpen = listener({ channel: 'active-chats', ...(action ? { action } : {}) }, sender, resolve);
        assert.equal(keptOpen, true, 'worker keeps asynchronous response channel open');
      });
    },
  };
}

test('manifest requests only activeTab and storage, with no host or content-script access', async () => {
  const manifest = JSON.parse(await readFile(new URL('../extension/manifest.json', import.meta.url)));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['activeTab', 'storage']);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.content_scripts, undefined);
  assert.equal(manifest.externally_connectable, undefined);
  for (const file of [manifest.action.default_popup, manifest.options_page, manifest.background.service_worker]) await access(new URL(`../extension/${file}`, import.meta.url));
});

test('real background module authorizes own pages and sends persisted results to its client', async () => {
  const harness = await workerHarness();
  const initial = await harness.request();
  assert.equal(initial.ok, true);
  assert.deepEqual(initial.state, initialState());
  const action = { type: 'save', title: 'Captured chat', url: 'https://chatgpt.com/c/11111111-2222-4333-8444-555555555555', categoryId: 'emotional' };
  const reply = await harness.request(action);
  assert.equal(reply.ok, true);
  assert.equal(reply.state.chats.length, 1);
  let responded = false;
  assert.equal(harness.listener({ channel: 'active-chats' }, { ...harness.sender, url: 'https://chatgpt.com/' }, () => { responded = true; }), undefined);
  assert.equal(harness.listener({ channel: 'active-chats' }, { ...harness.sender, id: 'another-extension' }, () => { responded = true; }), undefined);
  assert.equal(responded, false);
});

test('background reports validation and write failures as errors, and remains usable afterwards', async () => {
  const harness = await workerHarness();
  let reply = await harness.request({ type: 'renameCategory', id: 'emotional', name: 'Development-oriented' });
  assert.equal(reply.ok, false);
  assert.match(reply.error, /unique/);
  harness.failWrites = true;
  reply = await harness.request({ type: 'addCategory', id: 'test', name: 'Learning' });
  assert.equal(reply.ok, false);
  assert.match(reply.error, /quota/);
  assert.deepEqual(harness.data, {});
  harness.failWrites = false;
  reply = await harness.request({ type: 'addCategory', id: 'test', name: 'Learning' });
  assert.equal(reply.ok, true);
  assert.equal(reply.state.categories.length, 3);
});

test('background preserves duplicate error codes and archived indication without modifying storage', async () => {
  const harness = await workerHarness();
  const action = { type: 'save', title: 'Original', url: 'https://chatgpt.com/c/11111111-2222-4333-8444-555555555555', categoryId: 'emotional' };
  const first = await harness.request(action);
  await harness.request({ type: 'archive', id: first.state.chats[0].id });
  const before = structuredClone(harness.data);
  const reply = await harness.request({ ...action, title: 'Changed', categoryId: 'development' });
  assert.equal(reply.ok, false);
  assert.equal(reply.code, 'CHAT_ALREADY_ADDED');
  assert.equal(reply.error, "This chat has already been added. It's in Archived.");
  assert.deepEqual(harness.data, before);
});

test('production client sends actions, propagates errors and reads only current-tab metadata', async () => {
  let reply = { ok: true, state: initialState() }, sent, query, created, listener;
  globalThis.chrome = {
    runtime: { id: 'active-chats-test', async sendMessage(message) { sent = message; return reply; }, getURL: path => extensionOrigin + path },
    tabs: { async query(value) { query = value; return [{ title: 'Chat title', url: 'https://chatgpt.com/' }]; }, async create(value) { created = value; } },
    storage: { onChanged: { addListener(value) { listener = value; }, removeListener(value) { assert.equal(value, listener); } } },
  };
  const { createClient } = await import(`../extension/client.js?harness=${++importNumber}`);
  const client = await createClient();
  assert.deepEqual(await client.read(), initialState());
  assert.equal(sent.channel, 'active-chats');
  const action = { type: 'archive', id: 'test' };
  await client.dispatch(action);
  assert.deepEqual(sent.action, action);
  await client.currentTab();
  assert.deepEqual(query, { active: true, currentWindow: true });
  await client.openTracker();
  assert.equal(created.url, `${extensionOrigin}index.html`);
  let updates = 0;
  const unsubscribe = client.subscribe(() => updates++);
  listener({ activeChatsTracker: {} }, 'local');
  listener({ other: {} }, 'local');
  listener({ activeChatsTracker: {} }, 'sync');
  assert.equal(updates, 1);
  unsubscribe();
  reply = { ok: false, error: 'Storage quota exceeded' };
  await assert.rejects(client.dispatch(action), /quota/);
  reply = { ok: false, code: 'CHAT_ALREADY_ADDED', error: 'This chat has already been added.' };
  await assert.rejects(client.dispatch(action), { code: 'CHAT_ALREADY_ADDED', message: reply.error });
  chrome.runtime.sendMessage = async () => { throw new Error('Disconnected'); };
  await assert.rejects(client.read(), /Reload the extension in your browser/);
});
