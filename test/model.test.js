import { test } from 'node:test';
import assert from 'node:assert/strict';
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

test('saving a duplicate updates the same entry, resets age, moves category and restores archived chats', () => {
  const original = save();
  const archived = mutate(original, { type: 'archive', id }, '2026-10-21T09:30:00.000Z');
  const updated = mutate(archived, { type: 'save', url: `https://chatgpt.com/g/g-test/c/${id}`, title: 'New title', categoryId: 'development' }, '2026-10-24T09:30:00.000Z');
  assert.equal(updated.chats.length, 1);
  assert.equal(updated.chats[0].title, 'New title');
  assert.equal(updated.chats[0].categoryId, 'development');
  assert.equal(updated.chats[0].archivedAt, null);
  assert.equal(updated.chats[0].savedAt, '2026-10-24T09:30:00.000Z');
  assert.equal(original.chats[0].title, 'A thought to return to');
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
  assert.throws(() => mutate(state, { type: 'save', url, categoryId: 'missing' }), /no longer exists/);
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

test('sorts active chats by latest save and archived chats by completion', () => {
  let state = save();
  state = mutate(state, { type: 'save', url: 'https://chatgpt.com/c/11111111-2222-4333-8444-555555555555', title: 'Newer', categoryId: 'emotional' }, '2026-10-24T09:30:00.000Z');
  assert.equal(sortedChats(state.chats)[0].title, 'Newer');
  state = mutate(state, { type: 'archive', id: state.chats[1].id }, '2026-10-24T10:00:00.000Z');
  state = mutate(state, { type: 'archive', id }, '2026-10-24T11:00:00.000Z');
  assert.equal(sortedChats(state.chats, true)[0].id, id);
});

test('age labels change at full days and become amber at five days; future dates clamp to today', () => {
  const start = Date.parse(savedAt), day = 86400000;
  assert.deepEqual(chatAge(savedAt, start), { days: 0, label: 'Today', description: 'Saved today', stale: false });
  assert.equal(chatAge(savedAt, start + day).label, '1d');
  assert.equal(chatAge(savedAt, start + 5 * day - 1).stale, false);
  assert.equal(chatAge(savedAt, start + 5 * day).stale, true);
  assert.equal(chatAge(savedAt, start + 12 * day).label, '12d');
  assert.equal(chatAge(savedAt, start - day).label, 'Today');
});
