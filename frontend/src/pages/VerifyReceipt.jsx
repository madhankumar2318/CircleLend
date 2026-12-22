import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  Calendar,
  MapPin,
  UserCheck,
  Coins,
  Camera,
  Clock,
  Loader2,
  Printer,
  ArrowLeft,
  BadgeCheck,
} from 'lucide-react';
import api from '../services/api';
import { formatDateDMY, formatLocalTime12h } from '../utils/dateUtils';

const formatRupees = (val) => `₹${Number(val || 0).toLocaleString('en-IN')}`;

const formatStamp = (isoDateTime) => {
  if (!isoDateTime) return 'Not recorded';
  const datePart = formatDateDMY(isoDateTime);
  const timePart = formatLocalTime12h(isoDateTime);
  if (datePart && timePart) return `${datePart}, ${timePart}`;
  return datePart || timePart || 'Not recorded';
};

const VerifyReceipt = () => {
  const { txnId } = useParams();
  const [searchParams] = useSearchParams();
  const verifyCode = searchParams.get('v') || '';

  const [state, setState] = useState({ loading: true, receipt: null, error: null });

  useEffect(() => {
    let active = true;

    const verify = async () => {
      if (!txnId || !verifyCode.trim()) {
        if (active) {
          setState({
            loading: false,
            receipt: null,
            error:
              'Verification signature is missing. Please scan the QR code directly from an Official CircleLend Rental Agreement & Receipt.',
          });
        }
        return;
      }

      try {
        const res = await api.get(
          `/requests/verify-receipt/${encodeURIComponent(txnId)}?v=${encodeURIComponent(verifyCode.trim())}`
        );
        if (active) {
          setState({ loading: false, receipt: res.data, error: null });
        }
      } catch (err) {
        if (active) {
          const msg =
            err?.response?.data?.message ||
            'Official receipt not found or verification signature is invalid.';
          setState({ loading: false, receipt: null, error: msg });
        }
      }
    };

    verify();
    return () => {
      active = false;
    };
  }, [txnId, verifyCode]);

  if (state.loading) {
    return (
      <div className="min-h-[75vh] flex flex-col items-center justify-center px-4 py-12 text-center">
        <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 mb-4">
          <Loader2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 animate-spin" />
        </div>
        <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
          Verifying Official CircleLend Receipt...
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 max-w-sm">
          Checking cryptographic signature against the CircleLend server for{' '}
          <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{txnId}</span>.
        </p>
      </div>
    );
  }

  if (state.error || !state.receipt?.verified) {
    return (
      <div className="max-w-lg mx-auto px-4 py-10 sm:py-16">
        <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800/60 rounded-3xl p-6 sm:p-8 shadow-xl text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-center justify-center">
            <ShieldAlert className="w-7 h-7 text-rose-600 dark:text-rose-400" />
          </div>
          <div>
            <span className="inline-block px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
              Verification Failed
            </span>
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white mt-3">
              Unverified or Invalid Receipt
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
              {state.error}
            </p>
          </div>
          <div className="pt-2">
            <Link
              to="/"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold transition shadow-sm"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Go to CircleLend</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const r = state.receipt;
  const isRefundSettled = r.paymentStatus === 'REFUND_SETTLED';

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 sm:py-10">
      <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70 rounded-3xl shadow-2xl overflow-hidden print:shadow-none">
        {/* Top Verified Banner */}
        <div className="bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-5 sm:px-7 sm:py-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-white/15 backdrop-blur-xs border border-white/25 shrink-0">
              <BadgeCheck className="w-7 h-7 text-white" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-emerald-100">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>CircleLend Tamper-Evident Verification</span>
              </div>
              <h1 className="text-lg sm:text-2xl font-black tracking-tight mt-0.5">
                Official Verified Receipt
              </h1>
            </div>
          </div>

          <div className="bg-white/15 backdrop-blur-xs border border-white/25 rounded-2xl px-3.5 py-2 text-left sm:text-right shrink-0">
            <div className="text-[10px] uppercase tracking-wider text-emerald-100 font-bold">
              Transaction Audit ID
            </div>
            <div className="font-mono text-sm font-black tracking-wide text-white">
              {r.txnId}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-7 space-y-5">
          {/* Status + Item Highlight */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              {r.itemCategory && (
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  {r.itemCategory}
                </span>
              )}
              <h2 className="text-xl font-black text-slate-900 dark:text-white mt-0.5">
                {r.itemTitle}
              </h2>
              <p className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-1">
                <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{r.locality}</span>
              </p>
            </div>

            <span className="inline-flex items-center gap-1.5 self-start px-3 py-1.5 rounded-full text-xs font-extrabold uppercase tracking-wide bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/60">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Return Verified & Closed</span>
            </span>
          </div>

          {/* Rental Timeline Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Rental Period</span>
              </div>
              <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white mt-1.5">
                {formatDateDMY(r.startDate)} to {formatDateDMY(r.endDate)}
              </div>
              <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                {r.totalDays} {r.totalDays === 1 ? 'Day' : 'Days'}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span>Handover Verified</span>
              </div>
              <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white mt-1.5">
                {formatStamp(r.handoverAt)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                PIN / QR Custody Start
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Return Completed</span>
              </div>
              <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white mt-1.5">
                {formatStamp(r.returnedAt)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Custody Closed Cleanly
              </div>
            </div>
          </div>

          {/* Parties */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Equipment Owner (Lender)</span>
              </div>
              <div className="text-sm font-extrabold text-slate-900 dark:text-white mt-1">
                {r.lenderName}
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span>Authorized Custodian (Borrower)</span>
              </div>
              <div className="text-sm font-extrabold text-slate-900 dark:text-white mt-1">
                {r.borrowerName}
              </div>
            </div>
          </div>

          {/* Financial Ledger Summary */}
          <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                <Coins className="w-4 h-4" />
                <span>Deposit & Rental Settlement</span>
              </span>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-600/15 text-emerald-800 dark:text-emerald-300">
                {isRefundSettled ? 'Refund Settled' : r.paymentStatus || 'Verified'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Caution Deposit
                </div>
                <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white mt-0.5">
                  {formatRupees(r.securityDeposit)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Rental Fee
                </div>
                <div className="text-sm sm:text-base font-black text-amber-600 dark:text-amber-400 mt-0.5">
                  {formatRupees(r.totalRentalFee)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700/60">
                <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                  Net Refund
                </div>
                <div className="text-sm sm:text-base font-black text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {formatRupees(r.refundAmount)}
                </div>
              </div>
            </div>
          </div>

          {/* Integrity Badges + Privacy Notice */}
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            {r.hasPickupProof && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                <Camera className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Pickup Photo Proof Recorded</span>
              </span>
            )}
            {r.hasReturnProof && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                <Camera className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span>Return Photo Proof Recorded</span>
              </span>
            )}
            {r.isContactless && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                <span>Contactless Drop-Off Handover</span>
              </span>
            )}
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-1 border-t border-slate-100 dark:border-slate-800">
            Privacy Protected: Personal phone numbers, email addresses, and street door numbers are withheld on public verification links.
          </p>

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 print:hidden">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Browse CircleLend</span>
            </Link>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Verification Proof</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default VerifyReceipt;
