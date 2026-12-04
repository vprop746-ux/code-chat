'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getSocket } from '@/lib/socket';
import { formatISTDate, getISTDateKey } from '@/lib/validation';
import Message from './Message';
import MessageInput from './MessageInput';
import DateSeparator from './DateSeparator';
import ThemeToggle from './ThemeToggle';

export default function ChatWindow({ isAdmin = false, hideHeader = false }) {
  const [messages, setMessages] = useState([]);
  const [publicChatEnabled, setPublicChatEnabled] = useState(true);
  const [isBlocked, setIsBlocked] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');

  const scrollRef = useRef(null);
  const bottomRef = useRef(null);

  const scrollToBottom = useCallback((behavior = 'smooth') => {
    bottomRef.current?.scrollIntoView({ behavior });
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const [msgRes, setRes] = await Promise.all([
          fetch('/api/messages?limit=50'),
          fetch('/api/settings'),
        ]);
        if (!active) return;

        if (msgRes.status === 403) {
          setIsBlocked(true);
          setMessages([]);
        } else if (msgRes.ok) {
          const data = await msgRes.json();
          setMessages(data.messages || []);
          setHasMore(Boolean(data.hasMore));
          setNextCursor(data.nextCursor || null);
        }

        if (setRes.ok) {
          const sData = await setRes.json();
          setPublicChatEnabled(Boolean(sData.publicChatEnabled));
          if (!isAdmin && sData.isBlocked) {
            setIsBlocked(true);
          }
        }
      } catch {
        if (active) setError('Failed to load chat.');
      } finally {
        if (active) {
          setLoadingInitial(false);
          setTimeout(() => scrollToBottom('auto'), 30);
        }
      }
    }

    init();

    const socket = getSocket();
    setConnected(socket.connected);

    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);

    const onReceiveMessage = (incoming) => {
      setMessages((prev) => {
        if (prev.some((m) => m._id === incoming._id)) {
          return prev;
        }
        return [...prev, incoming];
      });
      setTimeout(() => scrollToBottom('smooth'), 20);
    };

    const onStatusChanged = (payload) => {
      if (typeof payload?.publicChatEnabled === 'boolean') {
        setPublicChatEnabled(payload.publicChatEnabled);
      }
    };

    const onMessageDeleted = (payload) => {
      if (payload?._id) {
        setMessages((prev) => prev.filter((m) => m._id !== payload._id));
      }
    };

    const onAllMessagesDeleted = () => {
      setMessages([]);
    };

    const onIpBlocked = async (payload) => {
      if (isAdmin) return;
      const blocked = Boolean(payload?.blocked);
      setIsBlocked(blocked);
      if (blocked) {
        setMessages([]);
      } else {
        const res = await fetch('/api/messages?limit=50');
        if (res.ok) {
          const data = await res.json();
          setMessages(data.messages || []);
          setHasMore(Boolean(data.hasMore));
          setNextCursor(data.nextCursor || null);
        }
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('receive_message', onReceiveMessage);
    socket.on('chat_status_changed', onStatusChanged);
    socket.on('message_deleted', onMessageDeleted);
    socket.on('all_messages_deleted', onAllMessagesDeleted);
    socket.on('ip_blocked', onIpBlocked);

    // Ultra-fast polling for serverless hosts (e.g. Vercel) where Socket.IO is unavailable
    let msgInFlight = false;
    const pollMessages = setInterval(async () => {
      if (socket.connected || document.visibilityState !== 'visible' || msgInFlight) return;
      msgInFlight = true;
      try {
        const msgRes = await fetch('/api/messages?limit=10', { cache: 'no-store' });
        if (msgRes.status === 403) {
          setIsBlocked(true);
          setMessages([]);
        } else if (msgRes.ok) {
          const data = await msgRes.json();
          const latest = data.messages || [];
          setMessages((prev) => {
            if (prev.some((m) => m.pending)) {
              return prev;
            }
            const nonPending = prev;
            const tail = nonPending.slice(-latest.length);
            const unchanged =
              tail.length === latest.length &&
              tail.every((m, idx) => m._id === latest[idx]._id);
            if (unchanged) {
              return prev;
            }
            const oldestLatestTime = latest.length > 0 ? latest[0].createdAt : null;
            const latestIds = new Set(latest.map((m) => m._id));
            const filteredOlder = oldestLatestTime
              ? nonPending.filter(
                  (m) => !latestIds.has(m._id) && m.createdAt < oldestLatestTime
                )
              : [];
            const pending = prev.filter((m) => m.pending);
            return [...filteredOlder, ...latest, ...pending];
          });
          setConnected(true);
        }
      } catch {
        // Ignore transient poll errors
      } finally {
        msgInFlight = false;
      }
    }, 300);

    const pollSettings = setInterval(async () => {
      if (socket.connected || document.visibilityState !== 'visible') return;
      try {
        const setRes = await fetch('/api/settings', { cache: 'no-store' });
        if (setRes.ok) {
          const sData = await setRes.json();
          setPublicChatEnabled(Boolean(sData.publicChatEnabled));
          if (!isAdmin) setIsBlocked(Boolean(sData.isBlocked));
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 2000);

    return () => {
      active = false;
      clearInterval(pollMessages);
      clearInterval(pollSettings);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('receive_message', onReceiveMessage);
      socket.off('chat_status_changed', onStatusChanged);
      socket.off('message_deleted', onMessageDeleted);
      socket.off('all_messages_deleted', onAllMessagesDeleted);
      socket.off('ip_blocked', onIpBlocked);
    };
  }, [scrollToBottom]);

  const loadOlderMessages = async () => {
    if (!hasMore || loadingOlder || !nextCursor) return;
    setLoadingOlder(true);

    const container = scrollRef.current;
    const prevScrollHeight = container ? container.scrollHeight : 0;

    try {
      const res = await fetch(
        `/api/messages?before=${encodeURIComponent(nextCursor)}&limit=50`
      );
      if (res.ok) {
        const data = await res.json();
        const older = data.messages || [];
        setMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m._id));
          const uniqueOlder = older.filter((m) => !existingIds.has(m._id));
          return [...uniqueOlder, ...prev];
        });
        setHasMore(Boolean(data.hasMore));
        setNextCursor(data.nextCursor || null);

        requestAnimationFrame(() => {
          if (container) {
            const newScrollHeight = container.scrollHeight;
            container.scrollTop = newScrollHeight - prevScrollHeight;
          }
        });
      }
    } catch {
      setError('Failed to load older messages.');
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleSend = useCallback(
    (text, description = '') => {
      setError('');
      const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const optimisticMsg = {
        _id: tempId,
        message: text,
        isAdmin,
        description: isAdmin ? description : '',
        createdAt: new Date().toISOString(),
        pending: true,
      };

      setMessages((prev) => [...prev, optimisticMsg]);
      setTimeout(() => scrollToBottom('smooth'), 10);

      const socket = getSocket();
      if (socket.connected) {
        socket.emit('new_message', { message: text, description, asAdmin: isAdmin }, (ack) => {
          if (!ack || !ack.ok) {
            setMessages((prev) => prev.filter((m) => m._id !== tempId));
            setError(ack?.error || 'Failed to send message.');
            return;
          }

          setMessages((prev) => {
            const alreadyExists = prev.some((m) => m._id === ack.message._id);
            if (alreadyExists) {
              return prev.filter((m) => m._id !== tempId);
            }
            return prev.map((m) => (m._id === tempId ? ack.message : m));
          });
        });
      } else {
        fetch('/api/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text, description, asAdmin: isAdmin }),
        })
          .then(async (res) => {
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              setMessages((prev) => prev.filter((m) => m._id !== tempId));
              setError(data.error || 'Failed to send message.');
              return;
            }
            setMessages((prev) => {
              const alreadyExists = prev.some((m) => m._id === data.message._id);
              if (alreadyExists) {
                return prev.filter((m) => m._id !== tempId);
              }
              return prev.map((m) => (m._id === tempId ? data.message : m));
            });
          })
          .catch(() => {
            setMessages((prev) => prev.filter((m) => m._id !== tempId));
            setError('Failed to send message.');
          });
      }
    },
    [isAdmin, scrollToBottom]
  );

  const handleDelete = useCallback(async (id) => {
    setError('');
    try {
      const res = await fetch(`/api/messages?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Failed to delete message.');
        return;
      }
      setMessages((prev) => prev.filter((m) => m._id !== id));
    } catch {
      setError('Failed to delete message.');
    }
  }, []);

  const itemsWithSeparators = useMemo(() => {
    const result = [];
    let lastDateKey = null;

    for (const msg of messages) {
      const dateKey = getISTDateKey(msg.createdAt);
      if (dateKey !== lastDateKey) {
        result.push({
          type: 'separator',
          id: `sep-${dateKey}`,
          label: formatISTDate(msg.createdAt),
        });
        lastDateKey = dateKey;
      }
      result.push({ type: 'message', id: msg._id, msg });
    }
    return result;
  }, [messages]);

  const inputDisabled = !isAdmin && (!publicChatEnabled || isBlocked);
  const disabledNotice = isBlocked
    ? 'You have been blocked from this chat by the admin.'
    : 'Chat is temporarily disabled by the admin.';

  return (
    <div className="chat-shell">
      {!hideHeader && (
        <header className="chat-header">
          <div className="chat-header-title">
            <span
              className={`status-dot${connected ? '' : ' offline'}`}
              title={connected ? 'Connected' : 'Reconnecting...'}
            />
            <span>Group Chat</span>
          </div>
          <ThemeToggle />
        </header>
      )}

      <div ref={scrollRef} className="chat-messages-scroll">
        <div className="chat-container">
          {!isAdmin && isBlocked ? (
            <div className="empty-state" style={{ color: 'var(--danger)' }}>
              You have been blocked from viewing or sending messages in this chat.
            </div>
          ) : (
            <>
              {hasMore && (
                <div className="load-more-wrap">
                  <button
                    type="button"
                    className="load-more-btn"
                    onClick={loadOlderMessages}
                    disabled={loadingOlder}
                  >
                    {loadingOlder ? 'Loading...' : 'Load older messages'}
                  </button>
                </div>
              )}

              {loadingInitial ? (
                <div className="empty-state">Loading messages...</div>
              ) : itemsWithSeparators.length === 0 ? (
                <div className="empty-state">No messages yet. Start the conversation!</div>
              ) : (
                itemsWithSeparators.map((item) =>
                  item.type === 'separator' ? (
                    <DateSeparator key={item.id} label={item.label} />
                  ) : (
                    <Message
                      key={item.id}
                      msg={item.msg}
                      canDelete={isAdmin}
                      onDelete={handleDelete}
                    />
                  )
                )
              )}
              <div ref={bottomRef} />
            </>
          )}
        </div>
      </div>

      <MessageInput
        disabled={inputDisabled}
        disabledNotice={disabledNotice}
        onSend={handleSend}
        error={error}
        isAdmin={isAdmin}
      />
    </div>
  );
}

