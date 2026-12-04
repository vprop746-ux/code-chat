export const MAX_MESSAGE_LENGTH = 2000;
export const TIMEZONE = 'Asia/Kolkata';

/**
 * Sanitizes and validates incoming chat message text.
 * Strips dangerous control characters while preserving newlines and spaces.
 */
export function validateAndSanitizeMessage(raw) {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Message must be a string.' };
  }

  // Remove null bytes and non-printable control characters (keep \n and \t)
  const cleaned = raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim();

  if (!cleaned) {
    return { valid: false, error: 'Message cannot be empty.' };
  }

  if (cleaned.length > MAX_MESSAGE_LENGTH) {
    return {
      valid: false,
      error: `Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.`,
    };
  }

  return { valid: true, message: cleaned };
}

/**
 * Formats a UTC Date into HH:MM (24-hour) in Asia/Kolkata.
 */
export function formatISTTime(dateInput) {
  const date = new Date(dateInput);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

/**
 * Formats a UTC Date into "December 4, 2026" in Asia/Kolkata.
 */
export function formatISTDate(dateInput) {
  const date = new Date(dateInput);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

/**
 * Returns YYYY-MM-DD in Asia/Kolkata for grouping messages by day.
 */
export function getISTDateKey(dateInput) {
  const date = new Date(dateInput);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

