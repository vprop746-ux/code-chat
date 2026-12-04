const MAX_RECENT = 10;

function getStore() {
  if (!global._recentMessagesCache) {
    global._recentMessagesCache = {
      messages: null,
    };
  }
  return global._recentMessagesCache;
}

export function getRecentMessages() {
  return getStore().messages;
}

export function setRecentMessages(messages) {
  getStore().messages = messages.slice(-MAX_RECENT);
}

export function pushRecentMessage(msg) {
  const store = getStore();
  if (!Array.isArray(store.messages)) {
    store.messages = [msg];
    return;
  }
  if (!store.messages.some((m) => m._id === msg._id)) {
    store.messages = [...store.messages, msg].slice(-MAX_RECENT);
  }
}

export function removeRecentMessage(id) {
  const store = getStore();
  if (Array.isArray(store.messages)) {
    store.messages = store.messages.filter((m) => m._id !== id);
  }
}

export function clearRecentMessages() {
  getStore().messages = [];
}

