/**
 * Parse API date strings cleanly, treating naive ISO timestamps from the backend as UTC.
 */
export function parseUtcDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const isNaiveIso = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(trimmed) && !/(Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
    const normalized = isNaiveIso ? `${trimmed.replace(' ', 'T')}Z` : trimmed;
    const d = new Date(normalized);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function normalizeMeridian(str) {
  return str.replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase());
}

export function formatDateTimeAMPM(value) {
  const d = parseUtcDate(value);
  if (!d) return '';
  return normalizeMeridian(
    d.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
  );
}

export function formatTimeAMPM(value) {
  const d = parseUtcDate(value);
  if (!d) return '';
  return normalizeMeridian(
    d.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
  );
}

export function formatCsvDateTimeAMPM(value) {
  const d = parseUtcDate(value);
  if (!d) return '';
  return normalizeMeridian(
    d.toLocaleString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).replace(/,/g, '')
  );
}
