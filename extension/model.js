export const STORAGE_KEY = 'activeChatsTracker';
export const BACKUP_FORMAT = 'active-chats-tracker';
export const MAX_BACKUP_BYTES = 16 * 1024 * 1024;
export const DUPLICATE_CHAT = 'CHAT_ALREADY_ADDED';

export function duplicateChatMessage(chat) {
  return `This chat has already been added.${chat.archivedAt ? " It's in Archived." : ''}`;
}

export function initialState() {
  return {
    version: 1,
    categories: [
      { id: 'emotional', name: 'Emotional exploration' },
      { id: 'development', name: 'Development-oriented' },
    ],
    chats: [],
  };
}

function insist(condition, message) {
  if (!condition) throw new Error(message);
}

function text(value, max, label) {
  insist(typeof value === 'string' && value.trim().length > 0 && value.length <= max,
    `${label} must be between 1 and ${max} characters.`);
  return value.trim();
}

export function conversationFromURL(input) {
  insist(typeof input === 'string' && input.length <= 4096, 'Choose a valid ChatGPT conversation link.');
  let url;
  try { url = new URL(input); } catch { throw new Error('Open a saved ChatGPT conversation to add it.'); }
  insist(url.protocol === 'https:' && !url.username && !url.password && !url.port &&
    ['chatgpt.com', 'www.chatgpt.com', 'chat.openai.com'].includes(url.hostname),
  'Open a saved conversation on chatgpt.com to add it.');
  // Personal, project and custom-GPT conversations all end in /c/<UUID>.
  const match = url.pathname.match(/^(?:\/g\/[a-zA-Z0-9_-]+(?:\/project)?)?\/c\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\/?$/i);
  insist(match, 'Open a saved conversation first. Home, project lists, temporary chats and shared links cannot be saved.');
  const id = match[1].toLowerCase();
  // Retain project/GPT routing, remove tracking parameters, and migrate the old domain.
  const path = url.pathname.replace(/\/$/, '').replace(/\/c\/[^/]+$/i, `/c/${id}`);
  return { id, url: `https://chatgpt.com${path}` };
}

export function cleanTitle(value) {
  const title = typeof value === 'string' ? value.trim().replace(/\s+[\-–—|]\s+ChatGPT$/i, '').trim() : '';
  return title.slice(0, 500) || 'ChatGPT conversation';
}

function validTime(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
}

export function validateState(value) {
  insist(value && typeof value === 'object' && !Array.isArray(value) && value.version === 1,
    'This data uses an unsupported format.');
  insist(Array.isArray(value.categories) && value.categories.length >= 1 && value.categories.length <= 100,
    'Data must contain between 1 and 100 categories.');
  insist(Array.isArray(value.chats) && value.chats.length <= 10000, 'Data contains too many chats.');
  const categoryIds = new Set();
  const categoryNames = new Set();
  const categories = value.categories.map(category => {
    insist(category && typeof category === 'object', 'Invalid category.');
    const id = text(category.id, 100, 'Category ID');
    const name = text(category.name, 80, 'Category name');
    insist(!categoryIds.has(id) && !categoryNames.has(name.toLowerCase()), 'Categories must have unique names and IDs.');
    categoryIds.add(id);
    categoryNames.add(name.toLowerCase());
    return { id, name };
  });
  const chatIds = new Set();
  const chats = value.chats.map(chat => {
    insist(chat && typeof chat === 'object', 'Invalid chat.');
    const parsed = conversationFromURL(chat.url);
    insist(chat.id === parsed.id && !chatIds.has(chat.id), 'Chats must have unique, matching conversation IDs.');
    insist(categoryIds.has(chat.categoryId), 'A chat refers to a missing category.');
    insist(validTime(chat.savedAt) && (chat.archivedAt === null || validTime(chat.archivedAt)), 'A chat has an invalid date.');
    insist(chat.starred === undefined || typeof chat.starred === 'boolean', 'A chat has an invalid star status.');
    chatIds.add(chat.id);
    return {
      id: chat.id, title: text(chat.title, 500, 'Chat title'), url: parsed.url,
      categoryId: chat.categoryId, savedAt: new Date(chat.savedAt).toISOString(),
      archivedAt: chat.archivedAt === null ? null : new Date(chat.archivedAt).toISOString(),
      starred: chat.starred ?? false,
    };
  });
  // Pick known fields only; imported HTML, scripts, or extra metadata never enter storage.
  return { version: 1, categories, chats };
}

export function mutate(state, action, now = new Date().toISOString()) {
  const next = validateState(state);
  insist(action && typeof action.type === 'string', 'Unknown action.');
  const category = id => {
    const result = next.categories.find(item => item.id === id);
    insist(result, 'That category no longer exists. Choose another.');
    return result;
  };
  const chat = id => {
    const result = next.chats.find(item => item.id === id);
    insist(result, 'That chat no longer exists.');
    return result;
  };
  switch (action.type) {
    case 'save': {
      const parsed = conversationFromURL(action.url);
      const existing = next.chats.find(item => item.id === parsed.id);
      if (existing) {
        throw Object.assign(new Error(duplicateChatMessage(existing)), { code: DUPLICATE_CHAT });
      }
      category(action.categoryId);
      insist(next.chats.length < 10000, 'This tracker has reached its 10,000 chat limit.');
      next.chats.push({ ...parsed, title: cleanTitle(action.title), categoryId: action.categoryId, savedAt: now, archivedAt: null });
      break;
    }
    case 'archive': chat(action.id).archivedAt = now; break;
    case 'restore': chat(action.id).archivedAt = null; break;
    case 'move': category(action.categoryId); chat(action.id).categoryId = action.categoryId; break;
    case 'setStarred':
      insist(typeof action.starred === 'boolean', 'Choose a valid star status.');
      chat(action.id).starred = action.starred;
      break;
    case 'addCategory':
      insist(next.categories.length < 100, 'You can have up to 100 categories.');
      next.categories.push({ id: text(action.id, 100, 'Category ID'), name: text(action.name, 80, 'Category name') });
      break;
    case 'renameCategory': category(action.id).name = text(action.name, 80, 'Category name'); break;
    case 'deleteCategory':
      category(action.id);
      insist(next.categories.length > 1, 'Keep at least one category.');
      insist(!next.chats.some(item => item.categoryId === action.id), 'Move all active and archived chats out of this category before deleting it.');
      next.categories = next.categories.filter(item => item.id !== action.id);
      break;
    case 'replace': return validateState(action.state);
    default: throw new Error('Unknown action.');
  }
  return validateState(next);
}

export function makeBackup(state, now = new Date().toISOString()) {
  return { format: BACKUP_FORMAT, exportedAt: now, state: validateState(state) };
}

export function parseBackup(raw) {
  insist(typeof raw === 'string' && new TextEncoder().encode(raw).length <= MAX_BACKUP_BYTES,
    'Choose a backup smaller than 16 MB.');
  let backup;
  try { backup = JSON.parse(raw); } catch { throw new Error('This file is not valid JSON.'); }
  insist(backup?.format === BACKUP_FORMAT, 'Choose an Active Chats backup file.');
  return validateState(backup.state);
}

export function sortedChats(chats, archived = false) {
  return chats.filter(chat => Boolean(chat.archivedAt) === archived)
    .sort((a, b) => (archived
      ? b.archivedAt.localeCompare(a.archivedAt)
      : Number(Boolean(b.starred)) - Number(Boolean(a.starred)) || a.savedAt.localeCompare(b.savedAt)) || a.id.localeCompare(b.id));
}

export function chatAge(savedAt, now = Date.now()) {
  // Compare local calendar dates on a UTC scale, so 23/25-hour DST days count once.
  const calendarDay = value => {
    const date = new Date(value);
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
  };
  const days = Math.max(0, calendarDay(now) - calendarDay(savedAt));
  return {
    days,
    label: days === 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days}d`,
    description: days === 0 ? 'Added today' : days === 1 ? 'Added yesterday' : `Added ${days} days ago`,
    stale: days >= 5,
  };
}
