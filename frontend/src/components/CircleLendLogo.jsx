import React from 'react';

/**
 * Custom CircleLend brand mark: two interlocking circular exchange arcs
 * representing community lending & returning in a trusted circle.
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
    {/* Top-right lending arc */}
    <path d="M19.5 10.5A7.5 7.5 0 0 0 6.2 6.8" />
    <polyline points="16.5 10.8 19.7 11.2 20.5 8" />
    {/* Bottom-left return arc */}
    <path d="M4.5 13.5A7.5 7.5 0 0 0 17.8 17.2" />
    <polyline points="7.5 13.2 4.3 12.8 3.5 16" />
    {/* Center community trust node */}
    <circle cx="12" cy="12" r="2.1" fill="currentColor" stroke="none" />
  </svg>
);

export default CircleLendLogo;
