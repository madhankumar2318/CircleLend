import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useLocationFilter } from '../context/LocationContext';
import { useToast } from '../context/ToastContext';
import CreateWishlistModal from '../components/CreateWishlistModal';
import WishlistChatModal from '../components/WishlistChatModal';
import ConfirmModal from '../components/ConfirmModal';
import ScrollableStrip from '../components/ScrollableStrip';
import TrustBadge from '../components/TrustBadge';
import UserAvatar from '../components/UserAvatar';
import { resolveItemImageUrl, handleImageError } from '../utils/imageUtils';
import { formatDateDMY } from '../utils/dateUtils';
import {
  Sparkles,
  Search,
  MapPin,
  PlusCircle,
  CheckCircle2,
  Trash2,
  HandHeart,
  Navigation,
  MessageSquare,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  PackageCheck,
  ExternalLink,
  AlertTriangle,
  XCircle,
  Lock,
} from 'lucide-react';

const CATEGORIES = [
  'All',
  'Electronics',
  'Tools & DIY',
  'Outdoors & Camping',
  'Home & Kitchen',
  'Books & Study',
  'Sports & Fitness',
  'Party & Games',
];

const CommunityWishlist = () => {
  const { user, isAuthenticated } = useAuth();
  const { selectedLocation, setIsModalOpen: openLocationModal, clearLocation } = useLocationFilter();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();

  const [wishlists, setWishlists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState('open');
  const [myItems, setMyItems] = useState([]);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [isScrollingCats, setIsScrollingCats] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  // In-app quick offer states
  const [offeringId, setOfferingId] = useState(null);
  const [offerMessage, setOfferMessage] = useState('');
  const [selectedLinkItemId, setSelectedLinkItemId] = useState('');
  const [submittingOffer, setSubmittingOffer] = useState(false);
  const [decliningOfferId, setDecliningOfferId] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  // In-app Wishlist conversation states
  const [activeChat, setActiveChat] = useState(null);
  const [expandedOffersWishlistId, setExpandedOffersWishlistId] = useState(null);

  const fetchWishlists = useCallback(async () => {
    setLoading(true);
    try {
      if (viewMode === 'my') {
        if (!isAuthenticated) {
          setWishlists([]);
          return;
        }
        const response = await api.get('/wishlists/my-requests');
        let items = response.data || [];
        if (selectedCategory && selectedCategory !== 'All') {
          items = items.filter((w) => w.category === selectedCategory);
        }
        if (appliedSearch) {
          const q = appliedSearch.toLowerCase();
          items = items.filter(
            (w) =>
              w.title?.toLowerCase().includes(q) ||
              w.description?.toLowerCase().includes(q)
          );
        }
        setWishlists(items);
        return;
      }

      const params = {};
      if (selectedCategory && selectedCategory !== 'All') {
        params.category = selectedCategory;
      }
      if (appliedSearch) {
        params.search = appliedSearch;
      }
      if (selectedLocation && selectedLocation.type !== 'ALL' && selectedLocation.value) {
        params.location = selectedLocation.value;
      }
      const response = await api.get('/wishlists', { params });
      setWishlists(response.data || []);
    } catch (err) {
      console.error('Failed to load wishlist requests', err);
    } finally {
      setLoading(false);
    }
  }, [viewMode, isAuthenticated, selectedCategory, appliedSearch, selectedLocation]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchWishlists();
      }
    });
    return () => {
      active = false;
    };
  }, [fetchWishlists]);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    let active = true;
    api
      .get('/items/my-items')
      .then((res) => {
        if (active) setMyItems(res.data || []);
      })
      .catch(() => {
        if (active) setMyItems([]);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  // Automatically open the private chat if navigated from a notification (/wishlist?chatOfferId=...)
  useEffect(() => {
    const chatOfferId = searchParams.get('chatOfferId');
    if (!chatOfferId || loading) return;

    const findAndOpen = (list) => {
      for (const req of list) {
        const foundOffer =
          (req.myOffer && String(req.myOffer.id) === String(chatOfferId) ? req.myOffer : null) ||
          req.offers?.find((o) => String(o.id) === String(chatOfferId));
        if (foundOffer) {
          const isAuthor = Boolean(user && user.id === req.userId);
          const otherParty = isAuthor ? foundOffer.lenderName : req.userName;
          const otherPartyAvatar = isAuthor ? foundOffer.lenderAvatarUrl : req.userAvatarUrl;
          setActiveChat({
            offer: foundOffer,
            wishlistTitle: req.title,
            wishlistCategory: req.category,
            wishlistLocation: req.location,
            otherPartyName: otherParty,
            otherPartyAvatarUrl: otherPartyAvatar,
            isAuthor,
          });
          return true;
        }
      }
      return false;
    };

    if (findAndOpen(wishlists)) return;

    if (isAuthenticated && viewMode !== 'my') {
      api
        .get('/wishlists/my-requests')
        .then((res) => {
          findAndOpen(res.data || []);
        })
        .catch(() => {});
    }
  }, [searchParams, wishlists, loading, user, isAuthenticated, viewMode]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const nextSearch = search.trim();
    if (nextSearch === appliedSearch) {
      fetchWishlists();
    } else {
      setAppliedSearch(nextSearch);
    }
  };

  const handleCreateClick = () => {
    if (!isAuthenticated) {
      toast.warning('Please log in to post an item request.');
      navigate('/login');
      return;
    }
    setIsCreateOpen(true);
  };

  const handleStatusUpdate = (req, newStatus) => {
    const isFulfill = newStatus === 'FULFILLED';
    setConfirmDialog({
      type: 'status-wishlist',
      id: req.id,
      status: newStatus,
      title: isFulfill ? 'Mark Request as Fulfilled?' : 'Close This Request?',
      description: isFulfill
        ? `Confirm that a neighbor helped fulfill "${req.title}". It will move to My Requests.`
        : `No neighbor has offered yet. Closing "${req.title}" removes it from Open Requests as no longer needed.`,
      confirmText: isFulfill ? 'Mark Fulfilled' : 'Close Request',
      variant: isFulfill ? 'success' : 'warning',
      icon: isFulfill ? 'check' : 'warning',
    });
  };

  const handleDelete = (req) => {
    setConfirmDialog({
      type: 'delete-wishlist',
      id: req.id,
      title: 'Delete Wishlist Request?',
      description: `Permanently remove "${req.title}" and its offer conversations? This action cannot be undone.`,
      confirmText: 'Delete Request',
      variant: 'danger',
      icon: 'trash',
    });
  };

  const handleSendInAppOffer = async (wishlistId) => {
    if (!isAuthenticated) {
      toast.warning('Please log in to offer lending an item.');
      navigate('/login');
      return;
    }
    if (!selectedLinkItemId) {
      toast.error('Please select a matching listing or list your item first.');
      return;
    }
    setSubmittingOffer(true);
    try {
      const res = await api.post(`/wishlists/${wishlistId}/offers`, {
        message: offerMessage.trim() || 'I have this item listed and ready to lend safely via CircleLend!',
        linkedItemId: Number(selectedLinkItemId),
      });
      toast.success('Your offer was sent to the neighbor! Opening private chat... 🎉');
      setOfferingId(null);
      setOfferMessage('');
      setSelectedLinkItemId('');
      fetchWishlists();

      // Open in-app chat modal directly with the requester
      const targetWishlist = wishlists.find((w) => w.id === wishlistId);
      if (res.data && targetWishlist) {
        setActiveChat({
          offer: res.data,
          wishlistTitle: targetWishlist.title,
          wishlistCategory: targetWishlist.category,
          wishlistLocation: targetWishlist.location,
          otherPartyName: targetWishlist.userName,
          otherPartyAvatarUrl: targetWishlist.userAvatarUrl,
          isAuthor: false,
        });
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send offer');
    } finally {
      setSubmittingOffer(false);
    }
  };

  const handleDeclineOffer = (offer) => {
    setConfirmDialog({
      type: 'decline-offer',
      id: offer.id,
      title: 'Decline This Offer?',
      description: `Decline ${offer.lenderName || 'this neighbor'}'s offer? They will not be able to re-offer or message you on this request.`,
      confirmText: 'Decline Offer',
      variant: 'danger',
      icon: 'warning',
    });
  };

  const handleConfirmAction = async () => {
    if (!confirmDialog || confirmLoading) return;
    setConfirmLoading(true);
    try {
      if (confirmDialog.type === 'delete-wishlist') {
        await api.delete(`/wishlists/${confirmDialog.id}`);
        toast.success('Request deleted.');
      } else if (confirmDialog.type === 'status-wishlist') {
        await api.patch(`/wishlists/${confirmDialog.id}/status`, { status: confirmDialog.status });
        toast.success(
          confirmDialog.status === 'FULFILLED'
            ? 'Request marked as fulfilled!'
            : 'Request closed.'
        );
      } else if (confirmDialog.type === 'decline-offer') {
        setDecliningOfferId(confirmDialog.id);
        await api.patch(`/wishlists/offers/${confirmDialog.id}/decline`);
        toast.success('Offer declined.');
      }
      setConfirmDialog(null);
      fetchWishlists();
    } catch (err) {
      const fallback =
        confirmDialog.type === 'delete-wishlist'
          ? 'Failed to delete request'
          : confirmDialog.type === 'status-wishlist'
            ? 'Failed to update request status'
            : 'Failed to decline offer';
      toast.error(err.response?.data?.message || fallback);
    } finally {
      setConfirmLoading(false);
      setDecliningOfferId(null);
    }
  };

  const visibleMyItems = isAuthenticated ? myItems : [];
  const availableMyItems = visibleMyItems.filter((item) => item.status === 'AVAILABLE');

  const getUrgencyBadge = (urgency) => {
    const text = urgency || 'Flexible';
    if (text.includes('Today') || text.includes('Urgently')) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
          {text}
        </span>
      );
    }
    if (text.includes('Weekend')) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 dark:bg-blue-950/70 text-blue-800 dark:text-blue-300 border border-blue-300 dark:border-blue-800">
          {text}
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
        {text}
      </span>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 sm:space-y-8">
      {/* Hero Header */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-teal-700 via-emerald-600 to-teal-800 text-white p-6 sm:p-12 shadow-lg">
        <div className="relative z-10 max-w-2xl space-y-3 sm:space-y-4">
          <div className="inline-flex items-center gap-2 bg-white/20 px-3.5 py-1.5 rounded-full text-xs font-semibold backdrop-blur-sm">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Community Wishlist &bull; Reverse Lending</span>
          </div>
          <h1 className="text-2xl sm:text-5xl font-black tracking-tight leading-tight">
            Need an item that isn't listed? <br />
            Ask your neighbors!
          </h1>
          <p className="text-emerald-100 text-sm sm:text-base">
            Post what you're looking for. Neighbors who own it can securely connect and offer to lend it.
          </p>
        </div>
      </div>

      {/* View Mode Tabs + Search, Categories & Location Bar */}
      <div className="space-y-3 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex p-1 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-gray-200 dark:border-slate-800 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setViewMode('open')}
              className={`flex-1 sm:flex-initial px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                viewMode === 'open'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              Open Requests
            </button>
            <button
              type="button"
              onClick={() => {
                if (!isAuthenticated) {
                  toast.warning('Please log in to view your posted requests.');
                  navigate('/login');
                  return;
                }
                setViewMode('my');
              }}
              className={`flex-1 sm:flex-initial px-4 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                viewMode === 'my'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              My Requests
            </button>
          </div>
          <div className="text-[11px] font-medium text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>Areas masked publicly &bull; Offers stay private</span>
          </div>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5 sm:gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-4 top-3.5 text-gray-400 w-5 h-5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projector, drill, tent"
              className="w-full pl-11 pr-4 py-3 rounded-2xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs focus:ring-2 focus:ring-emerald-500 outline-none text-sm text-gray-800 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 sm:flex-initial px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-2xl shadow-xs transition text-sm flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Search className="w-4 h-4 sm:hidden" />
              <span>Search</span>
            </button>
            <button
              type="button"
              onClick={handleCreateClick}
              className="flex-1 sm:flex-initial px-5 py-3 bg-slate-900 dark:bg-emerald-950/70 hover:bg-slate-800 dark:hover:bg-emerald-900/70 text-white dark:text-emerald-300 border border-slate-700 dark:border-emerald-700/70 font-semibold rounded-2xl shadow-xs transition text-sm flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <PlusCircle className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Post a Request</span>
            </button>
          </div>
        </form>

        {/* Category Pills */}
        <ScrollableStrip
          ariaLabel="Wishlist categories"
          className="flex gap-2 py-1 px-0.5"
          onScrollingChange={setIsScrollingCats}
        >
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={(e) => {
                setSelectedCategory(cat);
                e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
              }}
              className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap flex-shrink-0 transition ${
                selectedCategory === cat
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : isScrollingCats
                    ? 'bg-emerald-500/10 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-400/50 dark:border-emerald-700/60'
                    : 'bg-white dark:bg-slate-900 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-slate-800 border border-gray-200 dark:border-slate-800'
              }`}
            >
              {cat}
            </button>
          ))}
        </ScrollableStrip>

        {/* Location Status Bar */}
        {selectedLocation?.type !== 'ALL' ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 px-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-2xl text-xs">
            <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
              <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <span className="leading-snug">
                Showing neighbor requests near <strong className="font-bold underline decoration-emerald-500">{selectedLocation.label}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2 sm:gap-3 self-end sm:self-auto">
              <button
                type="button"
                onClick={() => openLocationModal(true)}
                className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Change
              </button>
              <span className="text-gray-300 dark:text-gray-700">|</span>
              <button
                type="button"
                onClick={clearLocation}
                className="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              >
                Show All India
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 px-4 bg-gray-50 dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-2xl text-xs text-gray-600 dark:text-gray-400">
            <div className="flex items-center gap-2">
              <Navigation className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <span>Showing community requests across all of India.</span>
            </div>
            <button
              type="button"
              onClick={() => openLocationModal(true)}
              className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 self-end sm:self-auto"
            >
              📍 Filter by my neighborhood
            </button>
          </div>
        )}
      </div>

      {/* Wishlist Requests Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="animate-pulse bg-white dark:bg-slate-900 rounded-2xl p-6 space-y-4 border border-gray-100 dark:border-slate-800">
              <div className="h-4 bg-gray-200 dark:bg-slate-800 rounded w-1/3"></div>
              <div className="h-6 bg-gray-200 dark:bg-slate-800 rounded w-3/4"></div>
              <div className="h-16 bg-gray-200 dark:bg-slate-800 rounded"></div>
            </div>
          ))}
        </div>
      ) : wishlists.length === 0 ? (
        <div className="text-center py-16 bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-gray-300 dark:border-slate-800 p-8 space-y-3">
          <HandHeart className="w-12 h-12 text-emerald-500 dark:text-emerald-400 mx-auto mb-2" />
          <h3 className="text-lg font-bold text-gray-800 dark:text-gray-100">
            {viewMode === 'my'
              ? "You haven't posted any requests yet"
              : `No open requests right now ${selectedLocation?.type !== 'ALL' ? `in ${selectedLocation.label}` : ''}`}
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 max-w-md mx-auto">
            {viewMode === 'my'
              ? 'Post what you need, track neighbor offers privately, and fulfill items safely via CircleLend checkout.'
              : 'Need a tool, camera, game, or gear for an event? Post your request and neighbors who have it will respond!'}
          </p>
          <div className="pt-2 flex items-center justify-center">
            <button
              type="button"
              onClick={handleCreateClick}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold transition shadow-sm w-full sm:w-auto"
            >
              Post a Request Now
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-start">
          {wishlists.map((req) => {
            const isAuthor = user && user.id === req.userId;
            const isOpen = req.status === 'OPEN';

            return (
              <div
                key={req.id}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-gray-200 dark:border-slate-800 shadow-sm p-6 flex flex-col justify-between space-y-4 hover:shadow-md transition"
              >
                <div className="space-y-3">
                  {/* Top Bar: Requester & Urgency */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <UserAvatar
                        src={req.userAvatarUrl}
                        name={req.userName}
                        sizeClass="w-8 h-8"
                        textClass="text-xs"
                      />
                      <div>
                        <div className="text-xs font-bold text-gray-800 dark:text-gray-200">
                          {req.userName}
                        </div>
                        <div className="text-[10px] text-gray-400">
                          {req.createdAt ? formatDateDMY(req.createdAt) : 'Recently'}
                        </div>
                      </div>
                    </div>
                    {getUrgencyBadge(req.urgency)}
                  </div>

                  {/* Title & Category & Location */}
                  <div>
                    <h3 className="font-extrabold text-gray-900 dark:text-white text-base leading-snug">
                      {req.title}
                    </h3>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-300 font-semibold text-[11px]">
                        {req.category}
                      </span>
                      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 font-semibold text-[11px] max-w-full">
                        <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                        <span className="truncate">{req.location || 'Local Community'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Description */}
                  {req.description && (
                    <p className="text-xs text-gray-600 dark:text-gray-300 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-gray-100 dark:border-slate-800 leading-relaxed">
                      "{req.description}"
                    </p>
                  )}

                  {/* Offers Count */}
                  <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 pt-1">
                    <HandHeart className="w-4 h-4" />
                    <span>
                      {req.offersCount === 0
                        ? 'Be the first to offer this!'
                        : `${req.offersCount} neighbor${req.offersCount > 1 ? 's' : ''} offered to lend`}
                    </span>
                  </div>
                </div>

                {/* Actions */}
                <div className="pt-3 border-t border-gray-100 dark:border-slate-800 space-y-2">
                  {!isAuthor ? (
                    isOpen ? (
                      <div className="space-y-2">
                        {/* Check if current user already offered to lend */}
                        {(() => {
                          const myOffer = req.myOffer || req.offers?.find((o) => user && o.lenderId === user.id);
                          if (myOffer?.status === 'DECLINED') {
                            return (
                              <div className="w-full py-2.5 px-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 rounded-xl text-xs font-semibold flex items-center justify-center gap-2">
                                <Lock className="w-3.5 h-3.5 shrink-0" />
                                <span>Offer declined by requester</span>
                              </div>
                            );
                          }

                          if (myOffer) {
                            return (
                              <div className="space-y-2">
                                {myOffer.linkedItemTitle && (
                                  <div className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                                    <PackageCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                    <span className="truncate">Linked: {myOffer.linkedItemTitle}</span>
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setActiveChat({
                                      offer: myOffer,
                                      wishlistTitle: req.title,
                                      wishlistCategory: req.category,
                                      wishlistLocation: req.location,
                                      otherPartyName: req.userName,
                                      otherPartyAvatarUrl: req.userAvatarUrl,
                                      isAuthor: false,
                                    })
                                  }
                                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-sm hover:shadow flex items-center justify-center gap-2"
                                >
                                  <MessageSquare className="w-4 h-4 shrink-0" />
                                  <span>{myOffer.linkedItemId ? 'Open Private Chat' : 'Chat & Link Item'}</span>
                                </button>
                              </div>
                            );
                          }

                          if (offeringId === req.id) {
                            const matchingCategoryItems = availableMyItems.filter(
                              (item) => item.category?.trim().toLowerCase() === req.category?.trim().toLowerCase()
                            );
                            const addItemUrl = `/add-item?fromWishlistId=${req.id}&title=${encodeURIComponent(req.title)}&category=${encodeURIComponent(req.category)}&offerMessage=${encodeURIComponent(offerMessage)}`;

                            return (
                              <div className="space-y-2.5 p-3.5 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-emerald-200/60 dark:border-emerald-800/60">
                                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                  <span>Verified Listing Required</span>
                                </div>

                                {matchingCategoryItems.length > 0 ? (
                                  <>
                                    <div className="space-y-1">
                                      <label className="block text-[11px] font-semibold text-gray-600 dark:text-gray-300">
                                        Select your {req.category} listing *
                                      </label>
                                      <select
                                        value={selectedLinkItemId}
                                        onChange={(e) => setSelectedLinkItemId(e.target.value)}
                                        className="w-full text-xs px-2.5 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-800 dark:text-white outline-none focus:ring-1 focus:ring-emerald-500"
                                      >
                                        <option value="">-- Select {req.category} item * --</option>
                                        {matchingCategoryItems.map((item) => (
                                          <option key={item.id} value={item.id}>
                                            {item.title} (&#8377;{item.dailyRate ?? 0}/day)
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    <textarea
                                      rows={2}
                                      value={offerMessage}
                                      onChange={(e) => setOfferMessage(e.target.value)}
                                      placeholder={`Optional note for ${req.userName}...`}
                                      className="w-full text-xs p-2.5 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-800 dark:text-white outline-none resize-none focus:ring-1 focus:ring-emerald-500"
                                    />

                                    <Link
                                      to={addItemUrl}
                                      className="w-full py-2 px-3 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1.5"
                                    >
                                      <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                                      <span>Not listed yet? List Item &amp; Offer Safely</span>
                                    </Link>

                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => handleSendInAppOffer(req.id)}
                                        disabled={submittingOffer || !selectedLinkItemId}
                                        className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm"
                                      >
                                        <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                                        <span>{submittingOffer ? 'Sending...' : 'Send Verified Offer'}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOfferingId(null);
                                          setSelectedLinkItemId('');
                                        }}
                                        className="py-2 px-3 bg-gray-200 dark:bg-slate-700 hover:bg-gray-300 dark:hover:bg-slate-600 text-gray-700 dark:text-gray-300 rounded-lg text-xs font-semibold transition"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </>
                                ) : (
                                  <>
                                    <p className="text-[11px] text-gray-600 dark:text-gray-300 leading-relaxed">
                                      No available <strong>{req.category}</strong> listing found in your items. List your item with a real photo first so the requester can book safely.
                                    </p>

                                    <textarea
                                      rows={2}
                                      value={offerMessage}
                                      onChange={(e) => setOfferMessage(e.target.value)}
                                      placeholder={`Optional note for ${req.userName}...`}
                                      className="w-full text-xs p-2.5 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-gray-800 dark:text-white outline-none resize-none focus:ring-1 focus:ring-emerald-500"
                                    />

                                    <div className="flex items-center gap-2">
                                      <Link
                                        to={addItemUrl}
                                        className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm whitespace-nowrap"
                                      >
                                        <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                                        <span>List Item &amp; Offer Safely</span>
                                      </Link>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOfferingId(null);
                                          setSelectedLinkItemId('');
                                        }}
                                        className="py-2 px-3 bg-gray-200 dark:bg-slate-700 hover:bg-gray-300 dark:hover:bg-slate-600 text-gray-700 dark:text-gray-300 rounded-lg text-xs font-semibold transition"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </>
                                )}
                              </div>
                            );
                          }

                          return (
                            <button
                              type="button"
                              onClick={() => {
                                if (!isAuthenticated) {
                                  toast.error('Please login to offer an item to your neighbor');
                                  navigate('/login');
                                  return;
                                }
                                setSelectedLinkItemId('');
                                setOfferMessage('');
                                setOfferingId(req.id);
                              }}
                              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shadow-sm hover:shadow flex items-center justify-center gap-2"
                            >
                              <HandHeart className="w-4 h-4 text-emerald-100" />
                              <span>I Have This! Offer to Lend</span>
                            </button>
                          );
                        })()}
                      </div>
                    ) : (
                      <div className="text-center py-2 text-xs font-bold text-gray-400">
                        Request Fulfilled / Closed
                      </div>
                    )
                  ) : (
                    /* Author Controls & Offers View */
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        {isOpen ? (
                          (req.offers?.length || 0) > 0 || (req.offersCount || 0) > 0 ? (
                            <button
                              type="button"
                              onClick={() => handleStatusUpdate(req, 'FULFILLED')}
                              className="flex-1 py-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Mark as Fulfilled</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleStatusUpdate(req, 'CLOSED')}
                              className="flex-1 py-2 bg-slate-100 dark:bg-slate-800 text-gray-700 dark:text-gray-200 hover:bg-slate-200 dark:hover:bg-slate-700 border border-gray-200 dark:border-slate-700 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5"
                            >
                              <XCircle className="w-3.5 h-3.5 text-gray-500 dark:text-gray-400" />
                              <span>Close Request</span>
                            </button>
                          )
                        ) : req.status === 'FULFILLED' ? (
                          <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4" /> Fulfilled
                          </span>
                        ) : (
                          <span className="text-xs font-bold text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                            <XCircle className="w-4 h-4" /> Closed
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDelete(req)}
                          className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-xl transition"
                          title="Delete Request"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Author View of Neighbor Offers */}
                      {req.offers && req.offers.length > 0 && (
                        <div className="pt-2 border-t border-gray-100 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedOffersWishlistId((prev) => (prev === req.id ? null : req.id))
                            }
                            className="w-full py-1.5 px-3 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 rounded-xl text-xs font-bold transition flex items-center justify-between"
                          >
                            <span className="flex items-center gap-1.5">
                              <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                              <span>View Neighbor Offers ({req.offers.length})</span>
                            </span>
                            {expandedOffersWishlistId === req.id ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>

                          {expandedOffersWishlistId === req.id && (
                            <div className="mt-2 space-y-2.5">
                              {req.offers.map((offer) => (
                                <div
                                  key={offer.id}
                                  className="p-3 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-gray-200 dark:border-slate-700 space-y-2.5 text-left"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <div className="flex flex-wrap items-center gap-1.5 font-bold text-gray-800 dark:text-gray-200 min-w-0">
                                      <UserAvatar
                                        src={offer.lenderAvatarUrl}
                                        name={offer.lenderName}
                                        sizeClass="w-6 h-6"
                                        textClass="text-[10px]"
                                        fallbackLetter="N"
                                      />
                                      <span className="truncate">{offer.lenderName || 'Neighbor'}</span>
                                      {offer.lenderTrust && <TrustBadge trust={offer.lenderTrust} />}
                                    </div>
                                    <span className="text-[10px] text-gray-400 shrink-0">
                                      {offer.createdAt
                                        ? formatDateDMY(offer.createdAt)
                                        : 'Recently'}
                                    </span>
                                  </div>

                                  {offer.message && (
                                    <p className="text-xs text-gray-600 dark:text-gray-300 italic bg-white dark:bg-slate-900 p-2 rounded-lg border border-gray-100 dark:border-slate-800">
                                      "{offer.message}"
                                    </p>
                                  )}

                                  {offer.linkedItemId ? (
                                    <div className="p-2 rounded-lg bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-2.5">
                                      <img
                                        src={resolveItemImageUrl(offer.linkedItemImageUrl, offer.linkedItemCategory)}
                                        onError={handleImageError}
                                        alt={offer.linkedItemTitle || 'Linked item'}
                                        className="w-10 h-10 rounded-lg object-cover shrink-0 border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900"
                                      />
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wide">
                                          <PackageCheck className="w-3 h-3 shrink-0" />
                                          <span>Verified Listing</span>
                                        </div>
                                        <p className="text-xs font-bold text-gray-900 dark:text-white truncate">
                                          {offer.linkedItemTitle}
                                        </p>
                                        <p className="text-[10px] text-gray-500 dark:text-gray-400 truncate">
                                          &#8377;{offer.linkedItemDailyRate ?? 0}/day &bull; &#8377;{offer.linkedItemDeposit ?? 0} deposit
                                        </p>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/50 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                      <span>No CircleLend item linked yet &bull; verify in chat</span>
                                    </div>
                                  )}

                                  <div className="space-y-2 pt-0.5">
                                    {offer.linkedItemId && (
                                      <Link
                                        to={`/items/${offer.linkedItemId}`}
                                        className="w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-xs whitespace-nowrap"
                                      >
                                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                        <span>Book Safely with PIN &amp; Deposit</span>
                                      </Link>
                                    )}
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setActiveChat({
                                            offer,
                                            wishlistTitle: req.title,
                                            wishlistCategory: req.category,
                                            wishlistLocation: req.location,
                                            otherPartyName: offer.lenderName,
                                            otherPartyAvatarUrl: offer.lenderAvatarUrl,
                                            isAuthor: true,
                                          })
                                        }
                                        className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 whitespace-nowrap ${
                                          offer.linkedItemId
                                            ? 'bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-gray-800 dark:text-gray-100'
                                            : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                                        }`}
                                      >
                                        <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                                        <span>Private Chat</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeclineOffer(offer)}
                                        disabled={decliningOfferId === offer.id}
                                        className="py-1.5 px-3 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1 disabled:opacity-50 whitespace-nowrap shrink-0"
                                        title="Decline Offer"
                                      >
                                        <XCircle className="w-3.5 h-3.5 shrink-0" />
                                        <span>{decliningOfferId === offer.id ? '...' : 'Decline'}</span>
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Wishlist Modal */}
      <CreateWishlistModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSuccess={fetchWishlists}
      />

      {/* Private & Secure In-App Wishlist Conversation Modal */}
      <WishlistChatModal
        isOpen={Boolean(activeChat)}
        onClose={() => {
          setActiveChat(null);
          if (searchParams.get('chatOfferId')) {
            const nextParams = new URLSearchParams(searchParams);
            nextParams.delete('chatOfferId');
            setSearchParams(nextParams);
          }
        }}
        offer={activeChat?.offer}
        wishlistTitle={activeChat?.wishlistTitle}
        wishlistCategory={activeChat?.wishlistCategory}
        wishlistLocation={activeChat?.wishlistLocation}
        otherPartyName={activeChat?.otherPartyName}
        otherPartyAvatarUrl={activeChat?.otherPartyAvatarUrl}
        isAuthor={Boolean(activeChat?.isAuthor)}
        myItems={visibleMyItems}
        onOfferUpdated={(updatedOffer) => {
          setActiveChat((prev) => (prev ? { ...prev, offer: updatedOffer } : null));
          fetchWishlists();
        }}
      />

      {/* Branded Share-It Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(confirmDialog)}
        onClose={() => !confirmLoading && setConfirmDialog(null)}
        onConfirm={handleConfirmAction}
        title={confirmDialog?.title}
        description={confirmDialog?.description}
        confirmText={confirmDialog?.confirmText}
        variant={confirmDialog?.variant}
        icon={confirmDialog?.icon}
        loading={confirmLoading}
      />
    </div>
  );
};

export default CommunityWishlist;
