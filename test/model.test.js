import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chatAge, cleanTitle, conversationFromURL, initialState, makeBackup, MAX_BACKUP_BYTES, mutate, parseBackup, sortedChats, validateState } from '../extension/model.js';

const id = '01234567-89ab-4cde-8fab-0123456789ab';
const url = `https://chatgpt.com/c/${id}`;
const savedAt = '2026-10-20T09:30:00.000Z';
const save = (state = initialState(), changes = {}) => mutate(state, { type: 'save', url, title: 'A thought to return to', categoryId: 'emotional', ...changes }, savedAt);

test('accepts personal, project, custom-GPT and legacy conversation links; strips query/hash', () => {
  for (const prefix of ['', '/g/g-p-123456-project', '/g/g-p-123456-project/project', '/g/g-1234-custom-gpt']) {
    assert.deepEqual(conversationFromURL(`https://chatgpt.com${prefix}/c/${id.toUpperCase()}/?model=x#section`), { id, url: `https://chatgpt.com${prefix}/c/${id}` });
  }
  assert.equal(conversationFromURL(`https://chat.openai.com/c/${id}`).url, url);
});

test('rejects untrusted hosts, credentials, non-HTTPS, shared links and incomplete chats', () => {
  for (const candidate of ['not a URL', `https://chatgpt.com.evil.test/c/${id}`, `http://chatgpt.com/c/${id}`, `https://user:pass@chatgpt.com/c/${id}`, `https://chatgpt.com:444/c/${id}`, `javascript:alert(1)`, 'https://chatgpt.com/', 'https://chatgpt.com/?temporary-chat=true', `https://chatgpt.com/share/${id}`, 'https://chatgpt.com/g/g-p-123/project', 'https://chatgpt.com/c/not-an-id']) assert.throws(() => conversationFromURL(candidate));
});

test('normalizes titles without changing ordinary text', () => {
  assert.equal(cleanTitle(' A useful question - ChatGPT '), 'A useful question');
  assert.equal(cleanTitle('How ChatGPT works'), 'How ChatGPT works');
  assert.equal(cleanTitle(null), 'ChatGPT conversation');
});

test('duplicate active and archived chats are refused without changing any original fields', () => {
  const original = save();
  for (const state of [original, mutate(original, { type: 'archive', id }, '2026-10-21T09:30:00.000Z')]) {
    const before = structuredClone(state);
    assert.throws(() => mutate(state, { type: 'save', url: `https://chatgpt.com/g/g-test/c/${id}`, title: 'New title', categoryId: 'development' }, '2026-10-24T09:30:00.000Z'), error => {
      assert.equal(error.code, 'CHAT_ALREADY_ADDED');
      assert.equal(error.message, `This chat has already been added.${state.chats[0].archivedAt ? " It's in Archived." : ''}`);
      return true;
    });
    assert.deepEqual(state, before);
  }
});

test('archive, restore and moving keep original save date and URL intact', () => {
  let state = save();
  state = mutate(state, { type: 'archive', id });
  assert.equal(sortedChats(state.chats).length, 0);
  assert.equal(sortedChats(state.chats, true).length, 1);
  state = mutate(state, { type: 'move', id, categoryId: 'development' });
  state = mutate(state, { type: 'restore', id });
  assert.equal(state.chats[0].savedAt, savedAt);
  assert.equal(state.chats[0].url, url);
  assert.equal(state.chats[0].archivedAt, null);
});

test('category management refuses duplicates, missing categories, deletion with archived chats, and final category deletion', () => {
  let state = save();
  assert.throws(() => mutate(initialState(), { type: 'save', url, categoryId: 'missing' }), /no longer exists/);
  assert.throws(() => mutate(state, { type: 'renameCategory', id: 'development', name: 'emotional exploration' }), /unique/);
  assert.throws(() => mutate(state, { type: 'addCategory', id: 'new', name: ' ' }), /Category name/);
  state = mutate(state, { type: 'archive', id });
  assert.throws(() => mutate(state, { type: 'deleteCategory', id: 'emotional' }), /active and archived/);
  state = mutate(state, { type: 'deleteCategory', id: 'development' });
  assert.throws(() => mutate(state, { type: 'deleteCategory', id: 'emotional' }), /at least one/);
  state = mutate(state, { type: 'addCategory', id: 'new', name: '  Learning  ' });
  assert.equal(state.categories.at(-1).name, 'Learning');
});

test('backup export/import round trip retains active and archived chats', () => {
  let state = save();
  state = save(state, { url: 'https://chatgpt.com/c/11111111-2222-4333-8444-555555555555', categoryId: 'development' });
  state = mutate(state, { type: 'archive', id });
  const restored = parseBackup(JSON.stringify(makeBackup(state)));
  assert.deepEqual(restored, state);
  assert.deepEqual(mutate(initialState(), { type: 'replace', state: restored }), state);
});

test('invalid, oversized, duplicate and dangling backup data is refused without changing current state', () => {
  const state = save();
  const original = structuredClone(state);
  for (const raw of ['{}', '{broken', 'x'.repeat(MAX_BACKUP_BYTES + 1), JSON.stringify({ format: 'other', state })]) assert.throws(() => parseBackup(raw));
  const invalidCases = [
    { ...state, version: 2 },
    { ...state, categories: [] },
    { ...state, chats: [state.chats[0], state.chats[0]] },
    { ...state, chats: [{ ...state.chats[0], categoryId: 'missing' }] },
    { ...state, chats: [{ ...state.chats[0], url: 'javascript:alert(1)' }] },
    { ...state, chats: [{ ...state.chats[0], savedAt: 'yesterday' }] },
  ];
  for (const invalid of invalidCases) assert.throws(() => validateState(invalid));
  assert.deepEqual(state, original);
});

test('validation strips extra imported fields but treats title markup as plain text', () => {
  const state = save(initialState(), { title: '<img src=x onerror=alert(1)>' });
  state.token = 'do not keep';
  state.chats[0].messages = ['not part of the tracker'];
  const validated = validateState(state);
  assert.equal(validated.token, undefined);
  assert.equal(validated.chats[0].messages, undefined);
  assert.equal(validated.chats[0].title, '<img src=x onerror=alert(1)>');
});

test('sorts active chats oldest first and archived chats by most recent completion', () => {
  let state = save();
  state = mutate(state, { type: 'save', url: 'https://chatgpt.com/c/11111111-2222-4333-8444-555555555555', title: 'Newer', categoryId: 'emotional' }, '2026-10-24T09:30:00.000Z');
  assert.equal(sortedChats(state.chats)[0].id, id);
  state = mutate(state, { type: 'archive', id: state.chats[1].id }, '2026-10-24T10:00:00.000Z');
  state = mutate(state, { type: 'archive', id }, '2026-10-24T11:00:00.000Z');
  assert.equal(sortedChats(state.chats, true)[0].id, id);
});

test('age labels use local calendar days, become amber at five days and clamp future dates', () => {
  const added = new Date(2026, 9, 20, 23, 59).toISOString();
  assert.deepEqual(chatAge(added, new Date(2026, 9, 20, 23, 59).getTime()), { days: 0, label: 'Today', description: 'Added today', stale: false });
  assert.equal(chatAge(added, new Date(2026, 9, 21, 0, 1).getTime()).label, 'Yesterday');
  assert.equal(chatAge(added, new Date(2026, 9, 22, 0, 0).getTime()).label, '2d');
  assert.equal(chatAge(added, new Date(2026, 9, 23, 0, 0).getTime()).label, '3d');
  assert.equal(chatAge(added, new Date(2026, 9, 24, 23, 59).getTime()).stale, false);
  assert.equal(chatAge(added, new Date(2026, 9, 25, 0, 0).getTime()).stale, true);
  assert.equal(chatAge(added, new Date(2026, 9, 19, 12, 0).getTime()).label, 'Today');
});

for (const timezone of ['Europe/Madrid', 'America/New_York']) {
  test(`calendar days survive spring/fall daylight-saving changes in ${timezone}`, () => {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
      import assert from 'node:assert/strict';
      import { chatAge } from ${JSON.stringify(new URL('../extension/model.js', import.meta.url).href)};
      const local = (month, day, hour = 0) => new Date(2026, month - 1, day, hour);
      const transitions = ${JSON.stringify(timezone === 'Europe/Madrid' ? [[3, 29], [10, 25]] : [[3, 8], [11, 1]])};
      for (const [month, day] of transitions) {
        const added = local(month, day).toISOString();
        assert.equal(chatAge(added, local(month, day + 1).getTime()).label, 'Yesterday');
        assert.equal(chatAge(added, local(month, day + 2).getTime()).label, '2d');
        assert.equal(chatAge(local(month, day - 4, 23).toISOString(), local(month, day + 1).getTime()).stale, true);
      }
      // Local midnight can differ from UTC midnight in either direction.
      const late = new Date(2026, 9, 24, 23, 59).toISOString();
      assert.equal(chatAge(late, new Date(2026, 9, 25, 0, 1).getTime()).label, 'Yesterday');
    `], { env: { ...process.env, TZ: timezone }, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  });
}

test('stars sort first, dates sort oldest first within each group, and IDs break ties', () => {
  const base = save().chats[0];
  const chats = [
    { ...base, id: 'b', savedAt: '2026-10-22T09:00:00.000Z', starred: true },
    { ...base, id: 'd', savedAt: '2026-10-20T09:00:00.000Z', starred: false },
    { ...base, id: 'a', savedAt: '2026-10-22T09:00:00.000Z', starred: true },
    { ...base, id: 'c', savedAt: '2026-10-21T09:00:00.000Z', starred: true },
    { ...base, id: 'e', savedAt: '2026-10-23T09:00:00.000Z', starred: false },
  ];
  assert.deepEqual(sortedChats(chats).map(chat => chat.id), ['c', 'a', 'b', 'd', 'e']);
  assert.equal(chats[0].id, 'b', 'sorting does not mutate the source');
});

test('starring persists across move, archive, restore and backup without changing the added date', () => {
  let state = save();
  assert.equal(state.chats[0].starred, false);
  state = mutate(state, { type: 'setStarred', id, starred: true });
  state = mutate(state, { type: 'move', id, categoryId: 'development' });
  state = mutate(state, { type: 'archive', id });
  state = parseBackup(JSON.stringify(makeBackup(state)));
  assert.equal(state.chats[0].starred, true);
  state = mutate(state, { type: 'restore', id });
  assert.equal(state.chats[0].starred, true);
  assert.equal(state.chats[0].savedAt, savedAt);
  const before = structuredClone(state);
  assert.throws(() => save(state), { code: 'CHAT_ALREADY_ADDED' });
  assert.deepEqual(state, before);
  state = mutate(state, { type: 'setStarred', id, starred: false });
  assert.equal(state.chats[0].starred, false);
  assert.throws(() => mutate(state, { type: 'setStarred', id, starred: 'true' }), /star status/);
  assert.throws(() => mutate(state, { type: 'setStarred', id: 'missing', starred: true }), /no longer exists/);
});

test('old storage and backups default missing stars to false; malformed star values are refused', () => {
  const legacy = save();
  delete legacy.chats[0].starred;
  assert.equal(validateState(legacy).chats[0].starred, false);
  assert.equal(parseBackup(JSON.stringify({ format: 'active-chats-tracker', state: legacy })).chats[0].starred, false);
  for (const starred of [null, 1, 'false', {}]) {
    assert.throws(() => validateState({ ...legacy, chats: [{ ...legacy.chats[0], starred }] }), /star status/);
  }
});
