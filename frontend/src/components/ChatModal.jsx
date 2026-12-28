import React, { useState, useEffect, useRef } from 'react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Send, X, MessageSquare, Check, AlertCircle, ShieldAlert } from 'lucide-react';
import { useScrollLock } from '../hooks/useScrollLock';
import { ChatMessageBubble, ChatMessageActionMenu, ChatNoticePill } from './ChatMessageBubble';
import { copyTextSafely } from '../utils/clipboardUtils';
import UserAvatar from './UserAvatar';

const ChatModal = ({ isOpen, onClose, request }) => {
  useScrollLock(Boolean(isOpen && request));
  const { user } = useAuth();
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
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

  const requestId = request?.id;
  const isReadOnly =
    request?.status === 'RETURNED' ||
    request?.status === 'REJECTED' ||
    request?.status === 'CANCELLED' ||
    Boolean(request?.returnedAt);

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
    if (!isOpen || !requestId) return undefined;
    let active = true;
    prevCountRef.current = 0;

    const loadMessages = async () => {
      try {
        const response = await api.get(`/messages/request/${requestId}`);
        if (active) {
          setMessages(response.data || []);
        }
      } catch (err) {
        if (active) {
          console.error('Failed to load chat messages', err);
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
  }, [isOpen, requestId]);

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
    setChatError('');
    setNewMessage('');
    onClose();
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
      const response = await api.delete(`/messages/${msg.id}`, { params: { scope } });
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
    const trimmed = newMessage.trim();
    if (!trimmed || sendingRef.current || isReadOnly) return;

    sendingRef.current = true;
    setSending(true);
    setChatError('');

    try {
      if (editingMsg) {
        if (trimmed === (editingMsg.content || '').trim()) {
          handleCancelEdit();
          return;
        }
        const response = await api.put(`/messages/${editingMsg.id}`, { content: trimmed });
        setMessages((prev) => prev.map((m) => (m.id === editingMsg.id ? response.data : m)));
        setEditingMsg(null);
        setNewMessage('');
        showNotice('Message updated');
      } else {
        const response = await api.post(`/messages/request/${request.id}`, {
          content: trimmed,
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

  if (!isOpen || !request) return null;

  const isLender = user?.id === request.ownerId;
  const otherPartyName = isLender ? request.borrowerName : request.ownerName;
  const otherPartyAvatarUrl = isLender ? request.borrowerAvatarUrl : request.ownerAvatarUrl;

  return (
    <>
      <div
        className="fixed inset-0 !mt-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overscroll-contain"
        onClick={(e) => {
          if (e.target === e.currentTarget && !menuState) {
            handleCloseModal();
          }
        }}
      >
        <div
          className="bg-white dark:bg-slate-900 rounded-3xl w-full max-w-lg shadow-2xl flex flex-col h-[550px] max-h-[90vh] overflow-hidden border border-gray-100 dark:border-slate-800"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Chat Header */}
          <div className="p-4 bg-emerald-600 text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <UserAvatar
                src={otherPartyAvatarUrl}
                name={otherPartyName}
                sizeClass="w-10 h-10"
                roundedClass="rounded-xl"
                fallbackBgClass="bg-white/20"
                className="border border-white/25"
              />
              <div className="min-w-0">
                <h3 className="font-bold text-sm leading-tight truncate">Chat with {otherPartyName}</h3>
                <p className="text-[11px] text-emerald-100 font-medium truncate">Item: {request.itemTitle}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCloseModal}
              className="p-1.5 rounded-full hover:bg-white/20 text-white transition shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Message Bubble List + Floating Notice Pill */}
          <div className="relative flex-1 min-h-0 flex flex-col">
            <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-slate-50 dark:bg-slate-950">
              {!loading && messages.length > 0 && !isReadOnly && (
                <div className="text-center text-[10px] text-gray-400 dark:text-slate-500 pb-1 flex items-center justify-center gap-1.5">
                  <ShieldAlert className="w-3 h-3 text-emerald-500/80 shrink-0" />
                  <span className="hidden sm:inline">
                    Right-click or hover ⋯ on messages • Edit/unsend within 15m
                  </span>
                  <span className="sm:hidden">Long-press a message to copy, edit or delete</span>
                </div>
              )}

              {loading ? (
                <div className="text-center py-12 text-xs text-gray-400 dark:text-gray-500">
                  Loading conversation...
                </div>
              ) : messages.length === 0 ? (
                <div className="text-center py-16 text-gray-400 dark:text-gray-500 text-xs space-y-1">
                  <MessageSquare className="w-8 h-8 mx-auto text-gray-300 dark:text-gray-600" />
                  <p className="font-semibold text-gray-600 dark:text-gray-300">No messages yet</p>
                  <p>Say hello to coordinate pickup spot, timing, or ask questions!</p>
                </div>
              ) : (
                messages.map((msg) => (
                  <ChatMessageBubble
                    key={msg.id}
                    msg={msg}
                    isMine={msg.senderId === user?.id}
                    readOnly={isReadOnly}
                    otherName={otherPartyName}
                    timestampRaw={msg.sentAt}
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

          {/* Message Input Box (Active bookings only; read-only for completed/closed bookings) */}
          {isReadOnly ? (
            <div className="p-3 bg-gray-50 dark:bg-slate-900 border-t border-gray-200 dark:border-slate-800 text-center text-xs text-gray-500 dark:text-gray-400 font-medium">
              Booking completed — chat is read-only.
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border-t border-gray-200 dark:border-slate-800 shrink-0">
              {chatError && (
                <div className="mx-3 mt-2.5 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-[11px] text-rose-700 dark:text-rose-300 flex items-center gap-2">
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
                <div className="mx-3 mt-2.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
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

              <form onSubmit={handleSubmit} className="p-3 flex gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  value={newMessage}
                  onChange={(e) => {
                    setNewMessage(e.target.value);
                    if (chatError) setChatError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && editingMsg) {
                      e.preventDefault();
                      handleCancelEdit();
                    }
                  }}
                  placeholder={editingMsg ? 'Edit your message...' : `Message ${otherPartyName}...`}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 text-xs focus:ring-2 focus:ring-emerald-500 outline-none"
                />
                <button
                  type="submit"
                  disabled={sending || !newMessage.trim()}
                  className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition disabled:opacity-50"
                >
                  {editingMsg ? <Check className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                  <span>{sending ? (editingMsg ? 'Saving...' : 'Sending...') : editingMsg ? 'Save' : 'Send'}</span>
                </button>
              </form>
            </div>
          )}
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

export default ChatModal;
