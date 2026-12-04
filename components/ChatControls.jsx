'use client';

import { useState } from 'react';

export default function ChatControls({ publicChatEnabled, onStatusChange }) {
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState('');

  const handleToggle = async () => {
    const nextState = !publicChatEnabled;

    if (!nextState) {
      const confirmed = window.confirm(
        'Disable public chat? Public users will not be able to send new messages.'
      );
      if (!confirmed) return;
    }

    setError('');
    setUpdating(true);

    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ publicChatEnabled: nextState }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to update chat status.');
        return;
      }

      onStatusChange(Boolean(data.publicChatEnabled));
    } catch {
      setError('Network error while updating status.');
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="admin-content-pad">
      <h2 style={{ fontSize: 18, fontWeight: 600 }}>Chat Controls</h2>
      {error && (
        <div className="error-banner" style={{ marginTop: 12 }}>
          {error}
        </div>
      )}
      <div className="controls-card">
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
            PUBLIC CHAT STATUS
          </div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>
            {publicChatEnabled ? 'ENABLED' : 'DISABLED'}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
            {publicChatEnabled
              ? 'Anyone can send messages in the public group chat.'
              : 'Public users cannot send messages. Admin messaging remains active.'}
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggle}
          disabled={updating}
          className={`toggle-btn ${publicChatEnabled ? 'enabled' : 'disabled'}`}
        >
          {updating
            ? 'Updating...'
            : publicChatEnabled
            ? 'Disable Public Chat'
            : 'Enable Public Chat'}
        </button>
      </div>
    </div>
  );
}

