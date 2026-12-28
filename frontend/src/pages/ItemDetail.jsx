import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLocationFilter } from '../context/LocationContext';
import { useToast } from '../context/ToastContext';
import { useScrollLock } from '../hooks/useScrollLock';
import { formatDateDMY, getLocalTodayIso } from '../utils/dateUtils';
import { MapPin, Calendar, ArrowLeft, CheckCircle2, AlertCircle, Star, ShieldCheck, ShieldAlert, Info, Coins, Flag, Loader2, X, Car, ExternalLink } from 'lucide-react';
import SmartCalendar from '../components/SmartCalendar';
import DateInputDMY from '../components/DateInputDMY';
import TrustBadge from '../components/TrustBadge';
import FavoriteButton from '../components/FavoriteButton';
import { calculateSmartDistance, getItemCoordinates, getCachedRoadDistance, fetchRoadDistance, buildGoogleMapsDirectionsUrl } from '../utils/geo';
import { ItemDetailSkeleton } from '../components/SkeletonCard';
import { resolveItemImageUrl, handleImageError } from '../utils/imageUtils';
import UserAvatar from '../components/UserAvatar';

const REPORT_REASONS = [
  { value: 'FAKE_OR_PRANK', label: 'Fake or Prank Post' },
  { value: 'WRONG_PHOTO', label: 'Wrong / Off-topic Photo' },
  { value: 'INAPPROPRIATE_18_PLUS', label: '18+ / Inappropriate Content' },
  { value: 'SPAM_OR_SCAM', label: 'Spam or Scam' },
  { value: 'OTHER', label: 'Other Issue' },
];

const ItemDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { userCoords, selectedLocation } = useLocationFilter();
  const toast = useToast();

  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [bookedRanges, setBookedRanges] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [stats, setStats] = useState({ averageRating: 0, totalReviews: 0 });
  const [ownerTrust, setOwnerTrust] = useState(null);
  const [isFavorited, setIsFavorited] = useState(false);

  // Request form state
  const [todayIso] = useState(() => getLocalTodayIso());
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [requestSuccess, setRequestSuccess] = useState(false);
  const [requestError, setRequestError] = useState('');

  // Report Listing + AI Referee state
  const [alreadyReported, setAlreadyReported] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('FAKE_OR_PRANK');
  const [reportDetails, setReportDetails] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState('');

  useEffect(() => {
    const checkFavorite = async () => {
      if (!user || !id) return;
      try {
        const res = await api.get('/favorites/ids');
        const ids = res.data || [];
        setIsFavorited(ids.includes(Number(id)));
      } catch (err) {
        console.warn('Could not check favorite', err);
      }
    };
    const checkReportStatus = async () => {
      if (!user || !id) {
        setAlreadyReported(false);
        return;
      }
      try {
        const res = await api.get(`/items/${id}/report-status`);
        setAlreadyReported(Boolean(res.data?.alreadyReported));
      } catch {
        // Non-blocking
      }
    };
    checkFavorite();
    checkReportStatus();
  }, [user, id]);

  // Lock background page scroll while Report Listing modal is open
  useScrollLock(showReportModal);

  useEffect(() => {
    const fetchItemAndDetails = async () => {
      try {
        const [itemRes, rangesRes, reviewsRes, statsRes] = await Promise.all([
          api.get(`/items/${id}`),
          api.get(`/requests/item/${id}/booked-ranges`),
          api.get(`/reviews/item/${id}`),
          api.get(`/reviews/item/${id}/stats`),
        ]);
        setItem(itemRes.data);
        setBookedRanges(rangesRes.data || []);
        setReviews(reviewsRes.data || []);
        setStats(statsRes.data || { averageRating: 0, totalReviews: 0 });

        if (itemRes.data?.ownerId) {
          try {
            const trustRes = await api.get(`/users/${itemRes.data.ownerId}/trust-score`);
            setOwnerTrust(trustRes.data);
          } catch {
            // Ignore trust fetch error
          }
        }
      } catch {
        setError('Item not found or unavailable');
      } finally {
        setLoading(false);
      }
    };
    fetchItemAndDetails();
  }, [id]);
 
  // Hybrid distance: instant Haversine fallback + cached OSRM driving road route on detail page
  const [roadRouteState, setRoadRouteState] = useState({ key: '', route: null });

  const itemCoords = useMemo(() => (item ? getItemCoordinates(item) : null), [item]);
  const smartDistance = useMemo(
    () =>
      item && userCoords?.latitude && userCoords?.longitude
        ? calculateSmartDistance(userCoords, item, selectedLocation?.label)
        : null,
    [item, userCoords, selectedLocation?.label]
  );

  const originLat =
    smartDistance && !smartDistance.isSameNeighborhood ? Number(userCoords?.latitude) : null;
  const originLng =
    smartDistance && !smartDistance.isSameNeighborhood ? Number(userCoords?.longitude) : null;
  const destLat =
    smartDistance && !smartDistance.isSameNeighborhood ? Number(itemCoords?.lat) : null;
  const destLng =
    smartDistance && !smartDistance.isSameNeighborhood ? Number(itemCoords?.lng) : null;
  const roadRouteKey =
    originLat != null &&
    originLng != null &&
    destLat != null &&
    destLng != null &&
    Number.isFinite(originLat) &&
    Number.isFinite(originLng) &&
    Number.isFinite(destLat) &&
    Number.isFinite(destLng)
      ? `${originLat.toFixed(4)},${originLng.toFixed(4)}->${destLat.toFixed(4)},${destLng.toFixed(4)}`
      : '';

  const cachedRoadRoute = useMemo(
    () =>
      roadRouteKey
        ? getCachedRoadDistance(
            { latitude: originLat, longitude: originLng },
            { lat: destLat, lng: destLng }
          )
        : null,
    [roadRouteKey, originLat, originLng, destLat, destLng]
  );

  useEffect(() => {
    if (!roadRouteKey || cachedRoadRoute) return undefined;
    let cancelled = false;
    fetchRoadDistance(
      { latitude: originLat, longitude: originLng },
      { lat: destLat, lng: destLng },
      { timeoutMs: 3000 }
    ).then((route) => {
      if (!cancelled && route) {
        setRoadRouteState({ key: roadRouteKey, route });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [roadRouteKey, cachedRoadRoute, originLat, originLng, destLat, destLng]);

  const activeRoadRoute =
    (roadRouteKey && roadRouteState.key === roadRouteKey ? roadRouteState.route : null) ||
    cachedRoadRoute;
  const mapsDirectionsUrl = useMemo(
    () => buildGoogleMapsDirectionsUrl(userCoords, itemCoords),
    [userCoords, itemCoords]
  );

  // Real-time Date Conflict Shield detection
  const conflictRange = useMemo(() => {
    if (!startDate || !endDate) return null;
    for (const r of bookedRanges) {
      if (r.startDate <= endDate && r.endDate >= startDate) {
        return r;
      }
    }
    return null;
  }, [startDate, endDate, bookedRanges]);

  const handleBorrowSubmit = async (e) => {
    e.preventDefault();
    setRequestError('');
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    if (conflictRange) {
      setRequestError(
        `Cannot submit request: Chosen dates overlap with a confirmed booking (${formatDateDMY(conflictRange.startDate)} to ${formatDateDMY(conflictRange.endDate)}).`
      );
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/requests', {
        itemId: item.id,
        startDate,
        endDate,
        message,
      });
      setRequestSuccess(true);
    } catch (err) {
      setRequestError(err.response?.data?.message || 'Failed to submit borrow request');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <ItemDetailSkeleton />;
  }

  if (error || !item) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 text-center">
        <p className="text-red-600 font-semibold">{error || 'Item not found'}</p>
        <Link to="/" className="mt-4 inline-block text-emerald-600 font-medium">
          &larr; Back to catalog
        </Link>
      </div>
    );
  }

  const isOwner = user && user.id === item.ownerId;
  const isAvailable = item.status === 'AVAILABLE';

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-2 text-sm font-semibold text-gray-600 dark:text-gray-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Items
      </Link>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 bg-white dark:bg-slate-900 p-5 sm:p-8 rounded-3xl border border-slate-300 dark:border-slate-800 shadow-sm">
        {/* Left: Image & Tags */}
        <div className="space-y-4">
          <div className="relative rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 aspect-square border border-slate-300/80 dark:border-slate-800">
            <img
              src={resolveItemImageUrl(item.imageUrl, item.category, item.title)}
              alt={item.title}
              className="w-full h-full object-cover"
              onError={(e) => handleImageError(e, item.category, item.title)}
            />
            <div className="absolute top-4 left-4 bg-emerald-600 text-white text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider">
              {item.category}
            </div>
            <div className="absolute top-4 right-4">
              <span
                className={`px-3 py-1 rounded-full text-xs font-semibold ${
                  isAvailable
                    ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300'
                    : 'bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300'
                }`}
              >
                {item.status}
              </span>
            </div>
          </div>

          {/* Owner Info Card & Direct WhatsApp Connect */}
          <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-gray-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Listed By Owner</h4>
              {ownerTrust && (
                <TrustBadge trust={ownerTrust} />
              )}
            </div>
            <div className="flex items-center gap-3">
              <UserAvatar
                src={item.ownerAvatarUrl}
                name={item.ownerName}
                sizeClass="w-10 h-10"
                textClass="text-sm"
              />
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-gray-800 dark:text-gray-200 text-sm truncate">{item.ownerName}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{item.ownerEmail}</p>
                {item.ownerPhone && (
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center gap-1 mt-0.5">
                    <ShieldCheck className="w-3 h-3 text-emerald-500 shrink-0" />
                    <span className="font-mono text-emerald-700 dark:text-emerald-400 font-medium">{item.ownerPhone}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Quick Trust Highlights */}
            {ownerTrust && (
              <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
                <div className="bg-white dark:bg-slate-900/60 p-2 rounded-xl border border-gray-100 dark:border-slate-800 text-gray-600 dark:text-gray-400">
                  <span className="font-bold text-emerald-600 dark:text-emerald-400 block">{ownerTrust.completedReturns} returns</span>
                  <span>{ownerTrust.onTimeRate}% on-time</span>
                </div>
                <div className="bg-white dark:bg-slate-900/60 p-2 rounded-xl border border-gray-100 dark:border-slate-800 text-gray-600 dark:text-gray-400">
                  <span className="font-bold text-gray-900 dark:text-white block">{ownerTrust.itemsLentCount} lends</span>
                  <span>{ownerTrust.memberSince}</span>
                </div>
              </div>
            )}

            {/* Safe In-App Direct Lending Notice */}
            {!isOwner && (
              <div className="pt-2 border-t border-gray-200/60 dark:border-slate-700/60">
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 text-xs">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  <span>Protected In-App Handover & Real-Time Chat</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Details & Request Form */}
        <div className="flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 dark:text-white flex-1">{item.title}</h1>
              <div className="flex items-center gap-2 flex-shrink-0">
                {stats.totalReviews > 0 && (
                  <div className="flex items-center gap-1 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 py-1 rounded-xl">
                    <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                    <span className="font-bold text-amber-900 dark:text-amber-300 text-sm">{stats.averageRating}</span>
                    <span className="text-xs text-amber-700 dark:text-amber-400">({stats.totalReviews})</span>
                  </div>
                )}
                <FavoriteButton
                  itemId={item.id}
                  isFavorited={isFavorited}
                  onToggle={(_, fav) => setIsFavorited(fav)}
                  size="md"
                  showLabel={true}
                />
              </div>
            </div>

            {/* Pricing & Advance Deposit Pills */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span className="px-3 py-1 rounded-xl font-black text-xs sm:text-sm bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/80 shadow-2xs">
                {item.dailyRate > 0 ? `₹${item.dailyRate} / day` : 'Free to Borrow 🎁'}
              </span>
              {item.securityDeposit > 0 ? (
                <span className="px-3 py-1 rounded-xl text-xs font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/80 flex items-center gap-1.5 shadow-2xs">
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  ₹{item.securityDeposit} Refundable Advance
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-xl text-xs font-medium bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-gray-400 border border-gray-200 dark:border-slate-700">
                  Zero Security Deposit
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-sm text-gray-500 dark:text-gray-400">
              <span className="flex items-center gap-1">
                <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                {item.location || 'Community Hub'}
              </span>
              {activeRoadRoute ? (
                <span
                  title="Estimated road distance & travel time for Indian roads; click Directions for real-time traffic"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1 rounded-xl border border-emerald-200 dark:border-emerald-800/60 shadow-2xs"
                >
                  <Car className="w-3.5 h-3.5 shrink-0" />
                  <span>{activeRoadRoute.formatted}</span>
                </span>
              ) : (
                smartDistance?.formatted && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1 rounded-xl border border-emerald-200 dark:border-emerald-800/60 shadow-2xs">
                    <span>{smartDistance.formatted}</span>
                  </span>
                )
              )}
              {mapsDirectionsUrl && (
                <a
                  href={mapsDirectionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={
                    userCoords?.latitude
                      ? 'Open live route & traffic in Google Maps'
                      : 'View approximate pickup area in Google Maps'
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 hover:border-emerald-400 dark:hover:border-emerald-600 hover:text-emerald-700 dark:hover:text-emerald-300 px-2.5 py-1 rounded-xl shadow-2xs transition"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span>{userCoords?.latitude ? 'Directions' : 'View on Map'}</span>
                </a>
              )}
            </div>

            <div className="border-t border-b border-gray-100 dark:border-slate-800 py-4">
              <h3 className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">Item Description</h3>
              <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed whitespace-pre-line">
                {item.description || 'No detailed description provided by the owner.'}
              </p>
            </div>
          </div>

          {/* Borrow Request Section */}
          <div className="bg-slate-50 dark:bg-slate-800/40 p-6 rounded-2xl border border-slate-300 dark:border-slate-800 shadow-2xs">
            {isOwner ? (
              <div className="text-center py-4 space-y-2">
                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">You listed this item!</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Track incoming borrow requests from your lender dashboard.
                </p>
                <Link
                  to="/dashboard"
                  className="inline-block mt-2 px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-semibold hover:bg-emerald-700 transition"
                >
                  Go to Dashboard
                </Link>
              </div>
            ) : requestSuccess ? (
              <div className="text-center py-4 space-y-2">
                <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                <h4 className="font-bold text-gray-800 text-base">Request Submitted!</h4>
                <p className="text-xs text-gray-600">
                  The owner ({item.ownerName}) has been notified. You can track this request on your dashboard.
                </p>
                <Link
                  to="/dashboard"
                  className="inline-block mt-3 px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-semibold hover:bg-emerald-700 transition"
                >
                  View My Requests
                </Link>
              </div>
            ) : item.status === 'UNAVAILABLE' ? (
              <div className="text-center py-4 space-y-2">
                <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
                <h4 className="font-bold text-gray-800 dark:text-gray-200 text-sm">Listing Unavailable</h4>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  This item is currently marked as unavailable by the owner.
                </p>
              </div>
            ) : (
              <form onSubmit={handleBorrowSubmit} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-gray-800 dark:text-gray-200 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    Request to Borrow
                  </h3>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-200/50 dark:border-emerald-800/50">
                    <ShieldCheck className="w-3 h-3" />
                    Conflict Shield Active
                  </span>
                </div>

                {item.status === 'BORROWED' && (
                  <div className="p-3 bg-blue-50 dark:bg-blue-950/40 rounded-xl border border-blue-200 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-300 flex items-start gap-2">
                    <Info className="w-4 h-4 flex-shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                    <div>
                      <span className="font-bold">Currently in use by a neighbor.</span> You can still select upcoming open dates on the calendar below to reserve in advance!
                    </div>
                  </div>
                )}

                {/* Interactive Smart Calendar with Booked Slots */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
                      📅 Availability Calendar
                    </span>
                    <span className="text-[11px] text-gray-500 dark:text-gray-400">
                      Tap dates to pick your borrow slot
                    </span>
                  </div>
                  <SmartCalendar
                    bookedRanges={bookedRanges}
                    startDate={startDate}
                    endDate={endDate}
                    onSelectRange={({ startDate: s, endDate: e }) => {
                      setStartDate(s);
                      setEndDate(e);
                      setRequestError('');
                    }}
                  />
                </div>

                {/* Date Conflict Shield Alert */}
                {conflictRange && (
                  <div className="flex items-start gap-2.5 p-3 bg-red-50 dark:bg-red-950/50 rounded-xl border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 animate-fadeIn">
                    <ShieldAlert className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                    <div>
                      <span className="font-bold">🛡️ Date Conflict Shield:</span> The selected range ({formatDateDMY(startDate)} to {formatDateDMY(endDate)}) overlaps with an existing booking ({formatDateDMY(conflictRange.startDate)} to {formatDateDMY(conflictRange.endDate)}). Please choose available dates on the calendar.
                    </div>
                  </div>
                )}

                {requestError && (
                  <div className="p-2.5 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs rounded-xl border border-red-200 dark:border-red-900">
                    {requestError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Start Date</label>
                    <DateInputDMY
                      required
                      min={todayIso}
                      value={startDate}
                      ariaLabel="Start Date"
                      onChange={(nextStart) => {
                        setStartDate(nextStart);
                        setRequestError('');
                      }}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 rounded-xl border border-gray-300 dark:border-slate-700 text-xs outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">End Date</label>
                    <DateInputDMY
                      required
                      min={startDate || todayIso}
                      value={endDate}
                      ariaLabel="End Date"
                      onChange={(nextEnd) => {
                        setEndDate(nextEnd);
                        setRequestError('');
                      }}
                      className="w-full px-3 py-2 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 rounded-xl border border-gray-300 dark:border-slate-700 text-xs outline-none"
                    />
                  </div>
                </div>

                {/* Live Rental Fee & Advance Deposit Net Settlement Card */}
                {((item.dailyRate || 0) > 0 || (item.securityDeposit || 0) > 0) && startDate && endDate && (() => {
                  const days = Math.max(1, Math.ceil((new Date(endDate) - new Date(startDate)) / (1000 * 60 * 60 * 24)) + 1);
                  const rate = item.dailyRate || 0;
                  const deposit = item.securityDeposit || 0;
                  const rentalFee = rate * days;
                  const refund = Math.max(0, deposit - rentalFee);

                  return (
                    <div className="p-3.5 bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-emerald-950/30 dark:to-teal-950/30 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 space-y-2 text-xs animate-in fade-in">
                      <div className="flex items-center justify-between font-bold text-gray-900 dark:text-white border-b border-emerald-200/60 dark:border-emerald-800/60 pb-1.5">
                        <span className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300">
                          <Coins className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          Settlement Summary
                        </span>
                        <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                          {days} Day{days > 1 ? 's' : ''} Duration
                        </span>
                      </div>
                      <div className="space-y-1 text-gray-600 dark:text-gray-300 text-[11px]">
                        <div className="flex justify-between">
                          <span>Rental Fee ({days} days @ ₹{rate}/day):</span>
                          <span className="font-bold text-gray-900 dark:text-white">₹{rentalFee}</span>
                        </div>
                        {deposit > 0 && (
                          <div className="flex justify-between">
                            <span>Advance Deposit (paid at pickup):</span>
                            <span className="font-bold text-amber-700 dark:text-amber-400">₹{deposit}</span>
                          </div>
                        )}
                        {deposit > 0 && (
                          <div className="flex justify-between pt-1 border-t border-emerald-200/40 dark:border-emerald-800/40 font-bold text-xs text-emerald-800 dark:text-emerald-300">
                            <span>Balance Refund (Owner returns to you):</span>
                            <span className="font-black text-sm text-emerald-600 dark:text-emerald-400">₹{refund}</span>
                          </div>
                        )}
                      </div>
                      <p className="text-[10px] text-gray-400 dark:text-gray-500 leading-tight">
                        💡 Advance is paid to owner at handover. When you return the item in good condition, the owner refunds your balance of ₹{refund}.
                      </p>
                    </div>
                  );
                })()}

                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">Message to Owner (optional)</label>
                  <textarea
                    rows={2}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Hi! I need this for a project. I will return it safely on time."
                    className="w-full px-3 py-2 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 rounded-xl border border-gray-300 dark:border-slate-700 text-xs focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting || !startDate || !endDate || !!conflictRange}
                  className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold rounded-xl text-sm transition shadow-sm flex items-center justify-center gap-2"
                >
                  {conflictRange ? (
                    <>
                      <ShieldAlert className="w-4 h-4" />
                      Dates Conflict With Reserved Booking
                    </>
                  ) : submitting ? (
                    'Sending Request...'
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      Send Borrow Request
                    </>
                  )}
                </button>
              </form>
            )}
          </div>

          {/* Report Listing Button (non-owners only) */}
          {!isOwner && (
            <div className="flex items-center justify-center sm:justify-end pt-1">
              {alreadyReported ? (
                <span className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl border border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-800/40 text-xs leading-none font-semibold text-gray-400 dark:text-slate-500">
                  <Flag className="w-3 h-3 shrink-0" />
                  <span>Reported for AI review</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!isAuthenticated) {
                      toast.info('Please log in to report a listing.');
                      navigate('/login');
                      return;
                    }
                    setReportError('');
                    setShowReportModal(true);
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl border border-gray-200 dark:border-slate-700/80 bg-white dark:bg-slate-800/70 hover:bg-red-50 dark:hover:bg-red-950/40 hover:border-red-300 dark:hover:border-red-500/60 text-xs leading-none font-semibold text-gray-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 shadow-2xs active:scale-[0.98] transition"
                >
                  <Flag className="w-3 h-3 shrink-0 text-red-500/80 dark:text-red-400/90" />
                  <span>Report Listing</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Report Listing Modal (Gemini AI Referee) */}
      {showReportModal && (
        <div
          className="fixed inset-0 !mt-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overscroll-contain"
          onClick={() => !reporting && setShowReportModal(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 w-full max-w-md max-h-[90vh] overflow-y-auto overscroll-contain rounded-2xl border border-gray-200 dark:border-slate-800 shadow-2xl p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400">
                  <Flag className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900 dark:text-white">Report Listing</h3>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 line-clamp-1">{item.title}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={reporting}
                onClick={() => setShowReportModal(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-800 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                Why are you reporting this item?
              </label>
              <div className="space-y-1.5">
                {REPORT_REASONS.map((r) => (
                  <label
                    key={r.value}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer transition ${
                      reportReason === r.value
                        ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                        : 'border-gray-200 dark:border-slate-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <input
                      type="radio"
                      name="reportReason"
                      value={r.value}
                      checked={reportReason === r.value}
                      onChange={(e) => setReportReason(e.target.value)}
                      disabled={reporting}
                      className="accent-red-600"
                    />
                    <span>{r.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                Additional details <span className="text-red-500">*</span>
              </label>
              <textarea
                rows={2}
                required
                maxLength={300}
                value={reportDetails}
                onChange={(e) => {
                  setReportDetails(e.target.value);
                  if (reportError) setReportError('');
                }}
                disabled={reporting}
                placeholder="Briefly describe what looks wrong..."
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 rounded-xl border border-gray-200 dark:border-slate-700 text-xs focus:ring-2 focus:ring-red-500 outline-none"
              />
            </div>

            {reportError && (
              <div className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 rounded-xl px-3 py-2">
                {reportError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={reporting}
                onClick={() => setShowReportModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-700 dark:text-gray-300 transition disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={reporting}
                onClick={async () => {
                  if (!reportDetails.trim()) {
                    setReportError('Please describe the problem in additional details.');
                    return;
                  }
                  setReporting(true);
                  setReportError('');
                  try {
                    const res = await api.post(`/items/${id}/report`, {
                      reason: reportReason,
                      details: reportDetails.trim(),
                    });
                    const data = res.data || {};
                    setShowReportModal(false);
                    setReportDetails('');
                    setAlreadyReported(true);
                    if (data.itemRemoved) {
                      toast.success(data.message || 'Listing removed after automated review.');
                      navigate('/');
                    } else if (data.itemHidden) {
                      toast.success(data.message || 'Listing hidden after automated review.');
                      setItem((prev) => (prev ? { ...prev, status: 'UNAVAILABLE' } : prev));
                    } else {
                      toast.info(data.message || 'Report reviewed.');
                    }
                  } catch (err) {
                    setReportError(
                      err.response?.data?.message || 'Could not submit report. Please try again.'
                    );
                  } finally {
                    setReporting(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white shadow-xs transition disabled:opacity-50"
              >
                {reporting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Reviewing...
                  </>
                ) : (
                  'Submit Report'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Community Reviews Section */}
      <div className="bg-white dark:bg-slate-900 p-5 sm:p-8 rounded-3xl border border-slate-300 dark:border-slate-800 shadow-sm space-y-5 sm:space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-2">
            <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
            <h3 className="font-extrabold text-gray-900 dark:text-white text-lg">Community Reviews</h3>
            <span className="text-xs bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded-full font-semibold">
              {stats.totalReviews}
            </span>
          </div>
          {stats.totalReviews > 0 && (
            <div className="text-sm font-semibold text-gray-700 dark:text-gray-300">
              Average: <span className="text-amber-600 dark:text-amber-400 font-bold">{stats.averageRating} / 5.0</span>
            </div>
          )}
        </div>

        {reviews.length === 0 ? (
          <div className="text-center py-8 text-gray-400 dark:text-gray-500 text-xs space-y-1">
            <p className="font-medium text-gray-500 dark:text-gray-400">No reviews yet for this item</p>
            <p>Borrow this item and be the first to leave a review once returned!</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {reviews.map((rev) => (
              <div key={rev.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-gray-100 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <UserAvatar
                      src={rev.reviewerAvatarUrl}
                      name={rev.reviewerName}
                      sizeClass="w-7 h-7"
                      textClass="text-xs"
                    />
                    <span className="font-bold text-gray-800 dark:text-gray-200 text-xs">{rev.reviewerName}</span>
                  </div>
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`w-3.5 h-3.5 ${
                          s <= rev.rating ? 'fill-amber-400 text-amber-400' : 'text-gray-200 dark:text-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                {rev.comment && (
                  <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed italic">
                    "{rev.comment}"
                  </p>
                )}
                <p className="text-[10px] text-gray-400 dark:text-gray-500">
                  {formatDateDMY(rev.createdAt)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ItemDetail;
