import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { resolveItemImageUrl, handleImageError } from '../utils/imageUtils';
import {
  Send,
  X,
  MessageSquare,
  ShieldCheck,
  Check,
  AlertCircle,
  PackageCheck,
  ExternalLink,
  Lock,
  PlusCircle,
} from 'lucide-react';
import { useScrollLock } from '../hooks/useScrollLock';
import { ChatMessageBubble, ChatMessageActionMenu, ChatNoticePill } from './ChatMessageBubble';
import { copyTextSafely } from '../utils/clipboardUtils';

const WishlistChatModal = ({
  isOpen,
  onClose,
  offer,
  wishlistTitle,
  wishlistCategory,
  wishlistLocation,
  otherPartyName,
  isAuthor = false,
  myItems = [],
  onOfferUpdated,
}) => {
  useScrollLock(Boolean(isOpen && offer));
  const { user } = useAuth();
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [linkingItem, setLinkingItem] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState('');
  const [chatError, setChatError] = useState('');
  const [inChatNotice, setInChatNotice] = useState('');
  const [menuState, setMenuState] = useState(null);
  const [editingMsg, setEditingMsg] = useState(null);
  const [deletingMsg, setDeletingMsg] = useState(false);

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const sendingRef = useRef(false);
  const prevCountRef = useRef(0);
  const noticeTimerRef = useRef(null);

  const offerId = offer?.id;

  const showNotice = (text) => {
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
    }
    setInChatNotice(text);
    noticeTimerRef.current = setTimeout(() => {
      setInChatNotice('');
      noticeTimerRef.current = null;
    }, 2200);
  };

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) {
        clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen || !offerId) return undefined;
    let active = true;
    prevCountRef.current = 0;

    const loadMessages = async () => {
      try {
        const response = await api.get(`/wishlists/offers/${offerId}/messages`);
        if (active) {
          setMessages(response.data || []);
        }
      } catch (err) {
        if (active) {
          console.error('Failed to load wishlist chat messages', err);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadMessages();
    const interval = setInterval(loadMessages, 3000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [isOpen, offerId]);

  useEffect(() => {
    if (messages.length > prevCountRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
    prevCountRef.current = messages.length;
  }, [messages.length]);

  const handleCloseModal = () => {
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setInChatNotice('');
    setMenuState(null);
    setEditingMsg(null);
    setSelectedItemId('');
    setChatError('');
    setNewMessage('');
    onClose();
  };

  const isDeclined = offer?.status === 'DECLINED';
  const isHelper = Boolean(offer && user?.id && offer.lenderId === user.id);
  const hasLinkedItem = Boolean(offer?.linkedItemId);
  const availableItems = (myItems || []).filter(
    (item) =>
      item.status === 'AVAILABLE' &&
      (!wishlistCategory ||
        item.category?.trim().toLowerCase() === wishlistCategory.trim().toLowerCase())
  );

  const handleLinkExistingItem = async (itemIdValue) => {
    if (!itemIdValue || !offer?.id || linkingItem) return;
    setLinkingItem(true);
    setChatError('');
    try {
      const res = await api.patch(`/wishlists/offers/${offer.id}/link-item`, {
        itemId: Number(itemIdValue),
      });
      setSelectedItemId('');
      showNotice('Real Share-It item linked!');
      if (onOfferUpdated && res.data) {
        onOfferUpdated(res.data);
      }
    } catch (err) {
      setChatError(err.response?.data?.message || 'Failed to link item.');
    } finally {
      setLinkingItem(false);
    }
  };

  const handleCopyMessage = async (msg) => {
    setMenuState(null);
    const copied = await copyTextSafely(msg?.content || '');
    if (copied) {
      showNotice('Copied to clipboard');
    } else {
      setChatError('Unable to copy message on this browser.');
    }
  };

  const handleStartEdit = (msg) => {
    setMenuState(null);
    setChatError('');
    setEditingMsg(msg);
    setNewMessage(msg.content || '');
    inputRef.current?.focus();
    setTimeout(() => inputRef.current?.focus(), 40);
  };

  const handleCancelEdit = () => {
    setEditingMsg(null);
    setNewMessage('');
    setChatError('');
  };

  const handleDeleteMessage = async (msg, scope = 'EVERYONE') => {
    if (deletingMsg) return;
    setDeletingMsg(true);
    setChatError('');
    try {
      const response = await api.delete(`/wishlists/offers/messages/${msg.id}`, {
        params: { scope },
      });
      if (scope === 'EVERYONE') {
        const tombstone = response.data || {
          ...msg,
          deletedForEveryone: true,
          content: '',
          edited: false,
          editedAt: null,
        };
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? tombstone : m)));
        showNotice('Deleted for everyone');
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== msg.id));
        showNotice('Deleted for you');
      }
      if (editingMsg?.id === msg.id) {
        setEditingMsg(null);
        setNewMessage('');
      }
      setMenuState(null);
    } catch (err) {
      const msgText = err.response?.data?.message || 'Failed to delete message';
      setChatError(msgText);
      setMenuState(null);
    } finally {
      setDeletingMsg(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const text = newMessage.trim();
    if (!text || sendingRef.current || isDeclined) return;

    sendingRef.current = true;
    setSending(true);
    setChatError('');
    try {
      if (editingMsg) {
        if (text === (editingMsg.content || '').trim()) {
          handleCancelEdit();
          return;
        }
        const response = await api.put(`/wishlists/offers/messages/${editingMsg.id}`, {
          content: text,
        });
        setMessages((prev) => prev.map((m) => (m.id === editingMsg.id ? response.data : m)));
        setEditingMsg(null);
        setNewMessage('');
        showNotice('Message updated');
      } else {
        const response = await api.post(`/wishlists/offers/${offerId}/messages`, {
          content: text,
        });
        setMessages((prev) => [...prev, response.data]);
        setNewMessage('');
      }
    } catch (err) {
      const msgText =
        err.response?.data?.message ||
        (editingMsg ? 'Failed to update message' : 'Failed to send message');
      setChatError(msgText);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    } else if (e.key === 'Escape' && editingMsg) {
      e.preventDefault();
      handleCancelEdit();
    }
  };

  if (!isOpen || !offer) return null;

  const displayName = otherPartyName || offer.lenderName || 'Neighbor';

  return (
    <>
      <div
        className="fixed inset-0 !mt-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4 overscroll-contain animate-fade-in"
        onClick={(e) => {
          if (e.target === e.currentTarget && !menuState) {
            handleCloseModal();
          }
        }}
      >
        <div
          className="bg-white dark:bg-slate-900 rounded-3xl w-full max-w-lg shadow-2xl flex flex-col h-[560px] max-h-[92vh] overflow-hidden border border-gray-100 dark:border-slate-800"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Chat Header */}
          <div className="p-4 bg-emerald-600 text-white flex items-center justify-between shadow-sm shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center flex-shrink-0 font-bold text-sm">
                {displayName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-sm sm:text-base leading-tight truncate">
                  Chat with {displayName}
                </h3>
                <p className="text-[11px] text-emerald-100 font-medium truncate">
                  Item: {wishlistTitle || 'Wishlist Request'}{' '}
                  {wishlistLocation ? `• ${wishlistLocation}` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCloseModal}
              className="p-1.5 rounded-xl hover:bg-white/20 text-white transition flex-shrink-0"
              title="Close Chat"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Security & Privacy Banner */}
          <div className="px-4 py-2 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-100 dark:border-emerald-900/40 flex items-center justify-between gap-2 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <span className="truncate">Private In-App Conversation • Numbers hidden</span>
            </div>
            <span className="text-[10px] font-normal opacity-80 shrink-0 hidden sm:inline">
              Right-click msg (15m edit)
            </span>
            <span className="text-[10px] font-normal opacity-80 shrink-0 sm:hidden">
              Hold msg
            </span>
          </div>

          {/* Offer Verification / Linked Item Banner */}
          {isDeclined ? (
            <div className="px-4 py-2.5 bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-900/50 flex items-center gap-2 text-[11px] font-semibold text-rose-800 dark:text-rose-300 shrink-0">
              <Lock className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>This offer was declined. Messaging is closed for safety.</span>
            </div>
          ) : hasLinkedItem ? (
            <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-b border-gray-200 dark:border-slate-800 flex items-center justify-between gap-2.5 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={resolveItemImageUrl(offer.linkedItemImageUrl, offer.linkedItemCategory)}
                  onError={handleImageError}
                  alt={offer.linkedItemTitle || 'Linked listing'}
                  className="w-10 h-10 rounded-xl object-cover shrink-0 border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wide">
                    <PackageCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Verified Share-It Listing</span>
                  </div>
                  <p className="text-xs font-bold text-gray-900 dark:text-white truncate">
                    {offer.linkedItemTitle}
                  </p>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                    &#8377;{offer.linkedItemDailyRate ?? 0}/day &bull; &#8377;{offer.linkedItemDeposit ?? 0} deposit
                  </p>
                </div>
              </div>
              <Link
                to={`/items/${offer.linkedItemId}`}
                onClick={handleCloseModal}
                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[11px] font-bold transition shadow-xs flex items-center gap-1.5 shrink-0 whitespace-nowrap"
              >
                <span>{isAuthor ? 'Book Safely' : 'View Listing'}</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
          ) : isHelper ? (
            <div className="px-3.5 py-2.5 bg-amber-50/90 dark:bg-amber-950/30 border-b border-amber-200/80 dark:border-amber-900/50 space-y-2 shrink-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-900 dark:text-amber-300">
                <PackageCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>Link your real item so the requester can book safely with PIN &amp; deposit:</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {availableItems.length > 0 && (
                  <select
                    value={selectedItemId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedItemId(val);
                      if (val) handleLinkExistingItem(val);
                    }}
                    disabled={linkingItem}
                    className="flex-1 min-w-[150px] px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-xs font-medium text-gray-800 dark:text-gray-100 outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">
                      {linkingItem ? 'Linking item...' : 'Select your listed item...'}
                    </option>
                    {availableItems.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title} (&#8377;{item.dailyRate ?? 0}/day)
                      </option>
                    ))}
                  </select>
                )}
                <Link
                  to={`/add-item?fromWishlistOfferId=${offer.id}&title=${encodeURIComponent(wishlistTitle || '')}&category=${encodeURIComponent(wishlistCategory || '')}`}
                  onClick={handleCloseModal}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold transition flex items-center gap-1 shrink-0 whitespace-nowrap"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>List &amp; Link Item</span>
                </Link>
              </div>
            </div>
          ) : isAuthor ? (
            <div className="px-4 py-2 bg-amber-50/90 dark:bg-amber-950/30 border-b border-amber-200/70 dark:border-amber-900/50 flex items-center gap-2 text-[11px] text-amber-900 dark:text-amber-300 shrink-0">
              <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                No Share-It listing linked yet. Ask {displayName} to link their item before sharing pickup details or deposit.
              </span>
            </div>
          ) : null}

          {/* Messages Body + Floating Notice Pill */}
          <div className="relative flex-1 min-h-0 flex flex-col">
            <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-slate-50 dark:bg-slate-950">
              {loading ? (
                <div className="text-center py-16 text-xs text-gray-400 dark:text-gray-500">
                  <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                  Loading conversation...
                </div>
              ) : messages.length === 0 ? (
                <div className="text-center py-16 text-gray-400 dark:text-gray-500 text-xs space-y-2">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-gray-100 dark:bg-slate-800 flex items-center justify-center text-gray-400">
                    <MessageSquare className="w-6 h-6" />
                  </div>
                  <p className="font-bold text-gray-700 dark:text-gray-300 text-sm">
                    Start your conversation!
                  </p>
                  <p className="max-w-xs mx-auto text-[11px]">
                    Coordinate pickup location, time, or ask questions safely without sharing your phone number.
                  </p>
                </div>
              ) : (
                messages.map((msg) => (
                  <ChatMessageBubble
                    key={msg.id}
                    msg={msg}
                    isMine={msg.senderId === user?.id}
                    otherName={displayName}
                    timestampRaw={msg.createdAt}
                    isEditing={editingMsg?.id === msg.id}
                    isMenuSelected={menuState?.msg?.id === msg.id}
                    onOpenMenu={setMenuState}
                  />
                ))
              )}
              <div ref={messagesEndRef} />
            </div>

            <ChatNoticePill text={inChatNotice} />
          </div>

          {/* Input Footer */}
          <div className="bg-white dark:bg-slate-900 border-t border-gray-100 dark:border-slate-800 shrink-0">
            {chatError && (
              <div className="mx-3 sm:mx-4 mt-2.5 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-[11px] text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="flex-1">{chatError}</span>
                <button
                  type="button"
                  onClick={() => setChatError('')}
                  className="text-rose-400 hover:text-rose-600 dark:hover:text-rose-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {editingMsg && (
              <div className="mx-3 sm:mx-4 mt-2.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
                <span className="truncate">
                  Editing: <strong className="font-semibold">"{editingMsg.content}"</strong>
                </span>
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 hover:underline font-semibold shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel
                </button>
              </div>
            )}

            {isDeclined ? (
              <div className="p-3.5 text-center text-xs font-semibold text-gray-500 dark:text-gray-400 flex items-center justify-center gap-2">
                <Lock className="w-4 h-4 text-rose-500" />
                <span>Messaging is locked because this offer was declined.</span>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="p-3 sm:p-4 flex items-center gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  value={newMessage}
                  onChange={(e) => {
                    setNewMessage(e.target.value);
                    if (chatError) setChatError('');
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder={editingMsg ? 'Edit your message...' : `Message ${displayName}...`}
                  className="flex-1 text-xs sm:text-sm px-4 py-2.5 rounded-2xl border border-gray-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500 transition"
                />
                <button
                  type="submit"
                  disabled={!newMessage.trim() || sending}
                  className="p-2.5 sm:px-4 sm:py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-2xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition shadow-sm"
                >
                  {editingMsg ? <Check className="w-4 h-4" /> : <Send className="w-4 h-4" />}
                  <span className="hidden sm:inline">
                    {sending ? (editingMsg ? 'Saving...' : 'Sending...') : editingMsg ? 'Save' : 'Send'}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      <ChatMessageActionMenu
        key={menuState?.msg?.id || 'closed'}
        menuState={menuState}
        onClose={() => setMenuState(null)}
        onCopy={handleCopyMessage}
        onStartEdit={handleStartEdit}
        onDelete={handleDeleteMessage}
        deleting={deletingMsg}
      />
    </>
  );
};

export default WishlistChatModal;
