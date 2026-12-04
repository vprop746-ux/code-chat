'use client';

import React, { useState } from 'react';
import { formatISTTime } from '@/lib/validation';

const Message = React.memo(function Message({ msg, canDelete = false, onDelete }) {
  const [copied, setCopied] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleCopy = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(msg.message);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = msg.message;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard errors
    }
  };

  const timeLabel = formatISTTime(msg.createdAt);

  const handleDeleteClick = async () => {
    if (deleting || !onDelete) return;
    if (!window.confirm('Do you want to delete?')) return;
    setDeleting(true);
    await onDelete(msg._id);
    setDeleting(false);
  };

  return (
    <div
      className={`message-card${msg.isAdmin ? ' is-admin' : ''}${
        msg.pending ? ' is-pending' : ''
      }`}
    >
      {(msg.isAdmin || (canDelete && !msg.pending)) && (
        <div className="message-top">
          <div className="message-top-left">
            {msg.isAdmin && <div className="admin-badge">ADMIN</div>}
            {msg.isAdmin && msg.description && (
              <span className="message-description">{msg.description}</span>
            )}
          </div>
          {canDelete && !msg.pending && (
            <button
              type="button"
              onClick={handleDeleteClick}
              disabled={deleting}
              className="delete-btn"
              aria-label="Delete message"
            >
              {deleting ? 'Deleting...' : 'Delete'}
            </button>
          )}
        </div>
      )}
      <div className="message-text">{msg.message}</div>
      <div className="message-footer">
        <span className="message-time">{timeLabel}</span>
        <button
          type="button"
          onClick={handleCopy}
          className={`copy-btn${copied ? ' copied' : ''}`}
          aria-label="Copy message"
        >
          {copied ? 'Copied!' : 'Copy'}
        </button>
      </div>
    </div>
  );
});

export default Message;

