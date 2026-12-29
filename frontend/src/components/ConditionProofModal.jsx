import React, { useState, useEffect } from 'react';
import {
  Camera,
  X,
  ShieldCheck,
  Clock,
  ArrowRight,
  ZoomIn,
  Upload,
  CheckCircle2,
  DollarSign,
  Loader2,
  Eye,
  Info,
  Trash2,
  Lock
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { useScrollLock } from '../hooks/useScrollLock';
import { resolveItemImageUrl, prepareBrowserCompatibleImage } from '../utils/imageUtils';
import LiveCameraModal from './LiveCameraModal';

const ConditionProofModal = ({
  isOpen,
  onClose,
  request,
  currentUser,
  onSettleRefund,
  onSnapshotUpdated,
  isSettlingRefund = false
}) => {
  const toast = useToast();
  useScrollLock(Boolean(isOpen && request));
  const [lightboxImage, setLightboxImage] = useState(null);
  const [uploadingStage, setUploadingStage] = useState(null);
  const [removingStage, setRemovingStage] = useState(null);
  const [pickupNoteInput, setPickupNoteInput] = useState('');
  const [returnNoteInput, setReturnNoteInput] = useState('');
  const [editingNoteStage, setEditingNoteStage] = useState(null);
  const [cameraStage, setCameraStage] = useState(null);
  const [syncedRequest, setSyncedRequest] = useState(null);

  const reqId = request?.id;
  const reqOwnerId = request?.ownerId;
  const currentUserId = currentUser?.id;

  // Sync live booking state locally inside modal on open (never triggers parent loading skeleton)
  useEffect(() => {
    if (!isOpen || !reqId) return undefined;
    let active = true;
    const isLenderView = currentUserId != null && Number(currentUserId) === Number(reqOwnerId);
    const endpoint = isLenderView ? '/requests/received' : '/requests/borrowed';
    api
      .get(endpoint)
      .then((res) => {
        if (!active || !Array.isArray(res.data)) return;
        const fresh = res.data.find((r) => Number(r.id) === Number(reqId));
        if (fresh) {
          setSyncedRequest(fresh);
        }
      })
      .catch(() => {
        // fallback silently to existing request prop
      });
    return () => {
      active = false;
    };
  }, [isOpen, reqId, reqOwnerId, currentUserId]);

  const activeRequest = syncedRequest && Number(syncedRequest.id) === Number(request?.id)
    ? syncedRequest
    : request;

  if (!isOpen || !activeRequest) return null;

  const {
    id,
    itemTitle,
    borrowerName,
    ownerName,
    ownerId,
    handoverAt,
    returnedAt,
    pickupPhotoUrl,
    pickupConditionNote,
    returnPhotoUrl,
    returnConditionNote,
    securityDeposit = 0,
    refundAmount,
    paymentStatus,
    status
  } = activeRequest;

  const isOwner = currentUser?.id != null && Number(currentUser.id) === Number(ownerId);
  const resolvedPickupUrl = pickupPhotoUrl ? resolveItemImageUrl(pickupPhotoUrl) : '';
  const resolvedReturnUrl = returnPhotoUrl ? resolveItemImageUrl(returnPhotoUrl) : '';
  const isHandedOver = Boolean(handoverAt);
  const isReturned = status === 'RETURNED' || !!returnedAt;
  const canEditPickup = isOwner && status === 'ACCEPTED' && !isHandedOver && !isReturned;
  const canEditReturn = !isOwner && status === 'ACCEPTED' && isHandedOver && !isReturned && Boolean(pickupPhotoUrl);
  const isRefundSettled = paymentStatus === 'REFUND_SETTLED';
  const effectiveRefund = refundAmount != null ? refundAmount : securityDeposit;

  const formatDate = (dateStr) => {
    if (!dateStr) return null;
    return new Date(dateStr).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const uploadSnapshotFile = async (file, stage) => {
    if (!file || !stage) return;

    setUploadingStage(stage);
    try {
      const { file: readyFile } = await prepareBrowserCompatibleImage(file, {
        onConverting: () => toast.info('Converting iPhone HEIC photo...'),
      });

      // Validate size (max 10MB)
      if (readyFile.size > 10 * 1024 * 1024) {
        toast.error('Image size must be less than 10MB');
        return;
      }

      const formData = new FormData();
      formData.append('file', readyFile);
      const uploadRes = await api.post('/files/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      const photoUrl = uploadRes.data.url || uploadRes.data.fileUrl;
      const note = stage === 'pickup' 
        ? (pickupNoteInput || pickupConditionNote || '') 
        : (returnNoteInput || returnConditionNote || '');

      const updateRes = await api.post(`/requests/${id}/condition-photo`, {
        stage,
        photoUrl,
        conditionNote: note
      });

      toast.success(`${stage === 'pickup' ? 'Pickup' : 'Return'} snapshot uploaded! 📸`);
      setSyncedRequest(updateRes.data);
      if (onSnapshotUpdated) {
        onSnapshotUpdated(updateRes.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || err?.message || 'Failed to upload photo');
    } finally {
      setUploadingStage(null);
    }
  };

  const handleFileInputChange = (e, stage) => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    if (file) {
      uploadSnapshotFile(file, stage);
    }
    inputEl.value = '';
  };

  const handleRemovePhoto = async (stage) => {
    setRemovingStage(stage);
    try {
      const res = await api.delete(`/requests/${id}/condition-photo`, {
        params: { stage }
      });
      toast.success(`${stage === 'pickup' ? 'Pickup' : 'Return'} snapshot removed.`);
      setSyncedRequest(res.data);
      if (onSnapshotUpdated) {
        onSnapshotUpdated(res.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to remove snapshot');
    } finally {
      setRemovingStage(null);
    }
  };

  const handleSaveNote = async (stage) => {
    const note = stage === 'pickup' ? pickupNoteInput : returnNoteInput;
    const photoUrl = stage === 'pickup' ? pickupPhotoUrl : returnPhotoUrl;

    try {
      const updateRes = await api.post(`/requests/${id}/condition-photo`, {
        stage,
        photoUrl: photoUrl || '',
        conditionNote: note
      });

      toast.success('Condition notes updated! 📝');
      setEditingNoteStage(null);
      if (onSnapshotUpdated) {
        onSnapshotUpdated(updateRes.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update note');
    }
  };

  return (
    <div
      className="fixed inset-0 !mt-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm overscroll-contain animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 w-full max-w-3xl rounded-3xl shadow-2xl border border-gray-200 dark:border-slate-800 flex flex-col max-h-[90vh] overflow-hidden animate-scaleUp"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Fixed Header */}
        <div className="flex-shrink-0 flex items-start justify-between border-b border-gray-100 dark:border-slate-800 px-5 sm:px-7 py-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 rounded-xl">
                <Camera className="w-5 h-5" />
              </div>
              <h3 className="font-extrabold text-lg sm:text-xl text-gray-900 dark:text-white">
                Before & After Condition Snapshots
              </h3>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Deposit protection & verified physical condition records for <strong>{itemTitle}</strong>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-5 space-y-5">

        {/* Transaction Summary Pill */}
        <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-gray-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600 dark:text-gray-400">
          <span>
            <strong>Lender:</strong> {ownerName}
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-gray-400 hidden sm:inline" />
          <span>
            <strong>Borrower:</strong> {borrowerName}
          </span>
          <div className="flex items-center gap-2">
            {pickupPhotoUrl && returnPhotoUrl ? (
              <span className="flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800/50">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Both Snapshots Recorded
              </span>
            ) : pickupPhotoUrl || returnPhotoUrl ? (
              <span className="flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 rounded-md border border-amber-200 dark:border-amber-800/50">
                <Info className="w-3.5 h-3.5" />
                1 of 2 Snapshots Recorded
              </span>
            ) : (
              <span className="flex items-center gap-1 text-gray-400 dark:text-gray-500">
                <ShieldCheck className="w-3.5 h-3.5" />
                Ready for Inspection
              </span>
            )}
          </div>
        </div>

        {/* Deposit Protection Status Banner */}
        {securityDeposit > 0 && (
          <div className={`p-4 rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
            isRefundSettled
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/50 text-emerald-900 dark:text-emerald-200'
              : isReturned
              ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/50 text-amber-900 dark:text-amber-200'
              : 'bg-indigo-50 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800/50 text-indigo-900 dark:text-indigo-200'
          }`}>
            <div className="flex items-center gap-3">
              <div className={`p-2.5 rounded-xl ${
                isRefundSettled
                  ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-100 dark:bg-amber-900/60 text-amber-600 dark:text-amber-400'
              }`}>
                <DollarSign className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-bold text-sm whitespace-nowrap">
                    Security Deposit: ₹{securityDeposit}
                  </h4>
                  <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full whitespace-nowrap ${
                    isRefundSettled
                      ? 'bg-emerald-200 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-300'
                      : isReturned
                      ? 'bg-amber-200 dark:bg-amber-900 text-amber-800 dark:text-amber-300'
                      : 'bg-blue-200 dark:bg-blue-900 text-blue-800 dark:text-blue-300'
                  }`}>
                    {isRefundSettled ? 'REFUND SETTLED' : isReturned ? 'AWAITING REFUND' : 'HELD IN ESCROW'}
                  </span>
                </div>
                <p className="text-xs opacity-80 mt-0.5">
                  {isRefundSettled
                    ? `✓ Full security deposit refund of ₹${effectiveRefund} was settled to ${borrowerName}.`
                    : isReturned
                    ? isOwner
                      ? 'Inspect the return photo below. If condition matches pickup, release the deposit in 1-click!'
                      : `Awaiting lender inspection. ₹${effectiveRefund} refundable upon spotless return.`
                    : 'Held securely during rental period. Protected against accidental damage disputes.'}
                </p>
              </div>
            </div>

            {/* Lender 1-Click Release Action */}
            {isOwner && isReturned && !isRefundSettled && onSettleRefund && (
              <button
                type="button"
                onClick={() => onSettleRefund(id, effectiveRefund)}
                disabled={isSettlingRefund}
                className="w-full sm:w-auto flex-shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-sm hover:shadow active:scale-98 disabled:opacity-50"
              >
                {isSettlingRefund ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Settling...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Release ₹{effectiveRefund} Deposit Now
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {/* Side-by-Side Before & After Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
          {/* 1. Pickup Condition (Before) */}
          <div className="space-y-3 p-4 rounded-2xl bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-800/60 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 min-h-[26px]">
                <span className="px-2.5 py-1 bg-emerald-600 text-white rounded-lg text-[10px] font-black uppercase tracking-wider whitespace-nowrap">
                  1. Pickup (Before)
                </span>
                {handoverAt && (
                  <span className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center gap-1 whitespace-nowrap">
                    <Clock className="w-3 h-3 text-emerald-600 flex-shrink-0" />
                    {formatDate(handoverAt)}
                  </span>
                )}
              </div>

              {/* Photo Area */}
              <div className="relative w-full aspect-4/3 max-h-60 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-950 border border-emerald-200 dark:border-emerald-800/50 flex items-center justify-center group">
                {resolvedPickupUrl ? (
                  <>
                    <img
                      src={resolvedPickupUrl}
                      alt="Item condition at pickup"
                      className="w-full h-full object-contain transition duration-300 group-hover:scale-105"
                    />
                    <button
                      type="button"
                      onClick={() => setLightboxImage({
                        url: resolvedPickupUrl,
                        title: 'Pickup Snapshot (Before Handover)',
                        date: formatDate(handoverAt),
                        note: pickupConditionNote
                      })}
                      className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-1.5 text-white font-semibold text-xs transition backdrop-blur-2xs cursor-pointer"
                    >
                      <ZoomIn className="w-5 h-5" />
                      Click to Inspect Full Photo
                    </button>
                  </>
                ) : isHandedOver ? (
                  <div className="text-center p-4 space-y-2 text-gray-400 dark:text-gray-500">
                    <Camera className="w-8 h-8 mx-auto opacity-40" />
                    <p className="text-xs font-semibold">Skipped at pickup</p>
                    <p className="text-[10px]">Lender handed over without a pickup snapshot</p>
                  </div>
                ) : (
                  <div className="text-center p-4 space-y-2 text-gray-400 dark:text-gray-500">
                    <Camera className="w-8 h-8 mx-auto opacity-50" />
                    <p className="text-xs font-semibold">No pickup photo captured yet</p>
                    <p className="text-[10px]">Optional: capture before entering Pickup PIN</p>
                  </div>
                )}
              </div>

              {/* Remarks */}
              {editingNoteStage === 'pickup' && canEditPickup ? (
                <div className="space-y-2">
                  <textarea
                    rows={2}
                    value={pickupNoteInput}
                    onChange={(e) => setPickupNoteInput(e.target.value)}
                    placeholder="E.g., Minor scratch on lower edge, comes with battery & charger"
                    className="w-full p-2.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-gray-900 dark:text-white focus:ring-2 focus:ring-emerald-500"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingNoteStage(null)}
                      className="px-2.5 py-1 text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveNote('pickup')}
                      className="px-3 py-1 bg-emerald-600 text-white rounded-lg text-xs font-semibold"
                    >
                      Save Note
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-emerald-200/60 dark:border-emerald-800/40 text-xs">
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="text-[10px] font-bold text-gray-400 uppercase">
                      Pickup Condition Remarks
                    </span>
                    {canEditPickup && (
                      <button
                        type="button"
                        onClick={() => {
                          setPickupNoteInput(pickupConditionNote || '');
                          setEditingNoteStage('pickup');
                        }}
                        className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
                      >
                        {pickupConditionNote ? 'Edit' : '+ Add Note'}
                      </button>
                    )}
                  </div>
                  {pickupConditionNote ? (
                    <p className="text-gray-700 dark:text-gray-300 italic">
                      "{pickupConditionNote}"
                    </p>
                  ) : (
                    <p className="text-[11px] text-gray-400 italic">
                      No remarks added.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Upload / Replace / Remove Action — Lender only, strictly BEFORE Pickup PIN */}
            <div className="pt-2">
              {canEditPickup ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCameraStage('pickup')}
                    disabled={uploadingStage !== null || removingStage !== null}
                    className="inline-flex items-center justify-center gap-1.5 flex-1 min-w-[115px] py-2 px-3 bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-semibold cursor-pointer transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {uploadingStage === 'pickup' ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Uploading...
                      </>
                    ) : (
                      <>
                        <Camera className="w-3.5 h-3.5 shrink-0" />
                        Live Camera
                      </>
                    )}
                  </button>
                  <label
                    className={`inline-flex items-center justify-center gap-1.5 flex-1 min-w-[115px] py-2 px-3 bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 rounded-xl text-xs font-semibold cursor-pointer transition ${
                      uploadingStage !== null || removingStage !== null ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    {pickupPhotoUrl ? 'Update Photo' : 'Upload Photo'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleFileInputChange(e, 'pickup')}
                      disabled={uploadingStage !== null || removingStage !== null}
                    />
                  </label>
                  {pickupPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto('pickup')}
                      disabled={uploadingStage !== null || removingStage !== null}
                      aria-label="Remove pickup snapshot"
                      title="Remove blurry or unwanted photo"
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-300 dark:border-rose-800/80 text-rose-600 dark:text-rose-400 rounded-xl text-xs font-semibold transition disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      {removingStage === 'pickup' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      <span>{removingStage === 'pickup' ? 'Removing...' : 'Remove'}</span>
                    </button>
                  )}
                </div>
              ) : isHandedOver && pickupPhotoUrl ? (
                <div className="inline-flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-xl bg-emerald-100/70 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Locked after Pickup PIN verification</span>
                </div>
              ) : isHandedOver ? (
                <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 py-1.5">
                  No pickup snapshot was recorded before Pickup PIN.
                </p>
              ) : (
                <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 py-1.5">
                  Pickup snapshot can be uploaded by the Lender before Pickup PIN.
                </p>
              )}
            </div>
          </div>

          {/* 2. Return Condition (After) */}
          <div className="space-y-3 p-4 rounded-2xl bg-blue-50/40 dark:bg-blue-950/20 border border-blue-200/70 dark:border-blue-800/60 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 min-h-[26px]">
                <span className="px-2.5 py-1 bg-blue-600 text-white rounded-lg text-[10px] font-black uppercase tracking-wider whitespace-nowrap">
                  2. Return (After)
                </span>
                {returnedAt ? (
                  <span className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center gap-1 whitespace-nowrap">
                    <Clock className="w-3 h-3 text-blue-600 flex-shrink-0" />
                    {formatDate(returnedAt)}
                  </span>
                ) : (
                  <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 whitespace-nowrap">
                    Awaiting Return
                  </span>
                )}
              </div>

              {/* Photo Area */}
              <div className="relative w-full aspect-4/3 max-h-60 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-950 border border-blue-200 dark:border-blue-800/50 flex items-center justify-center group">
                {resolvedReturnUrl ? (
                  <>
                    <img
                      src={resolvedReturnUrl}
                      alt="Item condition at return"
                      className="w-full h-full object-contain transition duration-300 group-hover:scale-105"
                    />
                    <button
                      type="button"
                      onClick={() => setLightboxImage({
                        url: resolvedReturnUrl,
                        title: 'Return Snapshot (After Return)',
                        date: formatDate(returnedAt),
                        note: returnConditionNote
                      })}
                      className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-1.5 text-white font-semibold text-xs transition backdrop-blur-2xs cursor-pointer"
                    >
                      <ZoomIn className="w-5 h-5" />
                      Click to Inspect Full Photo
                    </button>
                  </>
                ) : !isHandedOver ? (
                  <div className="text-center p-4 space-y-2 text-gray-400 dark:text-gray-500">
                    <Clock className="w-8 h-8 mx-auto text-amber-500 opacity-60" />
                    <p className="text-xs font-semibold text-gray-600 dark:text-gray-300">
                      Awaiting Pickup Handover
                    </p>
                    <p className="text-[10px]">
                      Opens during return handover if Lender records a pickup photo
                    </p>
                  </div>
                ) : !pickupPhotoUrl ? (
                  <div className="text-center p-4 space-y-2 text-gray-400 dark:text-gray-500">
                    <ShieldCheck className="w-8 h-8 mx-auto opacity-40" />
                    <p className="text-xs font-semibold text-gray-600 dark:text-gray-300">
                      No return snapshot needed
                    </p>
                    <p className="text-[10px]">
                      Skipped at pickup — no before/after proof required
                    </p>
                  </div>
                ) : returnedAt ? (
                  <div className="text-center p-4 space-y-2 text-gray-400 dark:text-gray-500">
                    <Camera className="w-8 h-8 mx-auto opacity-50" />
                    <p className="text-xs font-semibold">No return photo recorded</p>
                  </div>
                ) : (
                  <div className="text-center p-4 space-y-2 text-gray-400 dark:text-gray-500">
                    <Camera className="w-8 h-8 mx-auto text-blue-500 opacity-70" />
                    <p className="text-xs font-semibold text-gray-600 dark:text-gray-300">
                      Return snapshot required
                    </p>
                    <p className="text-[10px]">
                      Borrower must upload before Lender enters Return PIN
                    </p>
                  </div>
                )}
              </div>

              {/* Remarks */}
              {editingNoteStage === 'return' && canEditReturn ? (
                <div className="space-y-2">
                  <textarea
                    rows={2}
                    value={returnNoteInput}
                    onChange={(e) => setReturnNoteInput(e.target.value)}
                    placeholder="E.g., Returned in clean original condition with accessories"
                    className="w-full p-2.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingNoteStage(null)}
                      className="px-2.5 py-1 text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveNote('return')}
                      className="px-3 py-1 bg-blue-600 text-white rounded-lg text-xs font-semibold"
                    >
                      Save Note
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-2.5 bg-white dark:bg-slate-900 rounded-xl border border-blue-200/60 dark:border-blue-800/40 text-xs">
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="text-[10px] font-bold text-gray-400 uppercase">
                      Return Condition Remarks
                    </span>
                    {canEditReturn && (
                      <button
                        type="button"
                        onClick={() => {
                          setReturnNoteInput(returnConditionNote || '');
                          setEditingNoteStage('return');
                        }}
                        className="text-[10px] text-blue-600 dark:text-blue-400 font-semibold hover:underline"
                      >
                        {returnConditionNote ? 'Edit' : '+ Add Note'}
                      </button>
                    )}
                  </div>
                  {returnConditionNote ? (
                    <p className="text-gray-700 dark:text-gray-300 italic">
                      "{returnConditionNote}"
                    </p>
                  ) : (
                    <p className="text-[11px] text-gray-400 italic">
                      {returnedAt
                        ? 'No special remarks recorded at return.'
                        : !isHandedOver || !pickupPhotoUrl
                        ? 'Not required unless a pickup snapshot is recorded.'
                        : 'Remarks can be added before Return PIN.'}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Upload / Replace / Remove Action — Borrower only, after Pickup PIN & before Return PIN, and only when Pickup Snapshot exists */}
            <div className="pt-2">
              {canEditReturn ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCameraStage('return')}
                    disabled={uploadingStage !== null || removingStage !== null}
                    className="inline-flex items-center justify-center gap-1.5 flex-1 min-w-[115px] py-2 px-3 bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/40 border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 rounded-xl text-xs font-semibold cursor-pointer transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {uploadingStage === 'return' ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Uploading...
                      </>
                    ) : (
                      <>
                        <Camera className="w-3.5 h-3.5 shrink-0" />
                        Live Camera
                      </>
                    )}
                  </button>
                  <label
                    className={`inline-flex items-center justify-center gap-1.5 flex-1 min-w-[115px] py-2 px-3 bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/40 border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 rounded-xl text-xs font-semibold cursor-pointer transition ${
                      uploadingStage !== null || removingStage !== null ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    {returnPhotoUrl ? 'Update Photo' : 'Upload Photo'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleFileInputChange(e, 'return')}
                      disabled={uploadingStage !== null || removingStage !== null}
                    />
                  </label>
                  {returnPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto('return')}
                      disabled={uploadingStage !== null || removingStage !== null}
                      aria-label="Remove return snapshot"
                      title="Remove blurry or unwanted photo"
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-300 dark:border-rose-800/80 text-rose-600 dark:text-rose-400 rounded-xl text-xs font-semibold transition disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      {removingStage === 'return' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      <span>{removingStage === 'return' ? 'Removing...' : 'Remove'}</span>
                    </button>
                  )}
                </div>
              ) : isReturned && returnPhotoUrl ? (
                <div className="inline-flex items-center justify-center gap-1.5 w-full py-2 px-3 rounded-xl bg-blue-100/70 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/60 text-[11px] font-semibold text-blue-800 dark:text-blue-300">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>Locked after Return PIN verification</span>
                </div>
              ) : !isHandedOver ? (
                <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 py-1.5">
                  Waiting for Pickup handover first.
                </p>
              ) : !pickupPhotoUrl ? (
                <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 py-1.5">
                  No return snapshot required (Lender skipped pickup photo).
                </p>
              ) : (
                <p className="text-[11px] text-center text-amber-600 dark:text-amber-400 py-1.5 font-medium">
                  Return snapshot must be uploaded by the Borrower before Return PIN.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Mutual Protection Info Note */}
        <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-gray-100 dark:border-slate-800 text-xs text-gray-500 dark:text-gray-400 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
          <span>
            These timestamped before & after photos serve as indisputable mutual proof of condition, protecting both parties and ensuring 100% fair security deposit refunds.
          </span>
        </div>

        </div>

        {/* Fixed Footer */}
        <div className="flex-shrink-0 flex items-center justify-end gap-3 px-5 sm:px-7 py-4 border-t border-gray-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/80">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-6 py-2.5 bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 rounded-xl text-xs font-semibold transition"
          >
            Done Inspecting
          </button>
        </div>
      </div>

      {/* Lightbox / Zoom Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 !mt-0 z-[110] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md overscroll-contain animate-fadeIn"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-w-4xl w-full bg-slate-900 rounded-3xl overflow-hidden shadow-2xl border border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 bg-slate-900/90 flex items-center justify-between border-b border-slate-800">
              <div>
                <h4 className="text-white font-bold text-sm flex items-center gap-2">
                  <Eye className="w-4 h-4 text-emerald-400" />
                  {lightboxImage.title}
                </h4>
                {lightboxImage.date && (
                  <p className="text-slate-400 text-xs mt-0.5">{lightboxImage.date}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-[75vh] flex items-center justify-center overflow-auto p-2 bg-black/40">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                className="max-h-[70vh] w-auto max-w-full object-contain rounded-xl shadow-lg"
              />
            </div>

            {lightboxImage.note && (
              <div className="p-3.5 bg-slate-900 border-t border-slate-800 text-xs text-slate-300">
                <span className="text-slate-500 font-bold block mb-0.5 uppercase text-[10px]">
                  Condition Notes
                </span>
                <p className="italic">"{lightboxImage.note}"</p>
              </div>
            )}
          </div>
        </div>
      )}

      <LiveCameraModal
        isOpen={Boolean(cameraStage)}
        title={cameraStage === 'pickup' ? 'Capture Live Pickup Snapshot' : 'Capture Live Return Snapshot'}
        onClose={() => setCameraStage(null)}
        onCapture={(file) => {
          const targetStage = cameraStage;
          setCameraStage(null);
          uploadSnapshotFile(file, targetStage);
        }}
      />
    </div>
  );
};

export default ConditionProofModal;
