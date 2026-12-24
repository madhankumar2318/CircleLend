import React, { useRef, useState, useEffect } from 'react';
import {
  Download,
  ShieldCheck,
  CheckCircle2,
  User,
  Phone,
  Mail,
  Clock,
  Coins,
  FileCheck2,
  Loader2,
  X,
  MapPin,
} from 'lucide-react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { QRCodeCanvas } from 'qrcode.react';
import { useToast } from '../context/ToastContext';
import { useScrollLock } from '../hooks/useScrollLock';
import { formatLocalTime12h } from '../utils/dateUtils';
import {
  resolveItemImageUrl,
  handleImageError,
} from '../utils/imageUtils';
import CircleLendLogo from './CircleLendLogo';

const formatPaymentStatusLabel = (status, securityDeposit) => {
  switch ((status || '').toUpperCase()) {
    case 'REFUND_SETTLED':
      return 'Refund Settled';
    case 'ADVANCE_PAID':
      return 'Advance Held';
    case 'PENDING_HANDOVER':
      return 'Pending Handover';
    case 'FREE':
      return 'Community Free';
    default:
      return status
        ? status.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
        : securityDeposit > 0
          ? 'Escrow Held'
          : 'Community Free';
  }
};

const DigitalHandoverSlipModal = ({ isOpen, onClose, request }) => {
  useScrollLock(Boolean(isOpen && request));
  const printRef = useRef(null);
  const toast = useToast();
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [issuedIso] = useState(() => new Date().toISOString());

  // Pre-load images as Base64 Data URLs so html2canvas renders them cleanly in PDFs without CORS errors
  const [itemImageBase64, setItemImageBase64] = useState({ key: null, dataUrl: null });
  const [pickupPhotoBase64, setPickupPhotoBase64] = useState({ key: null, dataUrl: null });
  const [returnPhotoBase64, setReturnPhotoBase64] = useState({ key: null, dataUrl: null });

  const resolvedItemImg = request
    ? resolveItemImageUrl(request.itemImageUrl, request.itemCategory, request.itemTitle)
    : null;
  const resolvedPickupPhoto = request?.pickupPhotoUrl
    ? resolveItemImageUrl(request.pickupPhotoUrl)
    : null;
  const resolvedReturnPhoto = request?.returnPhotoUrl
    ? resolveItemImageUrl(request.returnPhotoUrl)
    : null;

  useEffect(() => {
    if (!isOpen || !request) return undefined;

    let isMounted = true;

    const tryFetchDataUrl = async (url) => {
      try {
        const res = await fetch(url, { mode: 'cors' });
        if (!res.ok) return null;
        const blob = await res.blob();
        if (!blob.type.startsWith('image/')) return null;
        return await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        });
      } catch {
        return null;
      }
    };

    const tryCanvasDataUrl = (url) =>
      new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth || img.width || 200;
            canvas.height = img.naturalHeight || img.height || 200;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);
            resolve(canvas.toDataURL('image/jpeg', 0.92));
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = url;
      });

    // Only convert the exact resolved item/snapshot URL itself; never overwrite a valid URL with a placeholder/category image on CORS error
    const convertToDataUrl = async (url) => {
      if (!url) return null;
      if (url.startsWith('data:')) return url;
      const fromFetch = await tryFetchDataUrl(url);
      if (fromFetch) return fromFetch;
      return tryCanvasDataUrl(url);
    };

    if (resolvedItemImg) {
      convertToDataUrl(resolvedItemImg).then((dataUrl) => {
        if (isMounted && dataUrl) {
          setItemImageBase64({ key: resolvedItemImg, dataUrl });
        }
      });
    }
    if (resolvedPickupPhoto) {
      convertToDataUrl(resolvedPickupPhoto).then((dataUrl) => {
        if (isMounted && dataUrl) {
          setPickupPhotoBase64({ key: resolvedPickupPhoto, dataUrl });
        }
      });
    }
    if (resolvedReturnPhoto) {
      convertToDataUrl(resolvedReturnPhoto).then((dataUrl) => {
        if (isMounted && dataUrl) {
          setReturnPhotoBase64({ key: resolvedReturnPhoto, dataUrl });
        }
      });
    }

    return () => {
      isMounted = false;
    };
  }, [isOpen, request, resolvedItemImg, resolvedPickupPhoto, resolvedReturnPhoto]);

  if (!isOpen || !request) return null;

  const isReturned = request.status === 'RETURNED';
  const isBorrowed = request.status === 'BORROWED' || !!request.handoverAt;
  const txnId = `SI-TXN-${String(request.id).padStart(6, '0')}`;

  const formatDate = (dateStr) => {
    if (!dateStr) return 'N/A';
    try {
      const d = new Date(dateStr);
      if (Number.isNaN(d.getTime())) return String(dateStr);
      return d.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return String(dateStr);
    }
  };

  const formatDateTime = (dateStr) => {
    if (!dateStr) return 'N/A';
    const datePart = formatDate(dateStr);
    const timePart = formatLocalTime12h(dateStr);
    if (datePart !== 'N/A' && timePart) {
      return `${datePart}, ${timePart}`;
    }
    return datePart;
  };

  const handleDownloadPdf = async () => {
    if (!printRef.current) return;
    setIsGeneratingPdf(true);

    try {
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await document.fonts.ready;
      }
      const element = printRef.current;

      // Capture section boundaries in the cloned 780px desktop print layout so multi-page PDFs never slice inside cards
      let sectionBreakRatios = [];
      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        allowTaint: false,
        backgroundColor: '#ffffff',
        logging: false,
        imageTimeout: 10000,
        windowWidth: 1024,
        onclone: (clonedDoc) => {
          const slip = clonedDoc.getElementById('shareit-printable-slip');
          if (!slip) return;
          const styleFix = clonedDoc.createElement('style');
          styleFix.textContent = `
            #shareit-printable-slip {
              -webkit-font-smoothing: antialiased;
            }
          `;
          clonedDoc.head.appendChild(styleFix);
          slip.style.backgroundColor = '#ffffff';
          slip.style.color = '#0f172a';
          slip.style.width = '780px';
          slip.style.maxWidth = '780px';
          slip.style.padding = '24px';
          slip.style.margin = '0';
          slip.style.border = 'none';
          slip.style.borderRadius = '0';
          slip.style.boxShadow = 'none';

          const slipRect = slip.getBoundingClientRect();
          if (slipRect.height > 0) {
            const sections = [...slip.querySelectorAll('[data-pdf-section="true"]')];
            sectionBreakRatios = sections.map((sec) => {
              const r = sec.getBoundingClientRect();
              return {
                topRatio: Math.max(0, (r.top - slipRect.top) / slipRect.height),
                bottomRatio: Math.min(1, (r.bottom - slipRect.top) / slipRect.height),
              };
            });
          }
        },
      });

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pdfPageWidth = pdf.internal.pageSize.getWidth();
      const pdfPageHeight = pdf.internal.pageSize.getHeight();
      const margin = 8; // 8mm clean paper margin
      const contentWidth = pdfPageWidth - margin * 2;
      const contentHeight = (canvas.height * contentWidth) / canvas.width;
      const maxSinglePageHeight = pdfPageHeight - margin * 2;

      if (contentHeight <= maxSinglePageHeight * 1.15) {
        const imgData = canvas.toDataURL('image/jpeg', 0.96);
        const scaleFactor = Math.min(1, maxSinglePageHeight / contentHeight);
        const finalWidth = contentWidth * scaleFactor;
        const finalHeight = contentHeight * scaleFactor;
        const offsetX = margin + (contentWidth - finalWidth) / 2;
        pdf.addImage(imgData, 'JPEG', offsetX, margin, finalWidth, finalHeight);
      } else {
        // Section-aware multi-page slicing so cards and text lines are never chopped in half
        const maxSlicePx = Math.floor((maxSinglePageHeight / contentHeight) * canvas.height);
        const sectionBoundsPx = sectionBreakRatios.map((s) => ({
          topPx: Math.round(s.topRatio * canvas.height),
          bottomPx: Math.round(s.bottomRatio * canvas.height),
        }));

        let startPx = 0;
        let pageIndex = 0;
        while (startPx < canvas.height - 2) {
          const targetEndPx = Math.min(canvas.height, startPx + maxSlicePx);
          let endPx = targetEndPx;

          if (targetEndPx < canvas.height && sectionBoundsPx.length > 0) {
            // Cut right before any section that straddles targetEndPx (with slight breathing room)
            const splitCandidate = sectionBoundsPx.find(
              (b) => b.topPx > startPx + 40 && b.bottomPx > targetEndPx
            );
            if (splitCandidate && splitCandidate.topPx <= targetEndPx) {
              endPx = Math.max(startPx + 60, splitCandidate.topPx - 8);
            }
          }

          const sliceHeightPx = Math.max(1, endPx - startPx);
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = sliceHeightPx;
          const ctx = sliceCanvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          ctx.drawImage(
            canvas,
            0,
            startPx,
            canvas.width,
            sliceHeightPx,
            0,
            0,
            sliceCanvas.width,
            sliceHeightPx
          );

          if (pageIndex > 0) pdf.addPage();
          const sliceHeightMm = (sliceHeightPx * contentWidth) / canvas.width;
          pdf.addImage(sliceCanvas.toDataURL('image/jpeg', 0.96), 'JPEG', margin, margin, contentWidth, sliceHeightMm);

          startPx = endPx;
          pageIndex += 1;
        }
      }

      const fileName = `CircleLend_Rental_Agreement_${txnId}.pdf`;
      pdf.save(fileName);
      toast.success('Official Rental Agreement PDF downloaded! 📄');
    } catch (err) {
      console.error('PDF Generation Failed:', err);
      toast.error('Could not download PDF directly. Opening print view instead...');
      window.print();
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const totalDays = request.totalDays || 1;
  const dailyRate = request.dailyRate || 0;
  const totalRentalFee = request.totalRentalFee || dailyRate * totalDays;
  const securityDeposit = request.securityDeposit || 0;
  const netRefund =
    request.refundAmount !== null && request.refundAmount !== undefined
      ? request.refundAmount
      : Math.max(0, securityDeposit - totalRentalFee);

  // Signed public verification URL for instant Google Lens / mobile camera verification
  const baseOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://circlelend.vercel.app';
  const qrVerificationUrl = request.receiptVerifyCode
    ? `${baseOrigin}/verify/${txnId}?v=${encodeURIComponent(request.receiptVerifyCode)}`
    : `${baseOrigin}/verify/${txnId}`;

  const effectiveLocation =
    request.dropoffLocation ||
    request.itemLocation ||
    'Neighborhood Pickup Point (Coordinated between Lender & Borrower)';

  return (
    <div className="fixed inset-0 !mt-0 z-[100] flex items-center justify-center p-3 sm:p-5 bg-black/50 backdrop-blur-sm overflow-y-auto overscroll-contain animate-fade-in print:p-0 print:bg-white print:static">
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 10mm;
          }
          body * {
            visibility: hidden !important;
          }
          #shareit-printable-slip, #shareit-printable-slip * {
            visibility: visible !important;
          }
          #shareit-printable-slip {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            box-shadow: none !important;
            background: #ffffff !important;
            color: #0f172a !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div
        className="bg-white dark:bg-slate-900 w-full max-w-3xl rounded-3xl shadow-2xl border border-gray-200 dark:border-slate-800 overflow-hidden transform transition-all flex flex-col max-h-[90vh] print:max-h-none print:my-0 print:border-none print:shadow-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Top Bar */}
        <div className="no-print flex-shrink-0 px-4 sm:px-6 py-3.5 sm:py-4 bg-slate-50 dark:bg-slate-800/80 border-b border-gray-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black shadow-xs">
              <FileCheck2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm sm:text-base text-gray-900 dark:text-white">
                Official Rental Agreement & Receipt
              </h3>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                Verified tamper-evident digital custody record
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-slate-800 transition"
            title="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Paper Document Container (Target for jsPDF / Print) */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6 print:max-h-none print:overflow-visible">
          <div
            id="shareit-printable-slip"
            ref={printRef}
            className="p-5 sm:p-6 bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-xs space-y-4 print:border-none print:p-2"
            style={{ fontFamily: 'ui-sans-serif, system-ui, -apple-system, sans-serif' }}
          >
            {/* Header: Brand, Title, Status & Scannable QR Code */}
            <div data-pdf-section="true" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b-2 border-emerald-600">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center shadow-sm shrink-0">
                    <CircleLendLogo className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-black text-xl tracking-tight text-emerald-800">
                        CircleLend
                      </span>
                      <span className="inline-block px-1.5 py-0.5 rounded-sm bg-emerald-100 text-emerald-800 font-extrabold text-[9px] uppercase tracking-wider align-middle">
                        Official
                      </span>
                    </div>
                    <p className="text-[10px] tracking-wider uppercase text-slate-500 font-bold mt-0.5">
                      Neighborhood P2P Sharing Network
                    </p>
                  </div>
                </div>

                <div className="pt-1 text-xs font-mono font-bold text-slate-700 whitespace-nowrap">
                  Transaction Audit ID:{' '}
                  <span className="text-emerald-700 font-black">{txnId}</span>
                </div>
              </div>

              {/* Scannable Verification QR Code & Status */}
              <div className="flex items-center gap-3 self-start sm:self-auto shrink-0">
                <div className="p-1.5 bg-white rounded-xl border border-slate-300 shadow-2xs flex flex-col items-center shrink-0">
                  <QRCodeCanvas
                    value={qrVerificationUrl}
                    size={96}
                    level="M"
                    includeMargin
                    bgColor="#ffffff"
                    fgColor="#0f172a"
                  />
                  <span className="text-[8.5px] font-mono text-emerald-800 font-extrabold mt-0.5 tracking-wider uppercase">
                    Scan to Verify
                  </span>
                </div>

                <div className="text-left space-y-1.5">
                  <div
                    className={`flex w-fit items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                      isReturned
                        ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                        : isBorrowed
                        ? 'bg-blue-100 text-blue-900 border border-blue-300'
                        : 'bg-amber-100 text-amber-900 border border-amber-300'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" />
                    <span>
                      {isReturned
                        ? 'Return Verified & Closed'
                        : isBorrowed
                        ? 'Active Custody Transfer'
                        : 'Rental Agreement Confirmed'}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500 font-medium">
                    Issued: {formatDateTime(issuedIso)}
                  </p>
                  <p className="text-[9px] font-mono text-slate-400">
                    Ref #{txnId}
                  </p>
                </div>
              </div>
            </div>

            {/* Document Title Banner */}
            <div data-pdf-section="true" className="text-center py-2 px-3 bg-slate-50 border border-slate-200 rounded-xl">
              <h2 className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-800">
                Peer-to-Peer Equipment Custody Agreement & Deposit Ledger
              </h2>
              <p className="text-[10px] text-slate-500 mt-0.5">
                Executed under CircleLend Community Lending & Borrowing Standards
              </p>
            </div>

            {/* Item & Schedule Details with Location Landmark */}
            <div data-pdf-section="true" className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2.5">
              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-3.5">
                <img
                  src={
                    itemImageBase64.key === resolvedItemImg && itemImageBase64.dataUrl
                      ? itemImageBase64.dataUrl
                      : resolvedItemImg
                  }
                  alt={request.itemTitle}
                  className="w-20 h-20 rounded-xl object-contain bg-white p-1 border border-slate-300 flex-shrink-0"
                  onError={(e) => handleImageError(e, request.itemCategory, request.itemTitle)}
                />

                <div className="flex-1 w-full text-center sm:text-left space-y-1.5 min-w-0">
                  <span className="text-[10px] uppercase font-black text-emerald-700 tracking-wider inline-block">
                    {request.itemCategory || 'Household & Community Equipment'}
                  </span>
                  <h3 className="font-extrabold text-base sm:text-lg text-slate-900 leading-tight">
                    {request.itemTitle}
                  </h3>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-0.5 text-xs">
                    <div className="p-2 bg-white rounded-lg border border-slate-200">
                      <span className="text-[9px] uppercase font-bold text-slate-400 block">
                        Pickup Date
                      </span>
                      <span className="font-bold text-slate-800">
                        {formatDate(request.startDate)}
                      </span>
                    </div>

                    <div className="p-2 bg-white rounded-lg border border-slate-200">
                      <span className="text-[9px] uppercase font-bold text-slate-400 block">
                        Return Due Date
                      </span>
                      <span className="font-bold text-slate-800">
                        {formatDate(request.endDate)}
                      </span>
                    </div>

                    <div className="p-2 bg-white rounded-lg border border-slate-200 col-span-2 sm:col-span-1">
                      <span className="text-[9px] uppercase font-bold text-slate-400 block">
                        Total Duration
                      </span>
                      <span className="font-bold text-emerald-800">
                        {totalDays} {totalDays === 1 ? 'Day' : 'Days'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Handover Spot / Designated Meeting Location Landmark */}
              <div className="p-2.5 bg-white rounded-lg border border-slate-200 flex items-start gap-2.5 text-xs">
                <div className="p-1.5 bg-emerald-100 rounded-md text-emerald-800 flex-shrink-0 mt-0.5">
                  <MapPin className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9px] uppercase font-black text-emerald-800 tracking-wider">
                      Handover Location & Custody Landmark
                    </span>
                    {request.isContactless && (
                      <span className="px-1.5 py-0.5 rounded-sm bg-blue-100 text-blue-800 text-[8px] font-extrabold uppercase whitespace-nowrap">
                        Contactless Drop-off
                      </span>
                    )}
                  </div>
                  <p className="font-bold text-slate-900 text-xs mt-0.5 leading-snug">
                    {effectiveLocation}
                  </p>
                  {request.dropoffNote && (
                    <p className="text-[10px] text-slate-600 italic mt-0.5">
                      Spot note: "{request.dropoffNote}"
                    </p>
                  )}
                  {request.returnDropoffLocation && (
                    <p className="text-[10px] text-blue-700 font-semibold mt-1">
                      Return Spot: {request.returnDropoffLocation} {request.returnDropoffNote ? `("${request.returnDropoffNote}")` : ''}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Identified Parties (Lender & Borrower) */}
            <div data-pdf-section="true" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                {
                  role: 'Equipment Owner (Lender)',
                  badge: 'Verified Owner',
                  name: request.ownerName || 'Verified Community Member',
                  email: request.ownerEmail || 'Email on file',
                  phone: request.ownerPhone,
                },
                {
                  role: 'Authorized Custodian (Borrower)',
                  badge: 'Identity Verified',
                  name: request.borrowerName || 'Verified Community Member',
                  email: request.borrowerEmail || 'Email on file',
                  phone: request.borrowerPhone,
                },
              ].map((party) => (
                <div key={party.role} className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-200">
                    <span className="text-[10px] uppercase font-black text-slate-500 tracking-wider">
                      {party.role}
                    </span>
                    <span className="text-[9px] font-bold text-emerald-700 inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                      <ShieldCheck className="w-3 h-3 shrink-0" />
                      {party.badge}
                    </span>
                  </div>
                  <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                    <User className="w-4 h-4 text-emerald-700 flex-shrink-0" />
                    <span className="break-words leading-snug">{party.name}</span>
                  </div>
                  <div className="text-xs text-slate-600 flex items-start gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-slate-400 flex-shrink-0 mt-0.5" />
                    <span className="break-all leading-snug">{party.email}</span>
                  </div>
                  {party.phone && (
                    <div className="text-xs text-slate-600 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                      <span className="leading-snug">{party.phone}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Financial Ledger & Security Deposit Guarantee */}
            <div data-pdf-section="true" className="p-3.5 bg-emerald-50/60 rounded-xl border border-emerald-200 space-y-2">
              <div className="flex items-center justify-between gap-2 text-emerald-950 font-bold border-b border-emerald-200 pb-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs">
                  <Coins className="w-4 h-4 text-emerald-700 shrink-0" />
                  Security Caution Deposit & Financial Ledger
                </span>
                <span className="inline-block px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wide bg-emerald-200 text-emerald-900 whitespace-nowrap">
                  {formatPaymentStatusLabel(request.paymentStatus, securityDeposit)}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono">
                <div className="p-2 bg-white rounded-lg border border-emerald-200">
                  <div className="text-[9px] uppercase font-bold text-slate-500">Daily Rate</div>
                  <div className="text-xs font-black text-slate-800 mt-0.5">₹{dailyRate}</div>
                </div>

                <div className="p-2 bg-white rounded-lg border border-emerald-200">
                  <div className="text-[9px] uppercase font-bold text-slate-500">Rental Fee ({totalDays}d)</div>
                  <div className="text-xs font-black text-rose-600 mt-0.5">₹{totalRentalFee}</div>
                </div>

                <div className="p-2 bg-white rounded-lg border border-emerald-200">
                  <div className="text-[9px] uppercase font-bold text-slate-500">Advance Deposit</div>
                  <div className="text-xs font-black text-amber-700 mt-0.5">₹{securityDeposit}</div>
                </div>

                <div className="p-2 bg-emerald-100/90 rounded-lg border border-emerald-300">
                  <div className="text-[9px] uppercase font-bold text-emerald-900">
                    {isReturned || request.paymentStatus === 'REFUND_SETTLED' ? 'Net Refund Settled' : 'Net Refund Due'}
                  </div>
                  <div className="text-xs font-black text-emerald-800 mt-0.5">₹{netRefund}</div>
                </div>
              </div>

              <p className="text-[10px] text-slate-600 italic text-center leading-normal">
                {isReturned || request.paymentStatus === 'REFUND_SETTLED'
                  ? `Advance caution deposit of ₹${securityDeposit} was held during custody. Net refund of ₹${netRefund} settled upon verified return inspection.`
                  : `Advance caution deposit of ₹${securityDeposit} is held as custodian protection. Net refund of ₹${netRefund} is released upon return inspection.`}
              </p>
            </div>

            {/* Handover & Return Verification Audit Trail */}
            <div data-pdf-section="true" className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-slate-700">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Clock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>Pickup Handover Confirmed:</span>
                </span>
                <span className="font-bold text-emerald-800 font-mono">
                  {request.handoverAt
                    ? `${formatDateTime(request.handoverAt)} (Verified via OTP/QR)`
                    : 'Pending Pickup Handover Verification'}
                </span>
              </div>

              {request.returnedAt && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-slate-700 pt-1.5 border-t border-slate-200">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                    <span>Item Return Confirmed:</span>
                  </span>
                  <span className="font-bold text-blue-800 font-mono">
                    {formatDateTime(request.returnedAt)} (Inspection Verified)
                  </span>
                </div>
              )}

              {(request.pickupConditionNote || request.returnConditionNote) && (
                <div className="pt-2 border-t border-slate-200 space-y-1 text-[11px]">
                  {request.pickupConditionNote && (
                    <p className="text-slate-600">
                      <strong>Pickup Condition Note:</strong> "{request.pickupConditionNote}"
                    </p>
                  )}
                  {request.returnConditionNote && (
                    <p className="text-slate-600">
                      <strong>Return Condition Note:</strong> "{request.returnConditionNote}"
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Condition Proof Photos (if uploaded) or Visual Inspection Verification Note */}
            {request.pickupPhotoUrl || request.returnPhotoUrl ? (
              <div data-pdf-section="true" className="space-y-2 pt-1.5 border-t border-slate-200">
                <span className="text-[10px] uppercase font-black text-slate-500 tracking-wider block">
                  Condition Verification Snapshots
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {request.pickupPhotoUrl && (
                    <div className="p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/40 text-center space-y-1.5">
                      <span className="text-[10px] font-bold text-emerald-800 block">
                        Pickup Snapshot (Condition Baseline)
                      </span>
                      <div className="w-full rounded-lg border border-emerald-200 bg-white p-1.5 flex items-center justify-center">
                        <img
                          src={
                            pickupPhotoBase64.key === resolvedPickupPhoto && pickupPhotoBase64.dataUrl
                              ? pickupPhotoBase64.dataUrl
                              : resolvedPickupPhoto
                          }
                          alt="Pickup Condition"
                          className="w-full max-h-56 sm:max-h-64 h-auto object-contain rounded-md"
                        />
                      </div>
                    </div>
                  )}

                  {request.returnPhotoUrl && (
                    <div className="p-2.5 rounded-xl border border-blue-200 bg-blue-50/40 text-center space-y-1.5">
                      <span className="text-[10px] font-bold text-blue-800 block">
                        Return Snapshot (Discharge Baseline)
                      </span>
                      <div className="w-full rounded-lg border border-blue-200 bg-white p-1.5 flex items-center justify-center">
                        <img
                          src={
                            returnPhotoBase64.key === resolvedReturnPhoto && returnPhotoBase64.dataUrl
                              ? returnPhotoBase64.dataUrl
                              : resolvedReturnPhoto
                          }
                          alt="Return Condition"
                          className="w-full max-h-56 sm:max-h-64 h-auto object-contain rounded-md"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div data-pdf-section="true" className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 text-[11px] text-slate-600 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <span>
                  <strong>Standard Physical Inspection:</strong> In-person handover and return verified with zero reported damage disputes.
                </span>
              </div>
            )}

            {/* Standard Community Rental Agreement Clauses */}
            <div data-pdf-section="true" className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1 text-[10px] text-slate-600 leading-relaxed">
              <span className="font-black uppercase tracking-wider text-slate-700 block text-[10px]">
                Standard Community Terms & Obligations:
              </span>
              <p>
                <strong>1. Custody & Care:</strong> The Borrower acknowledges receiving the item in good operational condition and agrees to exercise reasonable care during the rental period.
              </p>
              <p>
                <strong>2. Deposit & Settlement:</strong> The security deposit serves as surety against loss or damage. Upon return in verified satisfactory condition, the net refund balance is settled promptly.
              </p>
              <p>
                <strong>3. Timely Restitution:</strong> The borrower agrees to return the item on or before <strong>{formatDate(request.endDate)}</strong>. Any extension must be requested and accepted through the platform.
              </p>
            </div>

            {/* Dual Digital Signatures & Security Seal */}
            <div data-pdf-section="true" className="space-y-2.5 pt-1 border-t-2 border-slate-200">
              <div className="grid grid-cols-2 gap-3.5 pt-2">
                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 text-center space-y-1">
                  <span className="text-[9px] uppercase font-bold text-slate-400 block">
                    Lender Digital Signature
                  </span>
                  <div className="font-serif italic font-bold text-slate-800 text-sm border-b border-dashed border-slate-300 pb-1.5">
                    {request.ownerName || 'Equipment Owner'}
                  </div>
                  <div className="text-[8px] font-mono text-emerald-700 font-semibold">
                    E-Signed via CircleLend Protocol
                  </div>
                </div>

                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 text-center space-y-1">
                  <span className="text-[9px] uppercase font-bold text-slate-400 block">
                    Borrower Digital Signature
                  </span>
                  <div className="font-serif italic font-bold text-slate-800 text-sm border-b border-dashed border-slate-300 pb-1.5">
                    {request.borrowerName || 'Custodian Borrower'}
                  </div>
                  <div className="text-[8px] font-mono text-emerald-700 font-semibold">
                    E-Signed via CircleLend Protocol
                  </div>
                </div>
              </div>

              <div className="text-center pt-1 text-[9px] text-slate-400 font-mono flex items-center justify-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>Tamper-evident record &bull; Cryptographically referenced Ref #{txnId} &bull; CircleLend Verified</span>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Bottom Action Controls */}
        <div className="no-print p-4 sm:p-5 bg-slate-50 dark:bg-slate-800/80 border-t border-gray-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 bg-gray-200 dark:bg-slate-700 hover:bg-gray-300 dark:hover:bg-slate-600 text-gray-800 dark:text-white rounded-xl text-xs font-bold transition"
          >
            Close
          </button>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 disabled:opacity-50 text-white rounded-xl text-xs font-black shadow-md shadow-emerald-600/20 transition"
            >
              {isGeneratingPdf ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating Official PDF...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Download PDF Receipt & Agreement
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DigitalHandoverSlipModal;
