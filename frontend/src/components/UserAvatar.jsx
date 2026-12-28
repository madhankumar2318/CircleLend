import { useState } from 'react';
import { resolveItemImageUrl } from '../utils/imageUtils';

/**
 * Circular (or custom-rounded) user avatar that renders the uploaded profile photo
 * when present and loads cleanly, or falls back to an initial-letter badge.
 */
const UserAvatar = ({
  src,
  name,
  sizeClass = 'w-10 h-10',
  textClass = 'text-sm',
  roundedClass = 'rounded-full',
  fallbackBgClass = 'bg-emerald-600',
  fallbackTextClass = 'text-white',
  fallbackLetter = 'U',
  className = '',
}) => {
  const [failedSrc, setFailedSrc] = useState('');

  const trimmedSrc = typeof src === 'string' ? src.trim() : '';
  const resolvedSrc = trimmedSrc ? resolveItemImageUrl(trimmedSrc) : '';
  const showImage = Boolean(resolvedSrc) && failedSrc !== resolvedSrc;
  const initial =
    typeof name === 'string' && name.trim().length > 0
      ? name.trim().charAt(0).toUpperCase()
      : fallbackLetter;

  return (
    <div
      className={`${sizeClass} ${roundedClass} ${fallbackBgClass} ${fallbackTextClass} overflow-hidden flex items-center justify-center font-bold ${textClass} shrink-0 select-none ${className}`.trim()}
    >
      {showImage ? (
        <img
          src={resolvedSrc}
          alt={name ? `${name}'s profile` : 'User profile'}
          onError={() => setFailedSrc(resolvedSrc)}
          className="w-full h-full object-cover"
          loading="lazy"
        />
      ) : (
        <span>{initial}</span>
      )}
    </div>
  );
};

export default UserAvatar;
