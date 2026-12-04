'use client';

import { useCallback, useEffect, useState } from 'react';
import { getSocket, resetSocket } from '@/lib/socket';
import ChatWindow from './ChatWindow';
import ChatControls from './ChatControls';
import ThemeToggle from './ThemeToggle';

export default function AdminDashboard({ onLogout }) {
  const [section, setSection] = useState('overview');
  const [publicChatEnabled, setPublicChatEnabled] = useState(true);
  const [stats, setStats] = useState({
    totalMessages: 0,
    totalAdminMessages: 0,
    connectedUsers: 0,
  });
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [blockedIPs, setBlockedIPs] = useState([]);

  const fetchOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/settings');
      if (res.ok) {
        const data = await res.json();
        setPublicChatEnabled(Boolean(data.publicChatEnabled));
        if (data.stats) {
          setStats(data.stats);
        }
        if (Array.isArray(data.onlineUsers)) {
          setOnlineUsers(data.onlineUsers);
        }
        if (Array.isArray(data.blockedIPs)) {
          setBlockedIPs(data.blockedIPs);
        }
      }
    } catch {
      // Ignore transient errors
    }
  }, []);

  useEffect(() => {
    fetchOverview();

    const socket = getSocket();

    const onStatusChanged = (payload) => {
      if (typeof payload?.publicChatEnabled === 'boolean') {
        setPublicChatEnabled(payload.publicChatEnabled);
      }
    };

    const onUserCount = (payload) => {
      if (typeof payload?.connectedUsers === 'number') {
        setStats((prev) => ({ ...prev, connectedUsers: payload.connectedUsers }));
      }
      fetchOverview();
    };

    const onNewMessage = (msg) => {
      setStats((prev) => ({
        ...prev,
        totalMessages: prev.totalMessages + 1,
        totalAdminMessages: prev.totalAdminMessages + (msg.isAdmin ? 1 : 0),
      }));
    };

    socket.on('connect', fetchOverview);
    socket.on('chat_status_changed', onStatusChanged);
    socket.on('user_connected', onUserCount);
    socket.on('user_disconnected', onUserCount);
    socket.on('receive_message', onNewMessage);

    return () => {
      socket.off('connect', fetchOverview);
      socket.off('chat_status_changed', onStatusChanged);
      socket.off('user_connected', onUserCount);
      socket.off('user_disconnected', onUserCount);
      socket.off('receive_message', onNewMessage);
    };
  }, [fetchOverview]);

  const handleBlockToggle = async (ip, currentlyBlocked) => {
    const action = currentlyBlocked ? 'unblock' : 'block';
    try {
      const res = await fetch('/api/blocked-ips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip, action }),
      });
      if (res.ok) {
        await fetchOverview();
      }
    } catch {
      // Ignore transient errors
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      resetSocket();
      onLogout();
    }
  };

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div className="admin-brand">Admin Panel</div>
        <button
          type="button"
          className={`admin-nav-btn${section === 'overview' ? ' active' : ''}`}
          onClick={() => {
            setSection('overview');
            fetchOverview();
          }}
        >
          Overview
        </button>
        <button
          type="button"
          className={`admin-nav-btn${section === 'chat' ? ' active' : ''}`}
          onClick={() => setSection('chat')}
        >
          Chat
        </button>
        <button
          type="button"
          className={`admin-nav-btn${section === 'controls' ? ' active' : ''}`}
          onClick={() => setSection('controls')}
        >
          Chat Controls
        </button>
        <button type="button" className="admin-nav-btn logout" onClick={handleLogout}>
          Logout
        </button>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div style={{ fontSize: 15, fontWeight: 600 }}>
            {section === 'overview' && 'Overview'}
            {section === 'chat' && 'Group Chat (Admin)'}
            {section === 'controls' && 'Chat Controls'}
          </div>
          <ThemeToggle />
        </header>

        {section === 'overview' && (
          <div className="admin-content-pad">
            <h2 style={{ fontSize: 18, fontWeight: 600 }}>Dashboard Overview</h2>
            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-label">Public Chat Status</div>
                <div
                  className="stat-value"
                  style={{
                    color: publicChatEnabled ? 'var(--accent)' : 'var(--danger)',
                  }}
                >
                  {publicChatEnabled ? 'ENABLED' : 'DISABLED'}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Total Messages</div>
                <div className="stat-value">{stats.totalMessages}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Admin Messages</div>
                <div className="stat-value">{stats.totalAdminMessages}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Connected Users</div>
                <div className="stat-value">{stats.connectedUsers}</div>
              </div>
            </div>

            <div className="users-section">
              <h3 className="users-section-title">Online Users</h3>
              {onlineUsers.length === 0 ? (
                <div className="users-empty">No users currently connected.</div>
              ) : (
                <div className="users-list">
                  {onlineUsers.map((u) => {
                    const isBlocked = blockedIPs.includes(u.ip);
                    return (
                      <div key={u.ip} className="user-row">
                        <div className="user-row-info">
                          <span className="user-ip">
                            {u.ip}
                            {u.isAdmin ? ' (Admin)' : ''}
                          </span>
                          <span className="user-meta">
                            {u.connections} {u.connections === 1 ? 'connection' : 'connections'}
                          </span>
                        </div>
                        {!u.isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleBlockToggle(u.ip, isBlocked)}
                            className={`block-btn${isBlocked ? ' blocked' : ''}`}
                          >
                            {isBlocked ? 'Unblock' : 'Block'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {blockedIPs.length > 0 && (
              <div className="users-section">
                <h3 className="users-section-title">Blocked IPs</h3>
                <div className="users-list">
                  {blockedIPs.map((ip) => (
                    <div key={ip} className="user-row">
                      <div className="user-row-info">
                        <span className="user-ip">{ip}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleBlockToggle(ip, true)}
                        className="block-btn blocked"
                      >
                        Unblock
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {section === 'chat' && (
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            <ChatWindow isAdmin={true} hideHeader={true} />
          </div>
        )}

        {section === 'controls' && (
          <ChatControls
            publicChatEnabled={publicChatEnabled}
            onStatusChange={setPublicChatEnabled}
          />
        )}
      </main>
    </div>
  );
}

