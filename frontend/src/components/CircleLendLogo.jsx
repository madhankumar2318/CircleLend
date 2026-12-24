import React from 'react';

/**
 * Custom CircleLend brand mark: two symmetric circular exchange arrows
 * around a community trust core (borrow -> use -> return in a circle).
 */
const CircleLendLogo = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {/* Top lending arc (left -> right) */}
    <path d="M5.6 8.2A7.5 7.5 0 0 1 19.3 10.4" />
    <polyline points="16.4 9.7 19.4 10.7 20.3 7.7" />
    {/* Bottom return arc (right -> left) */}
    <path d="M18.4 15.8A7.5 7.5 0 0 1 4.7 13.6" />
    <polyline points="7.6 14.3 4.6 13.3 3.7 16.3" />
    {/* Center community trust node */}
    <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
  </svg>
);

export default CircleLendLogo;
