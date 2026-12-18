import React, { useRef } from 'react';
import { Calendar } from 'lucide-react';
import { formatDateDMY } from '../utils/dateUtils';

/**
 * Locale-independent DD-MM-YYYY date input backed by the browser's native date picker.
 * Accepts and emits ISO "YYYY-MM-DD" strings while always displaying "DD-MM-YYYY" (or "dd-mm-yyyy").
 */
const DateInputDMY = ({
  value,
  onChange,
  min,
  max,
  required = false,
  disabled = false,
  className = '',
  placeholder = 'dd-mm-yyyy',
  ariaLabel,
}) => {
  const inputRef = useRef(null);

  const openPicker = () => {
    if (disabled) return;
    try {
      inputRef.current?.showPicker?.();
    } catch {
      // Browsers without showPicker handle direct tap/click on the overlaid date input natively
    }
  };

  const formatted = value ? formatDateDMY(value) : '';

  return (
    <div
      className={`relative flex items-center justify-between gap-2 select-none focus-within:ring-2 focus-within:ring-emerald-500 ${className}`}
    >
      <span
        className={`truncate ${
          formatted
            ? ''
            : 'text-gray-400 dark:text-gray-500 font-normal'
        }`}
      >
        {formatted || placeholder}
      </span>
      <Calendar className="w-3.5 h-3.5 text-gray-400 dark:text-gray-400 shrink-0 pointer-events-none" />
      <input
        ref={inputRef}
        type="date"
        required={required}
        disabled={disabled}
        min={min}
        max={max}
        value={value || ''}
        aria-label={ariaLabel || placeholder}
        onClick={openPicker}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed dark:[color-scheme:dark]"
      />
    </div>
  );
};

export default DateInputDMY;
