import { createClient, isExtension } from './client.js';
import { chatAge, makeBackup, MAX_BACKUP_BYTES, parseBackup, sortedChats } from './model.js';
import { downloadJSON, el, icon, setMessage } from './ui.js';

const $ = id => document.getElementById(id);
let client, state, archived = false, busy = false, editingId = null, pendingBackup = null, readVersion = 0, pendingFocus = null, pendingCategory = null;
const VISIBLE_CHAT_LIMIT = 5;
// Presentation choices live only in this page, separately for Active and Archive.
const categoryViews = { active: new Map(), archived: new Map() };
$('brand-mark').append(icon('mark'));
$('tools-icon').append(icon('more'));
if (!isExtension) $('preview-banner').hidden = false;

function showToast(message, undo) {
  const content = [el('span', {}, message)];
  if (undo) content.push(el('button', { type: 'button', className: 'undo-button', onClick: async () => {
    if (await dispatch(undo)) $('toast').hidden = true;
  } }, 'Undo'));
  content.push(el('button', { type: 'button', className: 'toast-close', 'aria-label': 'Dismiss message', onClick: () => { $('toast').hidden = true; } }, icon('close')));
  $('toast').replaceChildren(...content);
  $('toast').hidden = false;
}

async function refresh() {
  const version = ++readVersion;
  try {
    const latest = await client.read();
    if (version !== readVersion) return;
    state = latest;
    render();
  } catch (error) {
    setMessage($('page-message'), `Could not open your tracker. ${error.message}`, true);
    $('chat-list').setAttribute('aria-busy', 'false');
    if (!state) $('chat-list').replaceChildren(el('button', { className: 'button secondary', onClick: refresh }, 'Try again'));
  }
}

async function dispatch(action, errorTarget = $('page-message')) {
  if (busy) return false;
  pendingFocus = document.activeElement?.dataset.focusKey || null;
  pendingCategory = document.activeElement?.closest('.category-section')?.dataset.categoryId || null;
  busy = true;
  setMessage(errorTarget, '');
  render();
  try {
    state = await client.dispatch(action);
    return true;
  } catch (error) {
    setMessage(errorTarget, `Not saved. ${error.message}`, true);
    return false;
  } finally {
    busy = false;
    render();
    pendingFocus = null;
    pendingCategory = null;
    // Also picks up another popup's changes that arrived during this write.
    await refresh();
  }
}

function row(chat) {
  const age = chatAge(chat.savedAt);
  const savedDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(chat.savedAt));
  const completion = archived
    ? el('button', { className: 'restore-button icon-button', type: 'button', title: 'Restore chat', disabled: busy, 'aria-label': `Restore ${chat.title}`, 'data-focus-key': `complete-${chat.id}`,
      onClick: async () => { if (await dispatch({ type: 'restore', id: chat.id })) showToast('Chat restored.'); } }, icon('restore'))
    : el('input', { type: 'checkbox', className: 'complete-chat', disabled: busy, 'aria-label': `Finish ${chat.title}`, 'data-focus-key': `complete-${chat.id}`,
      onChange: async () => { if (await dispatch({ type: 'archive', id: chat.id })) showToast('Chat archived.', { type: 'restore', id: chat.id }); } });
  const star = archived ? null : el('button', {
    className: 'icon-button star-button', type: 'button', disabled: busy,
    title: chat.starred ? 'Unstar chat' : 'Star chat', 'aria-label': `${chat.starred ? 'Unstar' : 'Star'} ${chat.title}`,
    'aria-pressed': String(chat.starred), 'data-focus-key': `star-${chat.id}`,
    onClick: () => dispatch({ type: 'setStarred', id: chat.id, starred: !chat.starred }),
  }, icon('star'));
  const categorySelect = el('select', { className: 'category-select', disabled: busy, 'aria-label': `Category for ${chat.title}`, title: 'Move to category', 'data-focus-key': `category-${chat.id}`,
    onChange: event => dispatch({ type: 'move', id: chat.id, categoryId: event.target.value }) },
  ...state.categories.map(category => el('option', { value: category.id, selected: category.id === chat.categoryId }, category.name)));
  const link = el('a', { className: 'chat-link', href: chat.url, target: '_blank', rel: 'noopener noreferrer', 'data-focus-key': `link-${chat.id}` },
    el('span', { className: 'chat-title' }, chat.title), icon('arrow', 'link-arrow'));
  const time = el('time', { className: `chat-age${age.stale && !archived ? ' stale' : ''}`, dateTime: chat.savedAt,
    title: `${age.description} · ${savedDate}`, 'aria-label': `${age.description}, ${savedDate}` },
    ...(age.stale && !archived ? [el('span', { className: 'age-dot', 'aria-hidden': 'true' })] : []), age.label);
  return el('li', { className: 'chat-row' }, completion, star, link, el('div', { className: 'row-meta' }, categorySelect, time));
}

function categorySection(category, items, index) {
  const views = categoryViews[archived ? 'archived' : 'active'];
  if (!views.has(category.id)) views.set(category.id, { collapsed: false, expanded: false });
  const view = views.get(category.id);
  const visibleLimit = archived ? VISIBLE_CHAT_LIMIT : Math.max(VISIBLE_CHAT_LIMIT, items.filter(chat => chat.starred).length);
  const contentId = `category-content-${category.id}`;
  const rowsId = `category-rows-${category.id}`;
  const toggle = el('button', {
    className: 'category-toggle', type: 'button', 'aria-expanded': String(!view.collapsed), 'aria-controls': contentId,
    'data-focus-key': `heading-${category.id}`,
    onClick: () => { view.collapsed = !view.collapsed; render(); },
  }, icon('chevron', 'category-chevron'), el('span', { className: `category-dot tone-${index % 4}`, 'aria-hidden': 'true' }),
  el('span', { className: 'category-name' }, category.name), el('span', { className: 'category-count' }, String(items.length)));
  const editButton = el('button', {
    className: 'icon-button category-edit', type: 'button', title: `Edit ${category.name}`, 'aria-label': `Edit ${category.name}`, disabled: busy,
    'data-focus-key': `edit-${category.id}`, onClick: () => openCategory(category.id),
  }, icon('pencil'));
  const content = el('div', { id: contentId, hidden: view.collapsed },
    items.length ? el('ul', { className: 'chat-rows', id: rowsId }, ...(view.expanded ? items : items.slice(0, visibleLimit)).map(row))
      : el('p', { className: 'category-empty' }, 'A little space for a conversation.'));
  if (items.length > visibleLimit) content.append(el('button', {
    className: 'show-more', type: 'button', 'aria-expanded': String(view.expanded), 'aria-controls': rowsId,
    'aria-label': `${view.expanded ? 'Show less' : 'Show more'} in ${category.name}`, 'data-focus-key': `more-${category.id}`,
    onClick: () => { view.expanded = !view.expanded; render(); },
  }, view.expanded ? 'Show less' : 'Show more…'));
  return el('section', { className: 'category-section', 'aria-labelledby': `heading-${category.id}`, 'data-category-id': category.id },
    el('div', { className: 'category-heading' }, el('h2', { id: `heading-${category.id}` }, toggle), editButton), content);
}

function render() {
  if (!state) return;
  const previousFocus = document.activeElement?.dataset.focusKey || pendingFocus;
  const previousCategory = document.activeElement?.closest('.category-section')?.dataset.categoryId || pendingCategory;
  const activeCount = state.chats.filter(chat => !chat.archivedAt).length;
  const archiveCount = state.chats.length - activeCount;
  $('active-count').textContent = activeCount;
  $('archive-count').textContent = archiveCount;
  $('active-tab').setAttribute('aria-selected', String(!archived));
  $('archive-tab').setAttribute('aria-selected', String(archived));
  $('active-tab').tabIndex = archived ? -1 : 0;
  $('archive-tab').tabIndex = archived ? 0 : -1;
  $('chat-list').setAttribute('aria-labelledby', archived ? 'archive-tab' : 'active-tab');
  $('chat-list').setAttribute('aria-busy', String(busy));
  $('page-title').textContent = archived ? 'Room for what’s next.' : 'Your conversations.';
  $('subtitle').textContent = archived ? 'Finished here. Always yours to return to.' : 'A little less open. A little more space.';
  $('footer-copy').textContent = archived ? 'Archived only in this tracker.' : 'Your place is saved.';
  $('add-category').disabled = busy;
  const chats = sortedChats(state.chats, archived);
  const sections = [];
  if (archived && !chats.length) {
    sections.push(el('div', { className: 'empty-state' }, icon('archive'), el('h2', {}, 'Nothing finished just yet.'), el('p', {}, 'Check off a chat when you’re ready. It will be here.')));
  } else {
    if (!archived && !activeCount) sections.push(el('div', { className: 'welcome' }, el('h2', {}, 'Leave a little room.'),
      el('p', {}, 'Open a ChatGPT conversation, click Active Chats in your toolbar, and choose a category.')));
    for (const [index, category] of state.categories.entries()) {
      const items = chats.filter(chat => chat.categoryId === category.id);
      if (archived && !items.length) continue;
      sections.push(categorySection(category, items, index));
    }
  }
  $('chat-list').replaceChildren(...sections);
  if (previousFocus) {
    const focusable = [...document.querySelectorAll('[data-focus-key]')].filter(node => !node.closest('[hidden]'));
    const target = focusable.find(node => node.dataset.focusKey === previousFocus);
    if (target && !target.disabled) target.focus({ preventScroll: true });
    else if (!busy) {
      const heading = focusable.find(node => node.dataset.focusKey === `heading-${previousCategory}`);
      (heading || $(archived ? 'archive-tab' : 'active-tab')).focus({ preventScroll: true });
    }
  }
}

function setView(value) {
  archived = value;
  $('toast').hidden = true;
  render();
}
$('active-tab').addEventListener('click', () => setView(false));
$('archive-tab').addEventListener('click', () => setView(true));
document.querySelector('.tabs').addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  setView(event.key === 'Home' ? false : event.key === 'End' ? true : !archived);
  $(archived ? 'archive-tab' : 'active-tab').focus();
});

function openCategory(id = null) {
  if (!state || busy) return;
  editingId = id;
  const category = state.categories.find(category => category.id === id);
  $('category-dialog-title').textContent = category ? 'Edit category' : 'New category';
  $('category-name').value = category?.name || '';
  const hasChats = state.chats.some(chat => chat.categoryId === id);
  $('delete-category').hidden = !category;
  $('delete-category').disabled = hasChats || state.categories.length === 1;
  $('category-delete-hint').hidden = !category || !hasChats;
  setMessage($('category-error'), '');
  $('category-dialog').showModal();
  $('category-name').focus();
}
$('add-category').addEventListener('click', () => openCategory());
document.querySelectorAll('.close-dialog').forEach(button => button.addEventListener('click', () => { if (!busy) $('category-dialog').close(); }));
$('category-form').addEventListener('submit', async event => {
  event.preventDefault();
  const action = editingId
    ? { type: 'renameCategory', id: editingId, name: $('category-name').value }
    : { type: 'addCategory', id: crypto.randomUUID(), name: $('category-name').value };
  $('save-category').disabled = true;
  if (await dispatch(action, $('category-error'))) $('category-dialog').close();
  $('save-category').disabled = false;
});
$('delete-category').addEventListener('click', async () => {
  if (await dispatch({ type: 'deleteCategory', id: editingId }, $('category-error'))) $('category-dialog').close();
});
for (const id of ['category-dialog', 'restore-dialog']) $(id).addEventListener('cancel', event => { if (busy) event.preventDefault(); });

async function exportBackup() {
  try {
    const latest = await client.read();
    downloadJSON(makeBackup(latest));
    $('tools').open = false;
  } catch (error) { setMessage($('page-message'), `Backup could not be exported. ${error.message}`, true); }
}
$('export-backup').addEventListener('click', exportBackup);
$('export-before-restore').addEventListener('click', exportBackup);
$('import-backup').addEventListener('click', () => {
  if (busy) return;
  $('tools').open = false;
  $('backup-file').click();
});
$('backup-file').addEventListener('change', async event => {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > MAX_BACKUP_BYTES) throw new Error('Choose a backup smaller than 16 MB.');
    pendingBackup = parseBackup(await file.text());
    $('restore-description').textContent = `This backup contains ${pendingBackup.chats.length} chats in ${pendingBackup.categories.length} categories.`;
    setMessage($('restore-error'), '');
    $('restore-dialog').showModal();
    $('cancel-restore').focus();
  } catch (error) { setMessage($('page-message'), error.message, true); }
});
for (const id of ['cancel-restore', 'cancel-restore-top']) $(id).addEventListener('click', () => {
  if (!busy) { pendingBackup = null; $('restore-dialog').close(); }
});
$('restore-dialog').addEventListener('close', () => { pendingBackup = null; });
$('confirm-restore').addEventListener('click', async () => {
  if (!pendingBackup) return;
  $('confirm-restore').disabled = true;
  if (await dispatch({ type: 'replace', state: pendingBackup }, $('restore-error'))) {
    $('restore-dialog').close();
    $('toast').hidden = true;
    showToast('Backup restored.');
  }
  $('confirm-restore').disabled = false;
});
document.addEventListener('click', event => { if (!$('tools').contains(event.target)) $('tools').open = false; });
document.addEventListener('keydown', event => { if (event.key === 'Escape') $('tools').open = false; });

try {
  client = await createClient();
  client.subscribe(refresh);
  await refresh();
  // Age labels follow the clock while a tracker tab is left open overnight.
  setInterval(() => {
    if (!document.hidden && document.activeElement?.tagName !== 'SELECT') render();
  }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
} catch (error) {
  setMessage($('page-message'), error.message, true);
  $('chat-list').textContent = 'Your saved data has not been changed.';
  $('chat-list').setAttribute('aria-busy', 'false');
}
