/**
 * Formats a date string ("YYYY-MM-DD" or ISO timestamp) into "DD-MM-YYYY".
 */
export const formatDateDMY = (dateStr) => {
  if (!dateStr) return '';
  if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    const [y, m, d] = dateStr.slice(0, 10).split('-');
    return `${d}-${m}-${y}`;
  }
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
};

/**
 * Returns today's local calendar date in "YYYY-MM-DD" format.
 */
export const getLocalTodayIso = () => {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

/**
 * Formats chat timestamp cleanly in local 12-hour h:mm AM/PM format.
 */
export function formatChatTime(raw) {
  if (!raw) return '';
  const utc =
    typeof raw === 'string' && !raw.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(raw)
      ? `${raw}Z`
      : raw;
  const d = new Date(utc);
  if (Number.isNaN(d.getTime())) return '';
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h % 12 || 12}:${m} ${h >= 12 ? 'PM' : 'AM'}`;
}
