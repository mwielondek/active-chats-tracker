import { createClient, isExtension } from './client.js';
import { conversationFromURL, cleanTitle, DUPLICATE_CHAT, duplicateChatMessage } from './model.js';
import { el, icon, setMessage } from './ui.js';

const $ = id => document.getElementById(id);
$('brand-mark').append(icon('mark'));
if (!isExtension) $('popup-local').textContent = 'PREVIEW';
let client, state, current, saving = false, undoArchivedAt = null, openedTracked = false, archiveHint = null;

function render() {
  const existing = state.chats.find(chat => chat.id === current.id);
  const showCategories = !openedTracked || !existing;
  if (!existing?.archivedAt || existing.archivedAt !== undoArchivedAt) undoArchivedAt = null;
  $('capture-hint').textContent = showCategories ? 'Choose a category to save the title and link on this device.' : archiveHint ?? duplicateChatMessage(existing);
  $('capture-hint').hidden = false;
  $('popup-count').textContent = `${state.chats.filter(chat => !chat.archivedAt).length} active`;
  $('capture-categories').hidden = !showCategories;
  $('capture-categories').replaceChildren(...(!showCategories ? [] : state.categories.map((category, index) => {
    const selected = existing?.categoryId === category.id;
    const button = el('button', { type: 'button', className: `capture-option${selected ? ' selected' : ''}`, disabled: saving,
      onClick: () => save(category.id), 'aria-label': `${selected ? 'Saved' : 'Save'} to ${category.name}`, 'aria-pressed': String(selected) },
    el('span', { className: `category-dot tone-${index % 4}` }), el('span', { className: 'capture-name' }, category.name), icon(selected ? 'check' : 'arrow'));
    return button;
  })));
  $('capture-categories').setAttribute('aria-busy', String(saving));
  const archivedHere = Boolean(undoArchivedAt);
  $('archive-actions').hidden = showCategories || (Boolean(existing?.archivedAt) && !archivedHere);
  $('archive-chat').disabled = saving || archivedHere;
  $('archive-chat').classList.toggle('is-archived', archivedHere);
  $('archive-label').textContent = archivedHere ? 'Archived' : 'Archive this chat?';
  $('archive-icon').replaceChildren(icon(archivedHere ? 'check' : 'archive'));
  $('undo-archive').classList.toggle('is-visible', archivedHere);
  $('undo-archive').disabled = saving || !archivedHere;
}

async function finishWrite(focusIndex, duplicate = false) {
  try {
    state = await client.read();
    if (duplicate && state.chats.some(chat => chat.id === current.id)) setMessage($('capture-message'), '');
  } catch (error) {
    const message = $('capture-message').textContent;
    setMessage($('capture-message'), `${message ? `${message} ` : ''}Could not refresh. ${error.message}`, true);
  }
  saving = false;
  render();
  const target = [$('undo-archive'), $('archive-chat'), $('capture-categories').children[focusIndex], $('open-tracker')]
    .find(button => button && !button.closest('[hidden]') && !button.disabled);
  target.focus();
}

async function save(categoryId) {
  if (saving) return;
  const existing = state.chats.find(chat => chat.id === current.id);
  if (existing?.categoryId === categoryId) return;
  saving = true;
  const focusIndex = state.categories.findIndex(category => category.id === categoryId);
  let duplicate = false;
  setMessage($('capture-message'), '');
  render();
  try {
    state = await client.dispatch(existing
      ? { type: 'move', id: current.id, categoryId }
      : { type: 'save', url: current.url, title: current.title, categoryId });
  } catch (error) {
    duplicate = error.code === DUPLICATE_CHAT;
    if (duplicate) {
      setMessage($('capture-message'), error.message);
    } else {
      setMessage($('capture-message'), `Not saved. ${error.message}`, true);
    }
  } finally {
    await finishWrite(focusIndex, duplicate);
  }
}

async function changeArchive(type) {
  if (saving) return;
  archiveHint ??= $('capture-hint').textContent;
  saving = true;
  setMessage($('capture-message'), '');
  render();
  try {
    state = await client.dispatch({ type, id: current.id });
    undoArchivedAt = type === 'archive' ? state.chats.find(chat => chat.id === current.id).archivedAt : null;
  } catch (error) {
    setMessage($('capture-message'), `Could not ${type === 'archive' ? 'archive' : 'restore'} chat. ${error.message}`, true);
  } finally {
    await finishWrite();
  }
}
$('archive-chat').addEventListener('click', () => changeArchive('archive'));
$('undo-archive').addEventListener('click', () => changeArchive('restore'));

$('open-tracker').addEventListener('click', async () => {
  try {
    client ||= await createClient();
    await client.openTracker();
    if (isExtension) window.close();
  } catch (error) { setMessage($('capture-message'), error.message, true); }
});

try {
  client = await createClient();
  const [data, tab] = await Promise.all([client.read(), client.currentTab()]);
  state = data;
  current = { ...conversationFromURL(tab.url), title: cleanTitle(tab.title) };
  openedTracked = state.chats.some(chat => chat.id === current.id);
  $('chat-title').textContent = current.title;
  render();
  client.subscribe(async () => {
    if (saving) return;
    try { state = await client.read(); render(); } catch (error) { setMessage($('capture-message'), error.message, true); }
  });
} catch (error) {
  $('chat-title').textContent = 'A place for your next pause.';
  $('capture-hint').textContent = '';
  $('capture-categories').setAttribute('aria-busy', 'false');
  setMessage($('capture-message'), error.message, true);
}
