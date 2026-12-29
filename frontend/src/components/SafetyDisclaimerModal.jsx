import React from 'react';
import { X, ShieldAlert, ShieldCheck, AlertTriangle, Handshake, Camera } from 'lucide-react';
import { useScrollLock } from '../hooks/useScrollLock';

const SafetyDisclaimerModal = ({ isOpen, onClose }) => {
  useScrollLock(Boolean(isOpen));

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 !mt-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4 overscroll-contain animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="safety-disclaimer-title"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-full max-w-xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id="safety-disclaimer-title" className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white truncate">
                Safety &amp; Disclaimer
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                Simple rules to keep every lender &amp; borrower safe
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Safety and Disclaimer"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* For Lenders */}
            <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-1.5">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-bold text-xs sm:text-sm">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>For Lenders</span>
              </div>
              <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-disc pl-4 leading-relaxed">
                <li>Collect the agreed advance deposit and verify the <strong>Pickup PIN</strong> before handing over your item.</li>
                <li>Take a clear <strong>Pickup Snapshot</strong> so item condition is recorded.</li>
                <li>For costly items, check the borrower&apos;s original photo ID in person to confirm who they are, and ask for a fair deposit before handing over the item.</li>
              </ul>
            </div>

            {/* For Borrowers */}
            <div className="p-3.5 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 space-y-1.5">
              <div className="flex items-center gap-2 text-blue-700 dark:text-blue-300 font-bold text-xs sm:text-sm">
                <Camera className="w-4 h-4 shrink-0" />
                <span>For Borrowers</span>
              </div>
              <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-disc pl-4 leading-relaxed">
                <li>Inspect the item in person before paying the deposit or sharing your <strong>Pickup PIN</strong>.</li>
                <li>Take a <strong>Return Snapshot</strong> when returning so your refund is protected.</li>
                <li>Confirm you are meeting the genuine lender in person, and never give away or leave your original photo ID with anyone.</li>
              </ul>
            </div>
          </div>

          {/* Fraud Protection */}
          <div className="p-3.5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-1.5">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-bold text-xs sm:text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>How to Avoid Fraud</span>
            </div>
            <ul className="text-xs text-slate-700 dark:text-slate-300 space-y-1 list-disc pl-4 leading-relaxed">
              <li>Never share your Pickup or Return PIN on phone calls or chat before meeting face-to-face.</li>
              <li><strong>No online advance payments:</strong> CircleLend has no in-app payment system. Only pay cash or settle directly <strong>in person</strong> after seeing and checking the item.</li>
              <li>Meet in safe, busy public places and keep your bookings inside CircleLend for a verified receipt.</li>
            </ul>
          </div>

          {/* Platform Disclaimer */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1">
            <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200 font-bold text-xs sm:text-sm">
              <Handshake className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>Platform Disclaimer</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              CircleLend connects neighbors peer-to-peer and provides digital receipts, PINs, and photo records. CircleLend has <strong>no online payment gateway</strong> and does not hold cash deposits or inspect items—all payments and deposits must happen <strong>hands-on, face-to-face in real time</strong> only after both people inspect the item together.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/80 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold transition"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};

export default SafetyDisclaimerModal;
