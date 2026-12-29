import React, { useState, useEffect } from 'react';
import { formatDateDMY, formatLocalTime12h, getLocalTodayIso } from '../utils/dateUtils';
import GentleReminderButton from '../components/GentleReminderButton';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useScrollLock } from '../hooks/useScrollLock';
import {
  Package,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle,
  CheckCircle2,
  XCircle,
  RotateCcw,
  PlusCircle,
  Calendar,
  Clock,
  User,
  Trash2,
  MessageSquare,
  Star,
  KeyRound,
  ShieldCheck,
  AlertTriangle,
  Camera,
  RefreshCw,
  QrCode,
  FileText,
  Heart,
  Bell,
  Building2,
  PackageCheck,
  Coins,
  Upload,
  X,
  Lock,
} from 'lucide-react';
import ChatModal from '../components/ChatModal';
import ReviewModal from '../components/ReviewModal';
import ConditionProofModal from '../components/ConditionProofModal';
import ExtendReturnModal from '../components/ExtendReturnModal';
import HandoverQrModal from '../components/HandoverQrModal';
import QrScannerModal from '../components/QrScannerModal';
const DigitalHandoverSlipModal = React.lazy(() => import('../components/DigitalHandoverSlipModal'));
import QuickReborrowModal from '../components/QuickReborrowModal';
import ContactlessDropoffModal from '../components/ContactlessDropoffModal';
import ContactlessCollectModal from '../components/ContactlessCollectModal';
import ScrollableStrip from '../components/ScrollableStrip';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { resolveItemImageUrl, handleImageError } from '../utils/imageUtils';
import TrustBadge from '../components/TrustBadge';
import UserAvatar from '../components/UserAvatar';
import { DashboardRowSkeleton } from '../components/SkeletonCard';
import { compressImage } from '../utils/imageCompressor';

/** Computes due-date status from an endDate string */
const getDueDateStatus = (endDate) => {
  if (!endDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const end = new Date(endDate);
  end.setHours(0, 0, 0, 0);
  const diffDays = Math.round((end - today) / (1000 * 60 * 60 * 24));

  if (diffDays > 1) return { type: 'ok', label: `${diffDays} days remaining`, color: 'green' };
  if (diffDays === 1) return { type: 'ok', label: '1 day remaining', color: 'green' };
  if (diffDays === 0) return { type: 'due', label: 'Due Today', color: 'amber' };
  return { type: 'overdue', label: `Overdue by ${Math.abs(diffDays)} day(s)`, color: 'red' };
};

/** Color-coded due-date countdown badge shown on ACCEPTED requests */
const DueDateBadge = ({ endDate }) => {
  const status = getDueDateStatus(endDate);
  if (!status) return null;

  const colorMap = {
    green: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60',
    amber: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60',
    red: 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800/60',
  };
  const iconMap = {
    green: <Clock className="w-3 h-3" />,
    amber: <AlertTriangle className="w-3 h-3" />,
    red: <AlertTriangle className="w-3 h-3" />,
  };

  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${colorMap[status.color]}`}
    >
      {iconMap[status.color]}
      {status.label}
    </span>
  );
};

/** Financial Breakdown and Caution Deposit Refund Settlement card */
const FinancialSummaryCard = ({ req, isLender, onSettleRefund, isSettling }) => {
  const hasFinance = (req?.securityDeposit && req.securityDeposit > 0) || (req?.dailyRate && req.dailyRate > 0);
  if (!hasFinance) return null;

  const deposit = req.securityDeposit || 0;
  const rate = req.dailyRate || 0;
  const days = req.totalDays || 1;
  const fee = req.totalRentalFee || (rate * days);
  const refund = req.refundAmount ?? Math.max(0, deposit - fee);
  const status = req.paymentStatus || 'FREE';

  return (
    <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 border border-slate-300 dark:border-slate-700/70 rounded-xl space-y-2.5 text-xs shadow-2xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-300/80 dark:border-slate-700/60 pb-2">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-indigo-600 text-white rounded-lg flex-shrink-0 shadow-2xs">
            <Coins className="w-3.5 h-3.5" />
          </div>
          <div>
            <span className="font-extrabold text-slate-900 dark:text-slate-100">
              Pricing & Caution Deposit
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-1.5 font-medium">
              ({rate > 0 ? `₹${rate}/day` : 'Free Daily Use'} &bull; ₹{deposit} Advance)
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {status === 'REFUND_SETTLED' ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700">
              <CheckCircle2 className="w-3 h-3" />
              Refund Settled (₹{refund})
            </span>
          ) : status === 'ADVANCE_PAID' ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border border-blue-300 dark:border-blue-700">
              <ShieldCheck className="w-3 h-3" />
              Advance Held (₹{deposit})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200 border border-amber-300 dark:border-amber-700">
              <Clock className="w-3 h-3" />
              Advance Due at Pickup (₹{deposit})
            </span>
          )}
        </div>
      </div>

      {/* Grid of values */}
      <div className="grid grid-cols-3 gap-2.5 text-center font-mono">
        <div className="p-2.5 bg-slate-100 dark:bg-slate-900/70 rounded-xl border border-slate-300 dark:border-slate-700/60 shadow-2xs flex flex-col items-center justify-center gap-0.5">
          <div className="text-[10px] uppercase font-bold tracking-wide text-slate-600 dark:text-gray-400">Advance Deposit</div>
          <div className="text-sm font-black text-slate-900 dark:text-slate-100">₹{deposit}</div>
        </div>
        <div className="p-2.5 bg-rose-50 dark:bg-slate-900/70 rounded-xl border border-rose-200 dark:border-slate-700/60 shadow-2xs flex flex-col items-center justify-center gap-0.5">
          <div className="text-[10px] uppercase font-bold tracking-wide text-rose-700 dark:text-gray-400">Rental Fee ({days}d)</div>
          <div className="text-sm font-black text-rose-700 dark:text-rose-400">₹{fee}</div>
        </div>
        <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/60 rounded-xl border border-emerald-300 dark:border-emerald-800 shadow-2xs flex flex-col items-center justify-center gap-0.5">
          <div className="text-[10px] uppercase font-bold tracking-wide text-emerald-700 dark:text-emerald-300">Net Refund</div>
          <div className="text-sm font-black text-emerald-800 dark:text-emerald-300">₹{refund}</div>
        </div>
      </div>

      {/* Explanatory subtitle and lender settlement button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-[11px] text-gray-600 dark:text-gray-300">
        <p className="italic">
          {status === 'REFUND_SETTLED'
            ? `Net balance of ₹${refund} has been settled and returned to the borrower.`
            : status === 'ADVANCE_PAID'
            ? `₹${deposit} advance held in trust. ₹${refund} will be refunded upon verified return.`
            : `Borrower pays ₹${deposit} advance caution deposit to owner during pickup handover.`}
        </p>

        {isLender && req.status === 'RETURNED' && status !== 'REFUND_SETTLED' && (
          <button
            type="button"
            onClick={() => onSettleRefund(req.id, refund)}
            disabled={isSettling}
            className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-xs transition whitespace-nowrap self-end sm:self-auto"
          >
            {isSettling ? 'Settling...' : `Confirm ₹${refund} Refund Paid`}
          </button>
        )}
      </div>
    </div>
  );
};

const Dashboard = () => {
  const { user } = useAuth();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('lender'); // 'lender' | 'borrower' | 'saved'
  const [myItems, setMyItems] = useState([]);
  const [receivedRequests, setReceivedRequests] = useState([]);
  const [myBorrowRequests, setMyBorrowRequests] = useState([]);
  const [savedItems, setSavedItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedChatRequest, setSelectedChatRequest] = useState(null);
  const [selectedReviewRequest, setSelectedReviewRequest] = useState(null);
  const [selectedReborrowRequest, setSelectedReborrowRequest] = useState(null);
  const [cancelBookingTarget, setCancelBookingTarget] = useState(null);
  const [cancellingBooking, setCancellingBooking] = useState(false);

  // In-App Screen PIN verification states
  const [pinInputs, setPinInputs] = useState({});
  const [returnPinInputs, setReturnPinInputs] = useState({});
  const [verifyingId, setVerifyingId] = useState(null);
  const [verifyingReturnId, setVerifyingReturnId] = useState(null);

  // Condition Proof states
  const [pickupPhotos, setPickupPhotos] = useState({});
  const [pickupNotes, setPickupNotes] = useState({});
  const [returnPhotos, setReturnPhotos] = useState({});
  const [returnNotes, setReturnNotes] = useState({});
  const [uploadingPickupPhoto, setUploadingPickupPhoto] = useState({});
  const [uploadingReturnPhoto, setUploadingReturnPhoto] = useState({});
  const [selectedProofRequest, setSelectedProofRequest] = useState(null);
  const [isScrollingTabs, setIsScrollingTabs] = useState(false);
  const [selectedExtendRequest, setSelectedExtendRequest] = useState(null);
  const [sendingReminderId, setSendingReminderId] = useState(null);
  const [qrModalData, setQrModalData] = useState({ isOpen: false, request: null, type: 'pickup' });
  const [scannerModalData, setScannerModalData] = useState({ isOpen: false, request: null, type: 'pickup' });
  const [slipModalData, setSlipModalData] = useState({ isOpen: false, request: null });
  const [dropoffModalData, setDropoffModalData] = useState({ isOpen: false, request: null, mode: 'pickup' });
  const [collectModalData, setCollectModalData] = useState({ isOpen: false, request: null, mode: 'pickup' });
  const [settlingRefundId, setSettlingRefundId] = useState(null);

  // Edit Photo Modal State
  const [editingPhotoItem, setEditingPhotoItem] = useState(null);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [deletingItem, setDeletingItem] = useState(null);
  useScrollLock(Boolean(editingPhotoItem || deletingItem || cancelBookingTarget));
  const [deletingLoading, setDeletingLoading] = useState(false);

  const handleOpenPhotoEdit = (item) => {
    setEditingPhotoItem(item);
    setPhotoFile(null);
    setPhotoPreview(item.imageUrl || '');
  };

  const handleClosePhotoEdit = () => {
    setEditingPhotoItem(null);
    setPhotoFile(null);
    setPhotoPreview('');
  };

  const handlePhotoFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (!file.type.startsWith('image/')) {
        toast.error('Please select a valid image file (PNG, JPG, WEBP)');
        return;
      }
      setPhotoFile(file);
      setPhotoPreview(URL.createObjectURL(file));
    }
  };

  const handleSavePhoto = async () => {
    if (!editingPhotoItem) return;
    if (!photoFile) {
      toast.info('Please select a new photo from your device to update.');
      return;
    }
    setSavingPhoto(true);
    try {
      const compressedFile = await compressImage(photoFile, { maxWidth: 1280, maxHeight: 1280, quality: 0.75 });
      const uploadData = new FormData();
      uploadData.append('file', compressedFile);
      const res = await api.post('/files/upload', uploadData, { timeout: 45000 });
      const finalUrl = res.data.fileUrl;

      await api.put(`/items/${editingPhotoItem.id}`, {
        title: editingPhotoItem.title,
        description: editingPhotoItem.description || '',
        category: editingPhotoItem.category,
        imageUrl: finalUrl,
        location: editingPhotoItem.location,
        pincode: editingPhotoItem.pincode || null,
        state: editingPhotoItem.state || null,
        district: editingPhotoItem.district || null,
        town: editingPhotoItem.town || null,
        latitude: editingPhotoItem.latitude,
        longitude: editingPhotoItem.longitude,
        dailyRate: editingPhotoItem.dailyRate,
        securityDeposit: editingPhotoItem.securityDeposit,
      });
      toast.success('📸 Item photo updated successfully!');
      setMyItems((prev) =>
        prev.map((it) => (it.id === editingPhotoItem.id ? { ...it, imageUrl: finalUrl } : it))
      );
      handleClosePhotoEdit();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update photo');
    } finally {
      setSavingPhoto(false);
    }
  };

  const fetchDashboardData = async (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    try {
      const [itemsRes, receivedRes, borrowedRes, savedRes] = await Promise.all([
        api.get('/items/my-items'),
        api.get('/requests/received'),
        api.get('/requests/borrowed'),
        api.get('/favorites'),
      ]);
      setMyItems(itemsRes.data);
      setReceivedRequests(receivedRes.data);
      setMyBorrowRequests(borrowedRes.data);
      setSavedItems(savedRes.data || []);
    } catch (err) {
      console.error('Failed to load dashboard data', err);
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveFavorite = async (itemId) => {
    try {
      await api.post(`/favorites/${itemId}/toggle`);
      setSavedItems((prev) => prev.filter((item) => item.id !== itemId));
      toast.info('Item removed from saved list.');
    } catch {
      toast.error('Failed to remove item from saved list.');
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const [updatingStatusId, setUpdatingStatusId] = useState(null);
  const updatingStatusRef = React.useRef(new Set());

  const handleUpdateStatus = async (requestId, status) => {
    if (updatingStatusRef.current.has(requestId)) return;
    updatingStatusRef.current.add(requestId);
    setUpdatingStatusId(requestId);
    try {
      await api.patch(`/requests/${requestId}/status`, { status });
      toast.success(`Request ${status.toLowerCase()} successfully!`);
      fetchDashboardData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update request status');
    } finally {
      updatingStatusRef.current.delete(requestId);
      setUpdatingStatusId(null);
    }
  };

  const handleConfirmCancelBooking = async () => {
    if (!cancelBookingTarget?.req) return;
    setCancellingBooking(true);
    try {
      await api.patch(`/requests/${cancelBookingTarget.req.id}/status`, { status: 'CANCELLED' });
      toast.success('Booking cancelled — item dates are now available again.');
      setCancelBookingTarget(null);
      fetchDashboardData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to cancel booking');
    } finally {
      setCancellingBooking(false);
    }
  };

  const [extendingRequestId, setExtendingRequestId] = useState(null);

  const handleQuick1DayExtension = async (req) => {
    if (!req?.endDate) return;
    const current = new Date(req.endDate);
    current.setDate(current.getDate() + 1);
    const newEndDate = current.toISOString().split('T')[0];

    const feeText = req.dailyRate > 0 ? ` (+₹${req.dailyRate} rental fee)` : '';
    setExtendingRequestId(req.id);
    try {
      await api.post(`/requests/${req.id}/extend`, {
        newEndDate,
        reason: 'Quick 1-day extension requested via dashboard',
      });
      toast.success(`⚡ 1-Day extension requested until ${newEndDate}${feeText}! Lender notified. ⏳`);
      fetchDashboardData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to request 1-day extension. Check date conflicts.');
    } finally {
      setExtendingRequestId(null);
    }
  };

  const handleCancelExtension = async (requestId) => {
    try {
      await api.post(`/requests/${requestId}/extend/cancel`);
      toast.info('Extension request cancelled.');
      fetchDashboardData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to cancel extension request.');
    }
  };

  const handleRespondExtension = async (requestId, approve) => {
    try {
      await api.post(`/requests/${requestId}/extend/respond`, { approve });
      toast.success(approve ? 'Extension approved!' : 'Extension declined.');
      fetchDashboardData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update extension status');
    }
  };

  const handleSendReturnReminder = async (requestId, borrowerName) => {
    setSendingReminderId(requestId);
    try {
      const res = await api.post(`/requests/${requestId}/send-reminder`);
      toast.success(`⏰ Gentle return reminder sent to ${borrowerName || 'borrower'}!`);
      setReceivedRequests((prev) =>
        prev.map((r) => (r.id === requestId ? { ...r, lastReminderSentAt: res.data.lastReminderSentAt } : r))
      );
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send return reminder.');
    } finally {
      setSendingReminderId(null);
    }
  };

  const handlePinChange = (requestId, value) => {
    const clean = value.replace(/\D/g, '').slice(0, 6);
    setPinInputs((prev) => ({ ...prev, [requestId]: clean }));
  };

  const handleReturnPinChange = (requestId, value) => {
    const clean = value.replace(/\D/g, '').slice(0, 6);
    setReturnPinInputs((prev) => ({ ...prev, [requestId]: clean }));
  };

  const handlePhotoUpload = async (requestId, file, type) => {
    if (!file) return;
    const setUploading = type === 'pickup' ? setUploadingPickupPhoto : setUploadingReturnPhoto;
    const setPhotos = type === 'pickup' ? setPickupPhotos : setReturnPhotos;

    setUploading((prev) => ({ ...prev, [requestId]: true }));
    try {
      // Compress image client-side to keep DB small and free
      const compressedFile = await compressImage(file, { maxWidth: 1280, maxHeight: 1280, quality: 0.75 });
      const formData = new FormData();
      formData.append('file', compressedFile);

      const res = await api.post('/files/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const url = res.data?.fileUrl;
      setPhotos((prev) => ({ ...prev, [requestId]: url }));
      toast.success('Condition photo uploaded! 📸');
    } catch {
      toast.error('Failed to upload condition photo. Please try again.');
    } finally {
      setUploading((prev) => ({ ...prev, [requestId]: false }));
    }
  };

  const handleVerifyPickup = async (requestId, overridePin = null) => {
    const pin = overridePin || pinInputs[requestId];
    if (!pin || (pin.length !== 6 && pin.length !== 4)) {
      toast.warning('Please enter a valid 6-digit PIN');
      return;
    }
    setVerifyingId(requestId);
    try {
      await api.post(`/requests/${requestId}/verify-pickup`, {
        otp: pin,
        photoUrl: pickupPhotos[requestId] || '',
        conditionNote: pickupNotes[requestId] || '',
      });
      setPinInputs((prev) => ({ ...prev, [requestId]: '' }));
      toast.success('Pickup verified! Handover complete. 🎉');
      fetchDashboardData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Invalid Pickup PIN. Please check with borrower.');
    } finally {
      setVerifyingId(null);
    }
  };

  const handleVerifyReturn = async (requestId, overridePin = null) => {
    const pin = overridePin || returnPinInputs[requestId];
    if (!pin || (pin.length !== 6 && pin.length !== 4)) {
      toast.warning('Please enter a valid 6-digit PIN');
      return;
    }
    setVerifyingReturnId(requestId);
    try {
      await api.post(`/requests/${requestId}/verify-return`, {
        otp: pin,
        photoUrl: returnPhotos[requestId] || '',
        conditionNote: returnNotes[requestId] || '',
      });
      setReturnPinInputs((prev) => ({ ...prev, [requestId]: '' }));
      toast.success('Return verified! Item returned successfully. 🛡️');
      fetchDashboardData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Invalid Return PIN. Please check with borrower.');
    } finally {
      setVerifyingReturnId(null);
    }
  };

  const handleSettleRefund = async (requestId, refundAmount = null) => {
    setSettlingRefundId(requestId);
    try {
      await api.post(`/requests/${requestId}/settle-refund`, { refundAmount });
      toast.success('Net refund settled and marked as returned to borrower! 💰');
      fetchDashboardData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to settle refund');
    } finally {
      setSettlingRefundId(null);
    }
  };

  const handleScannerSuccess = (scannedPin) => {
    const { request, type } = scannerModalData;
    if (!request) return;
    setScannerModalData({ isOpen: false, request: null, type: 'pickup' });
    if (type === 'pickup') {
      setPinInputs((prev) => ({ ...prev, [request.id]: scannedPin }));
      handleVerifyPickup(request.id, scannedPin);
    } else {
      setReturnPinInputs((prev) => ({ ...prev, [request.id]: scannedPin }));
      handleVerifyReturn(request.id, scannedPin);
    }
  };

  const handleDeleteItem = async (itemId) => {
    try {
      await api.delete(`/items/${itemId}`);
      toast.success('Listing deleted.');
      fetchDashboardData();
    } catch {
      toast.error('Failed to delete item');
    }
  };

  const getPickupGate = (req, allRequests) => {
    const todayIso = getLocalTodayIso();
    const isFuture = Boolean(req.startDate && req.startDate > todayIso);
    const activeCustodyBooking = (allRequests || []).find(
      (other) =>
        other.id !== req.id &&
        other.itemId === req.itemId &&
        other.status === 'ACCEPTED' &&
        Boolean(other.handoverAt) &&
        !other.returnedAt
    );
    return {
      isFuture,
      hasActiveCustody: Boolean(activeCustodyBooking),
      activeBorrowerName: activeCustodyBooking?.borrowerName || 'another neighbor',
      locked: isFuture || Boolean(activeCustodyBooking),
    };
  };

  const getStatusBadge = (status, handoverAt, startDate) => {
    switch (status) {
      case 'PENDING':
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300">Pending Approval</span>;
      case 'ACCEPTED':
        if (handoverAt) {
          return (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full bg-blue-100 dark:bg-blue-950/70 text-blue-800 dark:text-blue-300">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              In Use (Handed Over)
            </span>
          );
        }
        if (startDate && startDate > getLocalTodayIso()) {
          return (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/70 whitespace-nowrap shrink-0">
              <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              Upcoming &bull; {formatDateDMY(startDate)}
            </span>
          );
        }
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 whitespace-nowrap shrink-0">
            <KeyRound className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            Ready for Pickup
          </span>
        );
      case 'REJECTED':
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-red-100 dark:bg-red-950/70 text-red-800 dark:text-red-300">Rejected</span>;
      case 'RETURNED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full bg-purple-100 dark:bg-purple-950/70 text-purple-800 dark:text-purple-300">
            <CheckCircle2 className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
            Returned & Verified
          </span>
        );
      case 'CANCELLED':
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-gray-100 dark:bg-slate-800 text-gray-800 dark:text-gray-300">Cancelled</span>;
      default:
        return <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-gray-100 dark:bg-slate-800 text-gray-800 dark:text-gray-300">{status}</span>;
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        <div className="space-y-2">
          <div className="h-8 bg-slate-200 dark:bg-slate-800 rounded-xl w-48 animate-pulse" />
          <div className="h-4 bg-slate-100 dark:bg-slate-800/60 rounded-lg w-72 animate-pulse" />
        </div>
        <div className="flex gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="h-10 bg-slate-200 dark:bg-slate-800 rounded-xl w-36 animate-pulse" />
          <div className="h-10 bg-slate-100 dark:bg-slate-800/60 rounded-xl w-36 animate-pulse" />
          <div className="h-10 bg-slate-100 dark:bg-slate-800/60 rounded-xl w-36 animate-pulse" />
        </div>
        <div className="space-y-4">
          <DashboardRowSkeleton />
          <DashboardRowSkeleton />
          <DashboardRowSkeleton />
        </div>
      </div>
    );
  }

  return (
    <>
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 sm:space-y-8">
      {/* Dashboard Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white tracking-tight">My Dashboard</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Manage your items as a Lender and your requests as a Borrower
          </p>
        </div>
        <Link
          to="/add-item"
          className="inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2.5 rounded-xl shadow-xs text-sm transition w-full sm:w-auto"
        >
          <PlusCircle className="w-4 h-4" />
          List New Item
        </Link>
      </div>

      {/* Tabs */}
      {(() => {
        const isHistoryReq = (r) =>
          r.status === 'RETURNED' || r.status === 'REJECTED' || r.status === 'CANCELLED' || Boolean(r.returnedAt);
        const activeLenderCount = receivedRequests.filter((r) => !isHistoryReq(r)).length;
        const activeBorrowerCount = myBorrowRequests.filter((r) => !isHistoryReq(r)).length;
        const historyCount =
          receivedRequests.filter(isHistoryReq).length + myBorrowRequests.filter(isHistoryReq).length;

        const selectDashboardTab = (tabKey, e) => {
          setActiveTab(tabKey);
          e?.currentTarget?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        };

        const inactiveTabClass = isScrollingTabs
          ? 'border-transparent text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 dark:bg-emerald-500/10'
          : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 hover:bg-slate-100/70 dark:hover:bg-slate-800/50';

        return (
          <ScrollableStrip
            ariaLabel="Dashboard sections"
            wrapperClassName="pb-1"
            className="flex border-b border-gray-200 dark:border-slate-800 gap-2 sm:gap-5"
            onScrollingChange={setIsScrollingTabs}
          >
            <button
              type="button"
              onClick={(e) => selectDashboardTab('lender', e)}
              className={`flex items-center gap-1.5 sm:gap-2 px-3 py-2.5 rounded-t-xl text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap flex-shrink-0 transition-colors duration-200 ${
                activeTab === 'lender'
                  ? 'border-emerald-500 text-emerald-700 dark:text-emerald-300 bg-emerald-50/90 dark:bg-emerald-950/50'
                  : inactiveTabClass
              }`}
            >
              <ArrowUpRight className="w-4 h-4 shrink-0" />
              <span>Lending</span>
              <span
                className={`ml-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold transition-colors ${
                  activeTab === 'lender'
                    ? 'bg-emerald-600/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                    : 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300'
                }`}
              >
                {myItems.length} items / {activeLenderCount} active
              </span>
            </button>

            <button
              type="button"
              onClick={(e) => selectDashboardTab('borrower', e)}
              className={`flex items-center gap-1.5 sm:gap-2 px-3 py-2.5 rounded-t-xl text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap flex-shrink-0 transition-colors duration-200 ${
                activeTab === 'borrower'
                  ? 'border-sky-500 text-sky-700 dark:text-sky-300 bg-sky-50/90 dark:bg-sky-950/50'
                  : inactiveTabClass
              }`}
            >
              <ArrowDownLeft className="w-4 h-4 shrink-0" />
              <span>Borrowing</span>
              <span
                className={`ml-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold transition-colors ${
                  activeTab === 'borrower'
                    ? 'bg-sky-600/15 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
                    : 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300'
                }`}
              >
                {activeBorrowerCount} active
              </span>
            </button>

            <button
              type="button"
              onClick={(e) => selectDashboardTab('history', e)}
              className={`flex items-center gap-1.5 sm:gap-2 px-3 py-2.5 rounded-t-xl text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap flex-shrink-0 transition-colors duration-200 ${
                activeTab === 'history'
                  ? 'border-purple-500 text-purple-700 dark:text-purple-300 bg-purple-50/90 dark:bg-purple-950/50'
                  : inactiveTabClass
              }`}
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span>History</span>
              <span
                className={`ml-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold transition-colors ${
                  activeTab === 'history'
                    ? 'bg-purple-600/15 text-purple-700 dark:bg-purple-500/20 dark:text-purple-300'
                    : 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300'
                }`}
              >
                {historyCount}
              </span>
            </button>

            <button
              type="button"
              onClick={(e) => selectDashboardTab('saved', e)}
              className={`flex items-center gap-1.5 sm:gap-2 px-3 py-2.5 rounded-t-xl text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap flex-shrink-0 transition-colors duration-200 ${
                activeTab === 'saved'
                  ? 'border-rose-500 text-rose-600 dark:text-rose-300 bg-rose-50/90 dark:bg-rose-950/50'
                  : inactiveTabClass
              }`}
            >
              <Heart className={`w-4 h-4 shrink-0 ${activeTab === 'saved' ? 'fill-rose-500 stroke-rose-500' : ''}`} />
              <span>Saved Items</span>
              <span
                className={`ml-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold transition-colors ${
                  activeTab === 'saved'
                    ? 'bg-rose-600/15 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                    : 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-gray-300'
                }`}
              >
                {savedItems.length}
              </span>
            </button>
          </ScrollableStrip>
        );
      })()}

      {/* Lender View */}
      {activeTab === 'lender' && (
        <div className="space-y-8 sm:space-y-10">
          {/* Incoming Borrow Requests */}
          <div className="space-y-4">
            <h2 className="text-lg sm:text-xl font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
              <Clock className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              Incoming Requests For Your Items
            </h2>

            {receivedRequests.filter((r) => r.status !== 'RETURNED' && r.status !== 'REJECTED' && r.status !== 'CANCELLED' && !r.returnedAt).length === 0 ? (
              <div className="p-8 bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 text-center text-gray-500 dark:text-gray-400 text-sm">
                No incoming borrow requests yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {receivedRequests.filter((r) => r.status !== 'RETURNED' && r.status !== 'REJECTED' && r.status !== 'CANCELLED' && !r.returnedAt).map((req) => (
                  <div
                    key={req.id}
                    className="p-5 bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 shadow-xs flex flex-col md:flex-row md:items-end justify-between gap-4"
                  >
                    <div className="space-y-3 flex-1">
                      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                        <span className="font-bold text-gray-900 dark:text-white text-base">{req.itemTitle}</span>
                        {getStatusBadge(req.status, req.handoverAt, req.startDate)}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs text-gray-600 dark:text-gray-400">
                        <span className="flex items-center gap-1.5 font-medium">
                          <UserAvatar
                            src={req.borrowerAvatarUrl}
                            name={req.borrowerName}
                            sizeClass="w-5 h-5"
                            textClass="text-[10px]"
                          />
                          Borrower: {req.borrowerName} ({req.borrowerEmail})
                        </span>
                        {req.borrowerTrust && (
                          <TrustBadge trust={req.borrowerTrust} />
                        )}
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 text-gray-400" />
                          Period: {formatDateDMY(req.startDate)} to {formatDateDMY(req.endDate)}
                        </span>
                      </div>

                      {/* Due Date Countdown Badge — only for active borrows */}
                      {req.status === 'ACCEPTED' && (
                        <div className="flex items-center gap-2">
                          <DueDateBadge endDate={req.endDate} />
                        </div>
                      )}

                      {/* Conflict Shield Warning for Pending Requests if overlapping with an accepted booking */}
                      {req.status === 'PENDING' && (() => {
                        const conflictingBooking = receivedRequests.find(
                          (other) =>
                            other.id !== req.id &&
                            other.itemId === req.itemId &&
                            other.status === 'ACCEPTED' &&
                            other.startDate <= req.endDate &&
                            other.endDate >= req.startDate
                        );
                        if (!conflictingBooking) return null;
                        return (
                          <div className="flex items-center gap-1.5 p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 text-amber-600 dark:text-amber-400" />
                            <span>
                              ⚠️ Overlaps with approved booking for {conflictingBooking.borrowerName} ({conflictingBooking.startDate} to {conflictingBooking.endDate})
                            </span>
                          </div>
                        );
                      })()}

                      {req.message && (
                        <p className="text-xs text-gray-500 dark:text-gray-400 italic bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-xl border border-gray-100 dark:border-slate-800">
                          "{req.message}"
                        </p>
                      )}

                      {/* Financial Caution Deposit & Rental Settlement Breakdown */}
                      <FinancialSummaryCard
                        req={req}
                        isLender={true}
                        onSettleRefund={handleSettleRefund}
                        isSettling={settlingRefundId === req.id}
                      />

                      {/* Lender In-App Extension Request Approval/Decline Box */}
                      {req.status === 'ACCEPTED' && req.extensionStatus === 'PENDING' && (() => {
                        const curEnd = new Date(req.endDate);
                        const propEnd = new Date(req.extensionProposedEndDate);
                        const extraDays = Math.max(1, Math.ceil((propEnd - curEnd) / (1000 * 60 * 60 * 24)));
                        const dailyRate = req.dailyRate || 0;
                        const extraRental = dailyRate * extraDays;
                        const currentTotalRental = req.totalRentalFee || (dailyRate * (req.totalDays || 1));
                        const newTotalRental = currentTotalRental + extraRental;
                        const deposit = req.securityDeposit || 0;
                        const adjustedRefund = Math.max(0, deposit - newTotalRental);

                        return (
                          <div className="p-4 bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/40 dark:to-orange-950/30 border-2 border-amber-300 dark:border-amber-700/80 rounded-2xl space-y-3 shadow-md">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex items-start gap-2.5">
                                <span className="p-2 bg-amber-500 text-white rounded-xl shadow-2xs mt-0.5">
                                  <RefreshCw className="w-4 h-4" />
                                </span>
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-black text-amber-950 dark:text-amber-100 uppercase tracking-wide">
                                      🔄 Extension Requested by {req.borrowerName}
                                    </span>
                                    <span className="px-2 py-0.5 bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-100 rounded-md text-[10px] font-bold whitespace-nowrap shrink-0">
                                      +{extraDays} {extraDays === 1 ? 'Day' : 'Days'}
                                    </span>
                                  </div>
                                  <div className="text-xs text-amber-900 dark:text-amber-200 mt-0.5">
                                    Current return: <strong>{formatDateDMY(req.endDate)}</strong> &rarr; Proposed: <strong className="underline decoration-amber-500 underline-offset-2">{formatDateDMY(req.extensionProposedEndDate)}</strong>
                                  </div>
                                  {dailyRate > 0 ? (
                                    <div className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold mt-1">
                                      💰 Adds <strong>+₹{extraRental}</strong> to rental earnings &bull; New total: <strong>₹{newTotalRental}</strong>
                                      {deposit > 0 && (
                                        <span className="block text-[10px] opacity-90 font-normal">
                                          Adjusted refund to return to borrower: ₹{adjustedRefund} (Caution deposit: ₹{deposit})
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold mt-1">
                                      🤝 Community item sharing (No extra rental fee)
                                    </div>
                                  )}
                                </div>
                              </div>
                              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleRespondExtension(req.id, true)}
                                  className="px-3.5 py-2.5 sm:py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition hover:scale-102 flex items-center justify-center gap-1.5 whitespace-nowrap"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>Approve (+{extraDays}d{dailyRate > 0 ? ` • +₹${extraRental}` : ''})</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRespondExtension(req.id, false)}
                                  className="px-3.5 py-2.5 sm:py-2 bg-white dark:bg-slate-800 hover:bg-gray-100 dark:hover:bg-slate-700 text-red-600 dark:text-red-400 rounded-xl text-xs font-bold border border-red-200 dark:border-red-900 transition flex items-center justify-center gap-1 whitespace-nowrap"
                                >
                                  ✕ Decline
                                </button>
                              </div>
                            </div>
                            {req.extensionReason && (
                              <p className="text-xs text-gray-700 dark:text-gray-300 italic bg-white/80 dark:bg-slate-900/70 p-2.5 rounded-xl border border-amber-200/80 dark:border-amber-800/60">
                                Note from {req.borrowerName}: "{req.extensionReason}"
                              </p>
                            )}
                          </div>
                        );
                      })()}

                      {/* In-App Uber-style PIN Handover Verification for Lender */}
                      {req.status === 'ACCEPTED' && !req.handoverAt && (() => {
                        const isPickupLocked = req.pickupLockoutUntil && new Date(req.pickupLockoutUntil) > new Date();
                        const gate = getPickupGate(req, receivedRequests);
                        if (gate.locked) {
                          return (
                            <div className="p-3.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 rounded-xl flex items-start gap-3">
                              <div className="p-2 bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 rounded-lg shrink-0">
                                <Lock className="w-4 h-4" />
                              </div>
                              <div className="space-y-0.5 min-w-0">
                                <div className="text-xs font-bold text-gray-900 dark:text-white">
                                  {gate.isFuture
                                    ? `Upcoming Booking • Pickup Unlocks on ${formatDateDMY(req.startDate)}`
                                    : 'Waiting for Current Borrower to Return Item'}
                                </div>
                                <p className="text-[11px] text-gray-600 dark:text-gray-400 leading-relaxed">
                                  {gate.isFuture
                                    ? `Pickup PIN & QR verification will open automatically on ${formatDateDMY(req.startDate)}${gate.hasActiveCustody ? ` once ${gate.activeBorrowerName} returns the item.` : '.'}`
                                    : `${gate.activeBorrowerName} has not returned this item yet. Pickup PIN & QR will unlock as soon as their return is verified.`}
                                </p>
                              </div>
                            </div>
                          );
                        }
                        return (
                          <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl space-y-3">
                            {isPickupLocked && (
                              <div className="p-2.5 bg-red-100 dark:bg-red-950/70 border border-red-300 dark:border-red-800 rounded-xl text-xs text-red-700 dark:text-red-300 flex items-center gap-2 font-bold animate-pulse">
                                <AlertTriangle className="w-4 h-4 flex-shrink-0 text-red-600 dark:text-red-400" />
                                <span>🚨 Security Lockout: 5 failed PIN attempts reached. Handover locked until {formatLocalTime12h(req.pickupLockoutUntil)}.</span>
                              </div>
                            )}
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 md:py-1.5">
                              <div className="flex items-center gap-2.5">
                                <div className="p-2 bg-emerald-600 text-white rounded-lg shadow-xs flex-shrink-0">
                                  <KeyRound className="w-4 h-4" />
                                </div>
                                <div>
                                  <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                                    🔑 Handover Pickup PIN Verification
                                  </div>
                                  <p className="text-[11px] text-gray-600 dark:text-gray-400">
                                    Ask <strong>{req.borrowerName}</strong> for their 6-digit code at pickup:
                                  </p>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                                <input
                                  type="text"
                                  maxLength={6}
                                  placeholder="PIN"
                                  disabled={isPickupLocked}
                                  value={pinInputs[req.id] || ''}
                                  onChange={(e) => handlePinChange(req.id, e.target.value)}
                                  className="w-28 text-center font-mono font-bold tracking-widest px-2.5 py-1.5 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-sm focus:ring-2 focus:ring-emerald-500 outline-none text-gray-900 dark:text-white disabled:opacity-50"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleVerifyPickup(req.id)}
                                  disabled={isPickupLocked || verifyingId === req.id || !((pinInputs[req.id] || '').length === 6 || (pinInputs[req.id] || '').length === 4)}
                                  className="flex-1 sm:flex-none px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-xs transition whitespace-nowrap text-center"
                                >
                                  {verifyingId === req.id ? 'Verifying...' : 'Verify'}
                                </button>
                                 <button
                                  type="button"
                                  disabled={isPickupLocked}
                                  onClick={() => setScannerModalData({ isOpen: true, request: req, type: 'pickup' })}
                                  className="px-3 py-1.5 bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-950 dark:hover:bg-emerald-900 text-emerald-800 dark:text-emerald-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 border border-emerald-300 dark:border-emerald-700 shadow-2xs whitespace-nowrap disabled:opacity-50"
                                  title="Scan borrower QR code with camera"
                                >
                                  <QrCode className="w-3.5 h-3.5" />
                                  <span>Scan QR</span>
                                </button>
                              </div>
                            </div>

                          {/* Contactless Drop-off Active Indicator */}
                          {req.dropoffStatus === 'DROPPED_OFF' && (
                            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl space-y-1.5">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                                  <Building2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                                  <span>🚪 Left at: <strong>{req.dropoffLocation}</strong></span>
                                </div>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-200 uppercase tracking-wider">
                                  Awaiting Collection
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center justify-between text-[11px] text-amber-800 dark:text-amber-300 gap-2">
                                <div>Guard Passcode: <span className="font-mono font-bold tracking-wider">{req.dropoffPasscode || 'None'}</span></div>
                                {req.dropoffPhotoUrl && (
                                  <a href={req.dropoffPhotoUrl} target="_blank" rel="noopener noreferrer" className="underline font-bold hover:text-amber-900">
                                    📸 View Spot Photo
                                  </a>
                                )}
                              </div>
                            </div>
                          )}

                        </div>
                      );
                    })()}

                      {req.status === 'ACCEPTED' && req.handoverAt && (() => {
                        const isReturnLocked = req.returnLockoutUntil && new Date(req.returnLockoutUntil) > new Date();
                        return (
                          <div className="p-3.5 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/70 rounded-xl space-y-3">
                            {isReturnLocked && (
                              <div className="p-2.5 bg-red-100 dark:bg-red-950/70 border border-red-300 dark:border-red-800 rounded-xl text-xs text-red-700 dark:text-red-300 flex items-center gap-2 font-bold animate-pulse">
                                <AlertTriangle className="w-4 h-4 flex-shrink-0 text-red-600 dark:text-red-400" />
                                <span>🚨 Security Lockout: 5 failed Return PIN attempts reached. Return verification locked until {formatLocalTime12h(req.returnLockoutUntil)}.</span>
                              </div>
                            )}
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 md:py-1.5">
                              <div className="flex items-center gap-2.5">
                                <div className="p-2 bg-blue-600 text-white rounded-lg shadow-xs flex-shrink-0">
                                  <ShieldCheck className="w-4 h-4" />
                                </div>
                                <div>
                                  <div className="text-xs font-bold text-blue-900 dark:text-blue-200">
                                    🛡️ Item Handed Over &bull; Return Verification
                                  </div>
                                  <p className="text-[11px] text-gray-600 dark:text-gray-400">
                                    When {req.borrowerName} returns item, ask for their 6-digit Return PIN:
                                  </p>
                                  {req.pickupPhotoUrl && !req.returnPhotoUrl && (
                                    <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 mt-1">
                                      ⏳ Waiting for {req.borrowerName} to upload Return Snapshot before confirming return.
                                    </p>
                                  )}
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                                <input
                                  type="text"
                                  maxLength={6}
                                  placeholder="PIN"
                                  disabled={isReturnLocked}
                                  value={returnPinInputs[req.id] || ''}
                                  onChange={(e) => handleReturnPinChange(req.id, e.target.value)}
                                  className="w-28 text-center font-mono font-bold tracking-widest px-2.5 py-1.5 rounded-xl border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 text-sm focus:ring-2 focus:ring-blue-500 outline-none text-gray-900 dark:text-white disabled:opacity-50"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleVerifyReturn(req.id)}
                                  disabled={isReturnLocked || verifyingReturnId === req.id || (req.pickupPhotoUrl && !req.returnPhotoUrl) || !((returnPinInputs[req.id] || '').length === 6 || (returnPinInputs[req.id] || '').length === 4)}
                                  className="flex-1 sm:flex-none px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-xs transition whitespace-nowrap text-center"
                                >
                                  {verifyingReturnId === req.id ? 'Verifying...' : 'Verify'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isReturnLocked || (req.pickupPhotoUrl && !req.returnPhotoUrl)}
                                  onClick={() => setScannerModalData({ isOpen: true, request: req, type: 'return' })}
                                  className="px-3 py-1.5 bg-blue-100 hover:bg-blue-200 dark:bg-blue-950 dark:hover:bg-blue-900 text-blue-800 dark:text-blue-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 border border-blue-300 dark:border-blue-700 shadow-2xs whitespace-nowrap disabled:opacity-50"
                                  title="Scan borrower return QR code with camera"
                                >
                                  <QrCode className="w-3.5 h-3.5" />
                                  <span>Scan QR</span>
                                </button>
                              </div>
                            </div>

                          {/* Contactless Return Drop-off Indicator for Lender */}
                          {req.returnDropoffStatus === 'DROPPED_OFF' && (
                            <div className="p-3 bg-purple-50 dark:bg-purple-950/40 border border-purple-300 dark:border-purple-800 rounded-xl space-y-2">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-xs font-bold text-purple-900 dark:text-purple-200">
                                  <Building2 className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                                  <span>🚪 Borrower Returned Item to: <strong>{req.returnDropoffLocation}</strong></span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setCollectModalData({ isOpen: true, request: req, mode: 'return' })}
                                  className="px-3.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-extrabold shadow-sm transition flex items-center justify-center gap-1.5 whitespace-nowrap"
                                >
                                  <PackageCheck className="w-3.5 h-3.5" />
                                  <span>Confirm Return Received</span>
                                </button>
                              </div>
                              <div className="flex flex-wrap items-center justify-between text-[11px] text-purple-800 dark:text-purple-300 gap-2">
                                {req.returnDropoffPhotoUrl && (
                                  <a href={req.returnDropoffPhotoUrl} target="_blank" rel="noopener noreferrer" className="underline font-bold hover:text-purple-900">
                                    📸 View Return Drop-off Photo
                                  </a>
                                )}
                                {req.returnDropoffNote && (
                                  <span className="italic">Note: "{req.returnDropoffNote}"</span>
                                )}
                              </div>
                            </div>
                          )}

                        </div>
                      );
                    })()}
                    </div>

                    {/* Lender Action Buttons */}
                    <div className="flex flex-wrap md:grid md:grid-cols-2 items-center gap-2 w-full md:w-auto shrink-0">
                      {/* Condition Snapshots Button: before Pickup PIN (optional) or whenever snapshots exist */}
                      {((req.status === 'ACCEPTED' && !req.handoverAt && (!req.startDate || req.startDate <= getLocalTodayIso())) || Boolean(req.pickupPhotoUrl) || Boolean(req.returnPhotoUrl)) && (
                        <button
                          onClick={() => setSelectedProofRequest(req)}
                          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition border ${
                            req.pickupPhotoUrl && req.returnPhotoUrl
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100'
                              : req.pickupPhotoUrl || req.returnPhotoUrl
                              ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60 hover:bg-blue-100'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                          title="View & record item condition proof photos for deposit protection"
                        >
                          <Camera className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          {req.pickupPhotoUrl && req.returnPhotoUrl
                            ? 'Snapshots (2/2 Verified)'
                            : req.pickupPhotoUrl || req.returnPhotoUrl
                            ? 'Snapshots (1/2 Recorded)'
                            : 'Condition Snapshots'}
                        </button>
                      )}

                      {req.status === 'RETURNED' && (
                        <button
                          onClick={() => setSlipModalData({ isOpen: true, request: req })}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 rounded-xl text-xs font-semibold transition border border-emerald-200 dark:border-emerald-800/60 shadow-2xs"
                          title="View & Download Official Return Receipt & Slip PDF"
                        >
                          <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          Return Receipt &amp; Slip
                        </button>
                      )}

                      {(req.status === 'ACCEPTED' || req.status === 'BORROWED' || req.status === 'RETURNED') && (
                        <button
                          onClick={() => setSelectedChatRequest(req)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold transition border border-slate-200 dark:border-slate-700"
                          title="Chat with Borrower"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          Chat
                        </button>
                      )}

                      {req.status === 'ACCEPTED' && !req.handoverAt && (
                        <button
                          type="button"
                          onClick={() => setCancelBookingTarget({ req, role: 'lender' })}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 rounded-xl text-xs font-semibold transition border border-rose-200 dark:border-rose-800/60"
                          title="Cancel this booking before Pickup PIN if borrower didn't show up"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Cancel Booking
                        </button>
                      )}

                      {/* 1-Tap In-App Polite Return Reminder — only shown once item is handed over and not yet returned */}
                      {req.status === 'ACCEPTED' && req.handoverAt && !req.returnedAt && (
                        <GentleReminderButton
                          request={req}
                          sending={sendingReminderId === req.id}
                          onSend={() => handleSendReturnReminder(req.id, req.borrowerName)}
                        />
                      )}

                      {req.status === 'PENDING' && (() => {
                        const conflict = receivedRequests.find(
                          (other) =>
                            other.id !== req.id &&
                            other.itemId === req.itemId &&
                            other.status === 'ACCEPTED' &&
                            !other.returnedAt &&
                            req.startDate <= other.endDate &&
                            req.endDate >= other.startDate
                        );
                        const isFirstTimeBorrower =
                          Boolean(req.borrowerTrust) && Number(req.borrowerTrust.completedReturns ?? 0) === 0;

                        return (
                          <>
                            {isFirstTimeBorrower && (
                              <div
                                role="note"
                                className="w-full md:col-span-2 md:max-w-sm p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2 leading-relaxed"
                              >
                                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                                <span>
                                  <strong>First-time borrower (0 completed returns):</strong> For expensive items like cameras or laptops, check an original Government/College ID in person and keep a safe deposit.
                                </span>
                              </div>
                            )}
                            <div className="w-full md:col-span-2 flex flex-wrap items-center md:justify-end gap-2">
                              {conflict ? (
                                <div
                                  className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 rounded-xl text-xs font-bold text-amber-800 dark:text-amber-200"
                                  title={`Already booked by ${conflict.borrowerName || 'another neighbor'} from ${conflict.startDate} to ${conflict.endDate}`}
                                >
                                  <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0" />
                                  <span>Dates Overlap with Confirmed Booking</span>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={updatingStatusId === req.id}
                                  onClick={() => handleUpdateStatus(req.id, 'ACCEPTED')}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-semibold transition shadow-xs"
                                >
                                  <CheckCircle className="w-4 h-4" />
                                  {updatingStatusId === req.id ? 'Processing...' : 'Accept'}
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={updatingStatusId === req.id}
                                onClick={() => handleUpdateStatus(req.id, 'REJECTED')}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/60 disabled:opacity-50 disabled:cursor-not-allowed text-red-600 dark:text-red-300 rounded-xl text-xs font-semibold transition border border-red-200 dark:border-red-900"
                              >
                                <XCircle className="w-4 h-4" />
                                Reject
                              </button>
                            </div>
                          </>
                        );
                      })()}

                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* My Listed Items */}
          <div className="space-y-4">
            <h2 className="text-xl font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
              <Package className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              My Listed Items
            </h2>

            {myItems.length === 0 ? (
              <div className="p-8 bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 text-center text-gray-500 dark:text-gray-400 text-sm space-y-3">
                <p>You haven't listed any items yet.</p>
                <Link
                  to="/add-item"
                  className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-semibold hover:bg-emerald-700 transition"
                >
                  List Your First Item
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {myItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 shadow-sm space-y-3 flex flex-col justify-between"
                  >
                    <div className="flex gap-4">
                      <img
                        src={resolveItemImageUrl(item.imageUrl, item.category, item.title)}
                        alt={item.title}
                        className="w-20 h-20 rounded-xl object-cover bg-slate-100 dark:bg-slate-800 flex-shrink-0"
                        onError={(e) => handleImageError(e, item.category, item.title)}
                      />
                      <div className="overflow-hidden">
                        <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">{item.category}</span>
                        <h4 className="font-bold text-gray-900 dark:text-white text-sm truncate">{item.title}</h4>
                        <span className="mt-1 inline-block text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {item.status}
                        </span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-gray-100 dark:border-slate-800 flex items-center justify-between">
                      <Link
                        to={`/items/${item.id}`}
                        className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:text-emerald-700"
                      >
                        View Page
                      </Link>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleOpenPhotoEdit(item)}
                          className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 flex items-center gap-1"
                          title="Change or fix item photo"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          Edit Photo
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingItem(item)}
                          className="text-xs text-red-500 hover:text-red-700 flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Borrower View */}
      {activeTab === 'borrower' && (
        <div className="space-y-4">
          <h2 className="text-xl font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
            <Calendar className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            Your Borrow Requests
          </h2>

          {myBorrowRequests.filter((r) => r.status !== 'RETURNED' && r.status !== 'REJECTED' && r.status !== 'CANCELLED' && !r.returnedAt).length === 0 ? (
            <div className="p-8 bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 text-center text-gray-500 dark:text-gray-400 text-sm space-y-3">
              <p>You haven't requested to borrow any items yet.</p>
              <Link
                to="/"
                className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-semibold hover:bg-emerald-700 transition"
              >
                Browse Items
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {myBorrowRequests.filter((r) => r.status !== 'RETURNED' && r.status !== 'REJECTED' && r.status !== 'CANCELLED' && !r.returnedAt).map((req) => (
                <div
                  key={req.id}
                  className="p-5 bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-end justify-between gap-4"
                >
                  <div className="space-y-3 flex-1">
                    <div className="flex items-center gap-3">
                      <Link
                        to={`/items/${req.itemId}`}
                        className="font-bold text-gray-900 dark:text-white text-base hover:text-emerald-600 dark:hover:text-emerald-400 transition"
                      >
                        {req.itemTitle}
                      </Link>
                      {getStatusBadge(req.status, req.handoverAt, req.startDate)}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-gray-600 dark:text-gray-400">
                      <span className="flex items-center gap-1.5 font-medium">
                        <UserAvatar
                          src={req.ownerAvatarUrl}
                          name={req.ownerName}
                          sizeClass="w-5 h-5"
                          textClass="text-[10px]"
                        />
                        Owner: {req.ownerName} ({req.ownerEmail}
                        {req.ownerPhone ? ` | ${req.ownerPhone}` : ''})
                      </span>
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-gray-400" />
                        Dates: {formatDateDMY(req.startDate)} to {formatDateDMY(req.endDate)}
                      </span>
                    </div>

                    {/* Due Date Countdown Badge & Extension Status */}
                    {req.status === 'ACCEPTED' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <DueDateBadge endDate={req.endDate} />
                        {req.extensionStatus === 'PENDING' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                            <Clock className="w-3 h-3" />
                            Extension to {formatDateDMY(req.extensionProposedEndDate)} Requested
                          </span>
                        )}
                        {req.extensionStatus === 'APPROVED' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                            <CheckCircle2 className="w-3 h-3" />
                            Return Extended to {formatDateDMY(req.endDate)}
                          </span>
                        )}
                        {req.extensionStatus === 'REJECTED' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60">
                            Extension Declined
                          </span>
                        )}
                      </div>
                    )}

                    {/* Active Booking Extension & Timeline Box */}
                    {req.status === 'ACCEPTED' && !req.returnedAt && (
                      req.extensionStatus === 'PENDING' ? (
                        <div className="p-3.5 bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/40 dark:to-orange-950/30 border-2 border-amber-300 dark:border-amber-700/80 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
                          <div className="flex items-center gap-2.5">
                            <div className="p-2 bg-amber-500 text-white rounded-xl shadow-xs shrink-0">
                              <RefreshCw className="w-4 h-4 animate-spin" />
                            </div>
                            <div>
                              <div className="text-xs font-bold text-amber-950 dark:text-amber-100 flex items-center gap-2">
                                <span>⏳ 1-Day Extension Pending Approval</span>
                              </div>
                              <p className="text-[11px] text-amber-900/90 dark:text-amber-200/90">
                                Requested return date: <strong>{formatDateDMY(req.extensionProposedEndDate)}</strong>{req.dailyRate > 0 ? ` (+₹${req.dailyRate} rental)` : ''}. Waiting for {req.ownerName} to confirm.
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCancelExtension(req.id)}
                            className="px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-bold rounded-xl border border-red-200 dark:border-red-900 transition self-end sm:self-auto"
                          >
                            Cancel Request
                          </button>
                        </div>
                      ) : (
                        <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs">
                          <div className="flex items-center gap-2.5">
                            <div className="p-2 bg-emerald-600 text-white rounded-xl shadow-xs shrink-0">
                              <Calendar className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="text-xs font-bold text-gray-900 dark:text-white flex items-center gap-2">
                                <span>Scheduled Return: <strong>{formatDateDMY(req.endDate)}</strong></span>
                                {req.extensionStatus === 'APPROVED' && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 font-bold border border-emerald-300 dark:border-emerald-700">
                                    ✓ Extended
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                                Need more time? Tap below to extend by 1 day automatically without awkward phone calls.
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                            <button
                              type="button"
                              onClick={() => handleQuick1DayExtension(req)}
                              disabled={extendingRequestId === req.id}
                              className="w-full sm:w-auto px-3.5 py-2 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-300/80 dark:border-emerald-500/35 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 whitespace-nowrap"
                              title="Request 1 extra day automatically"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${extendingRequestId === req.id ? 'animate-spin' : ''}`} />
                              <span>{extendingRequestId === req.id ? 'Requesting...' : `⚡ Extend by 1 Day${req.dailyRate > 0 ? ` (+₹${req.dailyRate})` : ''}`}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedExtendRequest(req)}
                              className="w-full sm:w-auto px-3 py-2 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-gray-700 dark:text-gray-300 rounded-xl text-xs font-bold border border-gray-200 dark:border-slate-700 transition whitespace-nowrap text-center"
                              title="Select custom return dates"
                            >
                              Custom...
                            </button>
                          </div>
                        </div>
                      )
                    )}

                    {/* Friendly Polite Return Reminder Banner for Borrower (only after pickup handover) */}
                    {req.status === 'ACCEPTED' && req.handoverAt && !req.returnedAt && (() => {
                      const today = new Date();
                      today.setHours(0, 0, 0, 0);
                      const due = new Date(req.endDate);
                      due.setHours(0, 0, 0, 0);
                      const diffDays = Math.ceil((due - today) / (1000 * 60 * 60 * 24));
                      const isUpcomingOrOverdue = diffDays <= 1;
                      const hasReminder = Boolean(req.lastReminderSentAt);

                      if (!isUpcomingOrOverdue && !hasReminder) return null;

                      return (
                        <div className={`p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs shadow-xs border ${
                          diffDays < 0
                            ? 'bg-red-50/80 dark:bg-red-950/40 border-red-200 dark:border-red-900/60'
                            : 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60'
                        }`}>
                          <div className="flex items-start gap-3">
                            <div className={`p-2 rounded-xl mt-0.5 shadow-2xs flex-shrink-0 text-white ${
                              diffDays < 0 ? 'bg-red-600' : 'bg-amber-500'
                            }`}>
                              <Bell className="w-4 h-4" />
                            </div>
                            <div className="space-y-0.5">
                              <div className={`font-bold flex items-center gap-2 ${
                                diffDays < 0 ? 'text-red-900 dark:text-red-200' : 'text-amber-900 dark:text-amber-200'
                              }`}>
                                <span>
                                  {diffDays < 0
                                    ? '⚠️ Item Return Overdue'
                                    : diffDays === 0
                                    ? '⏰ Return Due Today!'
                                    : '📅 Return Due Tomorrow'}
                                </span>
                                {hasReminder && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-100 font-bold whitespace-nowrap shrink-0">
                                    Reminded by Lender
                                  </span>
                                )}
                              </div>
                              <p className={`leading-relaxed ${
                                diffDays < 0 ? 'text-red-800/90 dark:text-red-300/90' : 'text-amber-800/90 dark:text-amber-300/90'
                              }`}>
                                {diffDays === 0
                                  ? `Reminder: Please return "${req.itemTitle}" to ${req.ownerName} today (${formatDateDMY(req.endDate)})! Have your 6-digit Return PIN or QR code ready.`
                                  : diffDays < 0
                                  ? `"${req.itemTitle}" was due on ${formatDateDMY(req.endDate)}. Please return it to ${req.ownerName} as soon as possible, or request an extension.`
                                  : `Friendly reminder: "${req.itemTitle}" is due for return to ${req.ownerName} tomorrow (${formatDateDMY(req.endDate)}).`}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {req.message && (
                      <p className="text-xs text-gray-500 dark:text-gray-400 italic bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-xl border border-gray-100 dark:border-slate-800">
                        Your message: "{req.message}"
                      </p>
                    )}

                    {/* Financial Caution Deposit & Rental Settlement Breakdown */}
                    <FinancialSummaryCard
                      req={req}
                      isLender={false}
                    />

                    {/* Contactless Drop-off Notice Card for Borrower */}
                    {req.status === 'ACCEPTED' && !req.handoverAt && req.dropoffStatus === 'DROPPED_OFF' && (
                      <div className="p-4 bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/40 dark:to-orange-950/30 border-2 border-amber-300 dark:border-amber-700/80 rounded-2xl space-y-3 shadow-md">
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-amber-500 text-white rounded-xl shadow-xs shrink-0">
                              <Building2 className="w-5 h-5" />
                            </div>
                            <div>
                              <span className="inline-block px-2 py-0.5 bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-100 rounded-md text-[10px] font-black uppercase tracking-wider">
                                🚪 Contactless Drop-off &bull; Ready for Pickup!
                              </span>
                              <div className="text-sm font-extrabold text-gray-900 dark:text-white mt-0.5">
                                Waiting at: {req.dropoffLocation}
                              </div>
                              <p className="text-[11px] text-gray-600 dark:text-gray-300">
                                {req.dropoffNote ? `"${req.dropoffNote}"` : `Left safely by ${req.ownerName}.`}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                            {req.dropoffPasscode && (
                              <div className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 font-mono text-base font-black tracking-widest text-amber-700 dark:text-amber-300">
                                PIN: {req.dropoffPasscode}
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => setCollectModalData({ isOpen: true, request: req, mode: 'pickup' })}
                              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-md transition flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Collect from Spot</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* In-App Uber-style Screen PIN Cards for Borrower */}
                    {req.status === 'ACCEPTED' && !req.handoverAt && (() => {
                      const isFuturePickup = Boolean(req.startDate && req.startDate > getLocalTodayIso());
                      if (isFuturePickup) {
                        return (
                          <div className="p-3.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 rounded-2xl flex items-start gap-3">
                            <div className="p-2 bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 rounded-xl shrink-0">
                              <Lock className="w-4 h-4" />
                            </div>
                            <div className="space-y-0.5 min-w-0">
                              <div className="text-xs font-bold text-gray-900 dark:text-white">
                                Upcoming Booking &bull; Pickup Unlocks on {formatDateDMY(req.startDate)}
                              </div>
                              <p className="text-[11px] text-gray-600 dark:text-gray-400 leading-relaxed">
                                Your 6-digit Pickup PIN and QR code will unlock automatically on your pickup date ({formatDateDMY(req.startDate)}).
                              </p>
                            </div>
                          </div>
                        );
                      }
                      return (
                      <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border-2 border-dashed border-emerald-400 dark:border-emerald-700/80 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
                        <div className="flex items-center gap-3">
                          <div className="p-2.5 bg-emerald-600 text-white rounded-xl shadow-xs flex-shrink-0">
                            <KeyRound className="w-5 h-5" />
                          </div>
                          <div>
                            <span className="inline-block px-2 py-0.5 bg-emerald-200 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200 rounded-md text-[10px] font-black uppercase tracking-wider">
                              Pickup Handover PIN
                            </span>
                            <div className="text-xs font-bold text-gray-900 dark:text-white mt-0.5">
                              Tell this 6-digit code to {req.ownerName} at pickup
                            </div>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400">
                              The lender will type this on their screen to confirm item handover
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto">
                          <div className="flex items-center justify-center gap-1.5 bg-white dark:bg-slate-900 px-4 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 font-mono text-2xl font-black tracking-widest text-emerald-600 dark:text-emerald-400 shadow-inner w-full sm:w-auto">
                            {req.pickupOtp || '------'}
                          </div>
                          {req.pickupOtp && (
                            <button
                              type="button"
                              onClick={() => setQrModalData({ isOpen: true, request: req, type: 'pickup' })}
                              className="w-full sm:w-auto px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-2xs whitespace-nowrap"
                              title="Show large QR code for lender to scan"
                            >
                              <QrCode className="w-4 h-4" />
                              <span>Show QR</span>
                            </button>
                          )}
                        </div>
                      </div>
                      );
                    })()}

                    {req.status === 'ACCEPTED' && req.handoverAt && (
                      <div className="p-4 bg-blue-50 dark:bg-blue-950/40 border-2 border-dashed border-blue-400 dark:border-blue-700/80 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
                        <div className="flex items-center gap-3">
                          <div className="p-2.5 bg-blue-600 text-white rounded-xl shadow-xs flex-shrink-0">
                            <ShieldCheck className="w-5 h-5" />
                          </div>
                          <div>
                            <span className="inline-block px-2 py-0.5 bg-blue-200 dark:bg-blue-900 text-blue-800 dark:text-blue-200 rounded-md text-[10px] font-black uppercase tracking-wider">
                              Item In Your Possession &bull; Return PIN
                            </span>
                            <div className="text-xs font-bold text-gray-900 dark:text-white mt-0.5">
                              Tell this 6-digit code to {req.ownerName} when returning the item
                            </div>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400">
                              Confirms the lender received the item back safely
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto">
                          <div className="flex items-center justify-center gap-1.5 bg-white dark:bg-slate-900 px-4 py-2 rounded-xl border border-blue-300 dark:border-blue-700 font-mono text-2xl font-black tracking-widest text-blue-600 dark:text-blue-400 shadow-inner w-full sm:w-auto">
                            {req.returnOtp || '------'}
                          </div>
                          {req.returnOtp && (
                            <button
                              type="button"
                              onClick={() => setQrModalData({ isOpen: true, request: req, type: 'return' })}
                              className="w-full sm:w-auto px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-2xs whitespace-nowrap"
                              title="Show return QR code for lender to scan"
                            >
                              <QrCode className="w-4 h-4" />
                              <span>Show QR</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Borrower Action Button */}
                  <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-start md:justify-end">
                    {/* Condition Snapshots Button: before Pickup PIN (optional) or whenever snapshots exist */}
                    {((req.status === 'ACCEPTED' && !req.handoverAt && (!req.startDate || req.startDate <= getLocalTodayIso())) || Boolean(req.pickupPhotoUrl) || Boolean(req.returnPhotoUrl)) && (
                      <button
                        onClick={() => setSelectedProofRequest(req)}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition border ${
                          req.pickupPhotoUrl && req.returnPhotoUrl
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100'
                            : req.pickupPhotoUrl || req.returnPhotoUrl
                            ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60 hover:bg-blue-100'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                        title="View & record item condition proof photos for deposit protection"
                      >
                        <Camera className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        {req.pickupPhotoUrl && req.returnPhotoUrl
                          ? 'Snapshots (2/2 Verified)'
                          : req.pickupPhotoUrl || req.returnPhotoUrl
                          ? 'Snapshots (1/2 Recorded)'
                          : 'Condition Snapshots'}
                      </button>
                    )}

                    {req.status === 'RETURNED' && (
                      <button
                        onClick={() => setSlipModalData({ isOpen: true, request: req })}
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 rounded-xl text-xs font-semibold transition border border-emerald-200 dark:border-emerald-800/60 shadow-2xs"
                        title="View & Download Official Return Receipt & Slip PDF"
                      >
                        <FileText className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        Return Receipt &amp; Slip
                      </button>
                    )}

                    {(req.status === 'ACCEPTED' || req.status === 'BORROWED' || req.status === 'RETURNED') && (
                      <button
                        onClick={() => setSelectedChatRequest(req)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold transition border border-slate-200 dark:border-slate-700"
                        title="Chat with Owner"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        Chat
                      </button>
                    )}

                    {req.status === 'PENDING' && (
                      <button
                        onClick={() => handleUpdateStatus(req.id, 'CANCELLED')}
                        className="px-3.5 py-2 bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-700 dark:text-gray-300 rounded-xl text-xs font-semibold transition"
                      >
                        Cancel Request
                      </button>
                    )}
                    {req.status === 'ACCEPTED' && !req.handoverAt && (
                      <button
                        type="button"
                        onClick={() => setCancelBookingTarget({ req, role: 'borrower' })}
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 rounded-xl text-xs font-semibold transition border border-rose-200 dark:border-rose-800/60"
                        title="Cancel this booking before Pickup PIN handover"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Cancel Booking
                      </button>
                    )}
                    {req.status === 'RETURNED' && (
                      <>
                        <button
                          onClick={() => setSelectedReborrowRequest(req)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 rounded-xl text-xs font-semibold transition border border-emerald-200 dark:border-emerald-800/60 shadow-2xs"
                          title="Borrow this item again from the same lender"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          Borrow Again
                        </button>
                        <button
                          onClick={() => setSelectedReviewRequest(req)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 rounded-xl text-xs font-semibold transition border border-amber-200 dark:border-amber-900"
                        >
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          Leave Review
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* History View (Completed & Rejected Bookings) */}
      {activeTab === 'history' && (() => {
        const isHistoryReq = (r) =>
          r.status === 'RETURNED' || r.status === 'REJECTED' || r.status === 'CANCELLED' || Boolean(r.returnedAt);
        const historyItems = [
          ...receivedRequests.filter(isHistoryReq).map((r) => ({ ...r, _role: 'LENDING' })),
          ...myBorrowRequests.filter(isHistoryReq).map((r) => ({ ...r, _role: 'BORROWING' })),
        ].sort((a, b) => new Date(b.returnedAt || b.createdAt || 0) - new Date(a.returnedAt || a.createdAt || 0));

        return (
          <div className="space-y-4">
            <h2 className="text-lg sm:text-xl font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
              <Clock className="w-5 h-5 text-purple-600 dark:text-purple-400" />
              Completed &amp; Past Bookings
            </h2>

            {historyItems.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl border border-gray-200 dark:border-slate-800 text-center">
                <p className="text-gray-500 dark:text-gray-400 text-sm">
                  No completed or past bookings yet. Returned and rejected requests will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {historyItems.map((req) => (
                  <div
                    key={`${req._role}-${req.id}`}
                    className="bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-2xl border border-gray-200 dark:border-slate-800 shadow-xs space-y-4"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                      <div className="space-y-2.5 flex-1">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="font-bold text-gray-900 dark:text-white text-base sm:text-lg">
                            {req.itemTitle}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                              req._role === 'LENDING'
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
                                : 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60'
                            }`}
                          >
                            {req._role === 'LENDING' ? 'Lent' : 'Borrowed'}
                          </span>
                          {getStatusBadge(req.status)}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
                          <span className="flex items-center gap-1.5">
                            <UserAvatar
                              src={req._role === 'LENDING' ? req.borrowerAvatarUrl : req.ownerAvatarUrl}
                              name={req._role === 'LENDING' ? req.borrowerName : req.ownerName}
                              sizeClass="w-5 h-5"
                              textClass="text-[10px]"
                            />
                            {req._role === 'LENDING' ? `Borrower: ${req.borrowerName}` : `Owner: ${req.ownerName}`}
                          </span>
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" /> Dates: {formatDateDMY(req.startDate)} to {formatDateDMY(req.endDate)}
                          </span>
                        </div>

                        <FinancialSummaryCard req={req} isLender={req._role === 'LENDING'} />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {(req.pickupPhotoUrl || req.returnPhotoUrl) && (
                          <button
                            type="button"
                            onClick={() => setSelectedProofRequest(req)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition border bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                          >
                            <Camera className="w-3.5 h-3.5 text-emerald-500" />
                            Condition Snapshots
                          </button>
                        )}
                        {req.status === 'RETURNED' && (
                          <button
                            type="button"
                            onClick={() => setSlipModalData({ isOpen: true, request: req })}
                            className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-semibold border border-emerald-200 dark:border-emerald-800/60 transition"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Return Receipt &amp; Slip
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedChatRequest(req)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 transition"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-emerald-500" />
                          Chat
                        </button>
                        {req._role === 'BORROWING' && req.status === 'RETURNED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => setSelectedReborrowRequest(req)}
                              className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-semibold border border-emerald-200 dark:border-emerald-800/60 transition"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              Borrow Again
                            </button>
                            {!req.hasReviewed && (
                              <button
                                type="button"
                                onClick={() => setSelectedReviewRequest(req)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-700 dark:text-amber-300 rounded-xl text-xs font-semibold border border-amber-200 dark:border-amber-800/60 transition"
                              >
                                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                                Leave Review
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* Saved Items View */}
      {activeTab === 'saved' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <Heart className="w-5 h-5 text-red-500 fill-red-500" />
                Your Saved Community Items ({savedItems.length})
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Quickly access and re-borrow tools, appliances, and gear you have bookmarked
              </p>
            </div>
          </div>

          {savedItems.length === 0 ? (
            <div className="text-center py-16 bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-gray-200 dark:border-slate-800 p-8">
              <div className="w-16 h-16 rounded-3xl bg-red-50 dark:bg-red-950/40 text-red-500 flex items-center justify-center mx-auto mb-4 border border-red-200 dark:border-red-800/60 shadow-xs">
                <Heart className="w-8 h-8 fill-red-500/20" />
              </div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">No saved items yet</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 max-w-sm mx-auto">
                Bookmark items with the ❤️ icon to quickly access and re-borrow them anytime.
              </p>
              <Link
                to="/"
                className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-xs"
              >
                Browse Neighborhood Items
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {savedItems.map((item) => (
                <div
                  key={item.id}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 overflow-hidden shadow-xs hover:shadow-md transition flex flex-col justify-between"
                >
                  <div className="relative h-44 bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <img
                      src={resolveItemImageUrl(item.imageUrl, item.category, item.title)}
                      alt={item.title}
                      className="w-full h-full object-cover"
                      onError={(e) => handleImageError(e, item.category, item.title)}
                    />
                    <div className="absolute top-3 left-3 bg-black/60 backdrop-blur-sm text-white px-2.5 py-0.5 rounded-lg text-xs font-medium">
                      {item.category}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveFavorite(item.id)}
                      className="absolute top-3 right-3 p-2 rounded-full bg-white/90 dark:bg-slate-900/90 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/60 border border-red-200 dark:border-red-800/60 transition shadow-xs"
                      title="Remove from saved"
                    >
                      <Heart className="w-4 h-4 fill-red-500 stroke-red-500" />
                    </button>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-bold text-gray-900 dark:text-white text-sm line-clamp-1">
                          {item.title}
                        </h3>
                        {item.averageRating > 0 && (
                          <div className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-500 bg-amber-50 dark:bg-amber-950/60 px-1.5 py-0.5 rounded-md flex-shrink-0">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                            <span>{item.averageRating}</span>
                          </div>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2 mt-1">
                        {item.description || 'No description provided.'}
                      </p>
                      <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-2 flex items-center gap-1">
                        <User className="w-3 h-3 text-gray-400" />
                        <span>Owner: <strong>{item.ownerName}</strong></span>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-gray-100 dark:border-slate-800 flex items-center justify-between gap-2">
                      <Link
                        to={`/items/${item.id}`}
                        className="flex-1 text-center py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-2xs"
                      >
                        Borrow Now
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleRemoveFavorite(item.id)}
                        className="py-2 px-3 bg-gray-100 dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/40 text-gray-600 dark:text-gray-300 hover:text-red-600 rounded-xl text-xs font-semibold transition"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* History View (Completed & Rejected Bookings) */}
      {activeTab === 'history' && (() => {
        const isHistoryReq = (r) =>
          r.status === 'RETURNED' || r.status === 'REJECTED' || r.status === 'CANCELLED' || Boolean(r.returnedAt);
        const historyItems = [
          ...receivedRequests.filter(isHistoryReq).map((r) => ({ ...r, _role: 'LENDING' })),
          ...myBorrowRequests.filter(isHistoryReq).map((r) => ({ ...r, _role: 'BORROWING' })),
        ].sort((a, b) => new Date(b.returnedAt || b.createdAt || 0) - new Date(a.returnedAt || a.createdAt || 0));

        return (
          <div className="space-y-4">
            <h2 className="text-lg sm:text-xl font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
              <Clock className="w-5 h-5 text-purple-600 dark:text-purple-400" />
              Completed &amp; Past Bookings
            </h2>

            {historyItems.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl border border-gray-200 dark:border-slate-800 text-center">
                <p className="text-gray-500 dark:text-gray-400 text-sm">
                  No completed or past bookings yet. Returned and rejected requests will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {historyItems.map((req) => (
                  <div
                    key={`${req._role}-${req.id}`}
                    className="bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-2xl border border-gray-200 dark:border-slate-800 shadow-xs space-y-4"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                      <div className="space-y-2.5 flex-1">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="font-bold text-gray-900 dark:text-white text-base sm:text-lg">
                            {req.itemTitle}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                              req._role === 'LENDING'
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60'
                                : 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60'
                            }`}
                          >
                            {req._role === 'LENDING' ? 'Lent' : 'Borrowed'}
                          </span>
                          {getStatusBadge(req.status)}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
                          <span className="flex items-center gap-1.5">
                            <UserAvatar
                              src={req._role === 'LENDING' ? req.borrowerAvatarUrl : req.ownerAvatarUrl}
                              name={req._role === 'LENDING' ? req.borrowerName : req.ownerName}
                              sizeClass="w-5 h-5"
                              textClass="text-[10px]"
                            />
                            {req._role === 'LENDING' ? `Borrower: ${req.borrowerName}` : `Owner: ${req.ownerName}`}
                          </span>
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" /> Dates: {formatDateDMY(req.startDate)} to {formatDateDMY(req.endDate)}
                          </span>
                        </div>

                        <FinancialSummaryCard req={req} isLender={req._role === 'LENDING'} />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {(req.pickupPhotoUrl || req.returnPhotoUrl) && (
                          <button
                            type="button"
                            onClick={() => setSelectedProofRequest(req)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition border bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                          >
                            <Camera className="w-3.5 h-3.5 text-emerald-500" />
                            Condition Snapshots
                          </button>
                        )}
                        {req.status === 'RETURNED' && (
                          <button
                            type="button"
                            onClick={() => setSlipModalData({ isOpen: true, request: req })}
                            className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-semibold border border-emerald-200 dark:border-emerald-800/60 transition"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Return Receipt &amp; Slip
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedChatRequest(req)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 transition"
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-emerald-500" />
                          Chat
                        </button>
                        {req._role === 'BORROWING' && req.status === 'RETURNED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => setSelectedReborrowRequest(req)}
                              className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-semibold border border-emerald-200 dark:border-emerald-800/60 transition"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              Borrow Again
                            </button>
                            {!req.hasReviewed && (
                              <button
                                type="button"
                                onClick={() => setSelectedReviewRequest(req)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-700 dark:text-amber-300 rounded-xl text-xs font-semibold border border-amber-200 dark:border-amber-800/60 transition"
                              >
                                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                                Leave Review
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}
    </div>

      {/* Delete Item Confirmation Modal */}
      {deletingItem && (
        <div
          className="fixed inset-0 !mt-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overscroll-contain"
          onClick={() => !deletingLoading && setDeletingItem(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-2xl p-6 shadow-2xl border border-gray-200 dark:border-slate-800 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-gray-900 dark:text-white text-base">Delete Item?</h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  Do you want to delete <strong className="text-gray-800 dark:text-gray-200">{deletingItem.title}</strong>? This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingLoading}
                onClick={() => setDeletingItem(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-700 dark:text-gray-300 transition disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingLoading}
                onClick={async () => {
                  setDeletingLoading(true);
                  await handleDeleteItem(deletingItem.id);
                  setDeletingLoading(false);
                  setDeletingItem(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white shadow-xs transition disabled:opacity-50"
              >
                {deletingLoading ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1-Click Quick Re-Borrow Modal */}
      <QuickReborrowModal
        isOpen={!!selectedReborrowRequest}
        onClose={() => setSelectedReborrowRequest(null)}
        request={selectedReborrowRequest}
        onSuccess={fetchDashboardData}
      />

      {/* Direct Messaging Chat Modal */}
      <ChatModal
        isOpen={!!selectedChatRequest}
        onClose={() => setSelectedChatRequest(null)}
        request={selectedChatRequest}
      />

      {/* Review & Rating Modal */}
      <ReviewModal
        isOpen={!!selectedReviewRequest}
        onClose={() => setSelectedReviewRequest(null)}
        request={selectedReviewRequest}
        onReviewSuccess={fetchDashboardData}
      />

      {/* Item Condition Proof Modal (Before & After Photos) */}
      <ConditionProofModal
        isOpen={!!selectedProofRequest}
        onClose={() => setSelectedProofRequest(null)}
        request={selectedProofRequest}
        currentUser={user}
        onSettleRefund={handleSettleRefund}
        isSettlingRefund={settlingRefundId === selectedProofRequest?.id}
        onSnapshotUpdated={(updatedReq) => {
          setSelectedProofRequest(updatedReq);
          fetchDashboardData(true);
        }}
      />

      {/* 1-Click Borrow Return Extension Modal */}
      <ExtendReturnModal
        isOpen={!!selectedExtendRequest}
        onClose={() => setSelectedExtendRequest(null)}
        request={selectedExtendRequest}
        onSuccess={fetchDashboardData}
      />

      {/* Dynamic QR Code Modal for Borrower Handover & Return */}
      <HandoverQrModal
        isOpen={qrModalData.isOpen}
        onClose={() => setQrModalData((prev) => ({ ...prev, isOpen: false }))}
        request={qrModalData.request}
        type={qrModalData.type}
      />

      {/* Camera QR Scanner Modal for Lender */}
      <QrScannerModal
        isOpen={scannerModalData.isOpen}
        onClose={() => setScannerModalData((prev) => ({ ...prev, isOpen: false }))}
        request={scannerModalData.request}
        type={scannerModalData.type}
        onScanSuccess={handleScannerSuccess}
      />

      {/* Digital Handover & Return Slip Modal (Lazy-loaded Print / PDF, only for completed returns) */}
      {slipModalData.isOpen && slipModalData.request?.status === 'RETURNED' && (
        <React.Suspense fallback={null}>
          <DigitalHandoverSlipModal
            isOpen={slipModalData.isOpen}
            onClose={() => setSlipModalData({ isOpen: false, request: null })}
            request={slipModalData.request}
          />
        </React.Suspense>
      )}

      {/* Contactless Drop-off Modal (Porch / Gate Security) */}
      <ContactlessDropoffModal
        isOpen={dropoffModalData.isOpen}
        onClose={() => setDropoffModalData((prev) => ({ ...prev, isOpen: false }))}
        request={dropoffModalData.request}
        mode={dropoffModalData.mode}
        onSuccess={fetchDashboardData}
      />

      {/* Contactless Collection Confirmation Modal */}
      <ContactlessCollectModal
        isOpen={collectModalData.isOpen}
        onClose={() => setCollectModalData((prev) => ({ ...prev, isOpen: false }))}
        request={collectModalData.request}
        mode={collectModalData.mode}
        onSuccess={fetchDashboardData}
      />

      {/* Cancel Awaiting-Pickup Booking Confirmation Modal */}
      {cancelBookingTarget && (
        <div
          className="fixed inset-0 !mt-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overscroll-contain"
          onClick={() => !cancellingBooking && setCancelBookingTarget(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl border border-gray-200 dark:border-slate-800 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 shrink-0">
                <XCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-gray-900 dark:text-white">Cancel This Booking?</h3>
                <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                  {cancelBookingTarget.role === 'lender'
                    ? `Cancel "${cancelBookingTarget.req.itemTitle}" for ${cancelBookingTarget.req.borrowerName}?`
                    : `Cancel your awaiting-pickup booking for "${cancelBookingTarget.req.itemTitle}"?`}{' '}
                  This frees up {formatDateDMY(cancelBookingTarget.req.startDate)} to{' '}
                  {formatDateDMY(cancelBookingTarget.req.endDate)} so someone else can borrow it.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={cancellingBooking}
                onClick={() => setCancelBookingTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-700 dark:text-gray-300 transition disabled:opacity-50"
              >
                Keep Booking
              </button>
              <button
                type="button"
                disabled={cancellingBooking}
                onClick={handleConfirmCancelBooking}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition disabled:opacity-50"
              >
                {cancellingBooking ? 'Cancelling...' : 'Yes, Cancel Booking'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Item Photo Modal */}
      {editingPhotoItem && (
        <div className="fixed inset-0 !mt-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overscroll-contain animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-5 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Camera className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  Update Photo for "{editingPhotoItem.title}"
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  Category: {editingPhotoItem.category}
                </p>
              </div>
              <button
                type="button"
                onClick={handleClosePhotoEdit}
                className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Photo Preview */}
            <div className="flex flex-col items-center">
              <div className="w-full h-48 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 overflow-hidden flex items-center justify-center relative">
                {photoPreview ? (
                  <img
                    src={photoPreview}
                    alt="Preview"
                    className="w-full h-full object-cover"
                    onError={(e) => handleImageError(e, editingPhotoItem?.category, editingPhotoItem?.title)}
                  />
                ) : (
                  <div className="flex flex-col items-center text-gray-400 dark:text-gray-500">
                    <Camera className="w-8 h-8 mb-1" />
                    <span className="text-xs">No image selected yet</span>
                  </div>
                )}
              </div>
            </div>

            {/* Choose from device */}
            <div className="space-y-3">
              <div>
                <label className="w-full flex items-center justify-center gap-2 p-3 border-2 border-dashed border-gray-300 dark:border-slate-700 rounded-xl cursor-pointer hover:border-emerald-500 dark:hover:border-emerald-500 hover:bg-emerald-50/50 dark:hover:bg-slate-800 transition bg-slate-50 dark:bg-slate-800/40 text-xs font-semibold text-gray-700 dark:text-gray-300">
                  <Upload className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{photoFile ? photoFile.name : 'Upload New Photo from Device (JPG, PNG, WEBP)'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoFileChange}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-100 dark:border-slate-800">
              <button
                type="button"
                onClick={handleClosePhotoEdit}
                disabled={savingPhoto}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-700 dark:text-gray-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSavePhoto}
                disabled={savingPhoto || !photoFile}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 transition"
              >
                {savingPhoto ? 'Saving Photo...' : 'Save Updated Photo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default Dashboard;
