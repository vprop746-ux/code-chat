'use client';

import { useRef, useState } from 'react';
import { MAX_MESSAGE_LENGTH } from '@/lib/validation';

export default function MessageInput({
  disabled,
  disabledNotice,
  onSend,
  error,
  isAdmin = false,
}) {
  const [text, setText] = useState('');
  const [description, setDescription] = useState('');
  const textareaRef = useRef(null);

  const adjustHeight = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  };

  const submit = () => {
    if (disabled) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    onSend(trimmed, isAdmin ? description.trim() : '');
    setText('');
    setDescription('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="chat-input-area">
      <div className="chat-input-inner">
        {disabled && disabledNotice && (
          <div className="disabled-notice">{disabledNotice}</div>
        )}
        {error && <div className="error-banner">{error}</div>}
        {isAdmin && (
          <input
            type="text"
            className="admin-desc-input"
            value={description}
            maxLength={200}
            placeholder="Optional description (shown at top of message)..."
            onChange={(e) => setDescription(e.target.value)}
          />
        )}
        <div className={`input-box${disabled ? ' disabled' : ''}`}>
          <textarea
            ref={textareaRef}
            className="chat-textarea"
            rows={1}
            value={text}
            disabled={disabled}
            maxLength={MAX_MESSAGE_LENGTH}
            placeholder="Message the group..."
            onChange={(e) => {
              setText(e.target.value);
              adjustHeight();
            }}
            onKeyDown={handleKeyDown}
          />
          <button
            type="button"
            className="send-btn"
            disabled={disabled || !text.trim()}
            onClick={submit}
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}

