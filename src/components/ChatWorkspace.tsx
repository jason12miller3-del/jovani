import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, CheckCheck, Lock, Plus, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, formatCurrency, formatTimestamp } from '../lib/api';
import type { Conversation, Message, Product, SellerSubmission, User } from '../types';

interface ChatWorkspaceProps {
  initialConversationId?: number | null;
}

export function ChatWorkspace({ initialConversationId = null }: ChatWorkspaceProps) {
  const { user, wsConnected, sendWsMessage, subscribeWs } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(initialConversationId);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'SELLER' | 'BUYER'>('ALL');
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [error, setError] = useState('');

  // New conversation modal/drawer state
  const [showNewModal, setShowNewModal] = useState(false);
  const [newSubject, setNewSubject] = useState('');
  const [newParticipantId, setNewParticipantId] = useState<string>('');
  const [newProductId, setNewProductId] = useState<string>('');
  const [newSubmissionId, setNewSubmissionId] = useState<string>('');
  const [directoryUsers, setDirectoryUsers] = useState<User[]>([]);
  const [productsList, setProductsList] = useState<Product[]>([]);
  const [submissionsList, setSubmissionsList] = useState<SellerSubmission[]>([]);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      const res = await apiRequest<{ conversations: Conversation[] }>(
        '/api/conversations'
      );
      setConversations(res.conversations);
      setSelectedId((prev) => {
        if (prev && res.conversations.some((c) => c.id === prev)) return prev;
        if (
          initialConversationId &&
          res.conversations.some((c) => c.id === initialConversationId)
        ) {
          return initialConversationId;
        }
        return res.conversations[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conversations');
    } finally {
      setLoadingConvs(false);
    }
  }, [initialConversationId]);

  const loadMessages = useCallback(
    async (convId: number) => {
      setLoadingMsgs(true);
      setError('');
      try {
        const res = await apiRequest<{ messages: Message[] }>(
          `/api/conversations/${convId}/messages`
        );
        setMessages(res.messages);
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, unread_count: 0 } : c))
        );
        sendWsMessage({ type: 'messages:read', conversationId: convId });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load messages');
      } finally {
        setLoadingMsgs(false);
      }
    },
    [sendWsMessage]
  );

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (initialConversationId) {
      setSelectedId(initialConversationId);
    }
  }, [initialConversationId]);

  useEffect(() => {
    if (selectedId) {
      void loadMessages(selectedId);
    } else {
      setMessages([]);
    }
  }, [selectedId, loadMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Real-time WebSocket updates
  useEffect(() => {
    return subscribeWs((evt) => {
      if (evt.type === 'message:new' && evt.message) {
        const incoming = evt.message as Message;
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === incoming.conversation_id);
          if (!exists) {
            void loadConversations();
            return prev;
          }
          return prev.map((c) => {
            if (c.id !== incoming.conversation_id) return c;
            const isActive = c.id === selectedId;
            const isMine = incoming.sender_id === user?.id;
            return {
              ...c,
              last_message: incoming.body,
              last_message_at: incoming.created_at,
              unread_count:
                isActive || isMine ? 0 : (Number(c.unread_count) || 0) + 1,
            };
          });
        });

        if (incoming.conversation_id === selectedId) {
          setMessages((prev) =>
            prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
          );
          if (incoming.sender_id !== user?.id) {
            sendWsMessage({ type: 'messages:read', conversationId: selectedId });
          }
        }
      } else if (evt.type === 'messages:read' && evt.conversationId === selectedId) {
        setMessages((prev) =>
          prev.map((m) =>
            m.sender_id === user?.id ? { ...m, is_read: 1 } : m
          )
        );
      } else if (evt.type === 'error' && evt.error) {
        setError(evt.error);
      }
    });
  }, [subscribeWs, selectedId, user?.id, loadConversations, sendWsMessage]);

  const openNewConversationModal = async () => {
    setShowNewModal(true);
    setError('');
    try {
      if (user?.role === 'ADMIN') {
        const [usersRes, prodsRes] = await Promise.all([
          apiRequest<{ users: User[] }>('/api/admin/users'),
          apiRequest<{ products: Product[] }>('/api/admin/products'),
        ]);
        setDirectoryUsers(usersRes.users);
        setProductsList(prodsRes.products);
      } else if (user?.role === 'SELLER') {
        const subsRes = await apiRequest<{ submissions: SellerSubmission[] }>(
          '/api/seller/submissions'
        );
        setSubmissionsList(subsRes.submissions);
      } else if (user?.role === 'BUYER') {
        const prodsRes = await apiRequest<{ products: Product[] }>(
          '/api/marketplace/products'
        );
        setProductsList(prodsRes.products);
      }
    } catch {
      // ignore optional dropdown errors
    }
  };

  const handleCreateConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const payload: Record<string, unknown> = {
        subject: newSubject.trim() || undefined,
        productId: newProductId ? Number(newProductId) : null,
        submissionId: newSubmissionId ? Number(newSubmissionId) : null,
      };
      if (user?.role === 'ADMIN') {
        if (!newParticipantId) {
          setError('Please select a Seller or Buyer to message.');
          return;
        }
        payload.participantId = Number(newParticipantId);
      }

      const res = await apiRequest<{ conversation: Conversation }>(
        '/api/conversations',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      setShowNewModal(false);
      setNewSubject('');
      setNewParticipantId('');
      setNewProductId('');
      setNewSubmissionId('');
      await loadConversations();
      setSelectedId(res.conversation.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start conversation');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !draft.trim()) return;
    const text = draft.trim();
    setDraft('');
    setError('');

    const activeConv = conversations.find((c) => c.id === selectedId);
    const sentViaWs = wsConnected
      ? sendWsMessage({
          type: 'message:send',
          conversationId: selectedId,
          body: text,
          productId: activeConv?.product_id ?? null,
          submissionId:
            user?.role !== 'BUYER' ? activeConv?.submission_id ?? null : null,
        })
      : false;

    if (!sentViaWs) {
      try {
        const res = await apiRequest<{ message: Message }>(
          `/api/conversations/${selectedId}/messages`,
          {
            method: 'POST',
            body: JSON.stringify({
              body: text,
              productId: activeConv?.product_id ?? null,
              submissionId:
                user?.role !== 'BUYER' ? activeConv?.submission_id ?? null : null,
            }),
          }
        );
        setMessages((prev) =>
          prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
        );
        void loadConversations();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to send message');
        setDraft(text);
      }
    }
  };

  const filteredConversations = conversations.filter((c) => {
    if (user?.role !== 'ADMIN' || roleFilter === 'ALL') return true;
    return c.participant_role === roleFilter;
  });

  const activeConversation = conversations.find((c) => c.id === selectedId) || null;

  return (
    <div className="bg-white border border-[#E6E2DA] rounded-xl overflow-hidden flex flex-col h-[680px]">
      <div className="px-5 py-3.5 border-b border-[#E6E2DA] flex flex-wrap items-center justify-between gap-4 bg-[#FAF9F7]">
        <div className="flex items-center gap-3">
          <Lock className="w-4 h-4 text-[#1B3B32]" />
          <div>
            <h2 className="text-base font-semibold text-[#17191C]">
              {user?.role === 'ADMIN'
                ? 'Brokerage Communications Desk'
                : 'Direct Channel with Principal Broker'}
            </h2>
            <p className="text-xs text-[#5D6168]">
              {user?.role === 'ADMIN'
                ? 'Separated Seller and Buyer threads · Direct buyer-seller messaging is blocked.'
                : 'Confidential broker-only channel · Buyers and sellers never communicate directly.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {user?.role === 'ADMIN' && (
            <div className="flex items-center gap-1 p-1 bg-[#EAE6DD] rounded-lg">
              {(['ALL', 'SELLER', 'BUYER'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setRoleFilter(tab)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    roleFilter === tab
                      ? 'bg-white text-[#17191C] shadow-sm'
                      : 'text-[#5D6168] hover:text-[#17191C]'
                  }`}
                >
                  {tab === 'ALL' ? 'All' : tab === 'SELLER' ? 'Sellers' : 'Buyers'}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => void openNewConversationModal()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {user?.role === 'ADMIN' ? 'New Thread' : 'Message Broker'}
          </button>
        </div>
      </div>

      {error && (
        <div className="px-5 py-2.5 bg-[#FEF2F2] border-b border-[#FECACA] text-xs text-[#991B1B]">
          {error}
        </div>
      )}

      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12">
        {/* Conversation List */}
        <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-[#E6E2DA] overflow-y-auto bg-[#FAF9F7]/50">
          {loadingConvs ? (
            <div className="p-6 text-xs text-[#5D6168]">Loading conversations...</div>
          ) : filteredConversations.length === 0 ? (
            <div className="p-6 text-center space-y-3">
              <p className="text-sm font-medium text-[#17191C]">No conversations yet</p>
              <p className="text-xs text-[#5D6168]">
                {user?.role === 'ADMIN'
                  ? 'Start a confidential thread with any registered Seller or Buyer.'
                  : 'Start a confidential inquiry with the Principal Broker.'}
              </p>
              <button
                type="button"
                onClick={() => void openNewConversationModal()}
                className="px-3.5 py-2 text-xs font-medium text-white bg-[#1B3B32] rounded-lg cursor-pointer"
              >
                Start Conversation
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E6E2DA]">
              {filteredConversations.map((conv) => {
                const isSelected = conv.id === selectedId;
                const displayName =
                  user?.role === 'ADMIN'
                    ? conv.participant_name
                    : conv.admin_name || 'Principal Broker';
                const unread = Number(conv.unread_count || 0);

                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => setSelectedId(conv.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                      isSelected ? 'bg-white' : 'hover:bg-white/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#17191C] truncate">
                        {displayName}
                      </span>
                      <span className="text-[11px] text-[#5D6168] tabular-nums shrink-0">
                        {formatTimestamp(conv.last_message_at || conv.updated_at)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <span className="text-xs text-[#5D6168] truncate">
                        {user?.role === 'ADMIN'
                          ? `${conv.participant_role === 'SELLER' ? 'Seller' : 'Buyer'} · ${conv.subject}`
                          : conv.subject}
                      </span>
                      {unread > 0 && (
                        <span className="text-[11px] font-semibold text-[#1B3B32] tabular-nums shrink-0">
                          {unread} new
                        </span>
                      )}
                    </div>
                    {conv.last_message && (
                      <p className="text-xs text-[#6E6A63] truncate mt-1.5">
                        {conv.last_message}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Message Thread */}
        <div className="md:col-span-8 flex flex-col min-h-0 bg-white">
          {activeConversation ? (
            <>
              <div className="px-5 py-3 border-b border-[#E6E2DA] flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#17191C] truncate">
                    {user?.role === 'ADMIN'
                      ? `${activeConversation.participant_name} (${activeConversation.participant_role})`
                      : `${activeConversation.admin_name || 'Principal Broker'} · Mercer & Vale`}
                  </div>
                  <div className="text-xs text-[#5D6168] truncate">
                    {activeConversation.subject}
                    {activeConversation.product_title
                      ? ` · Listing: ${activeConversation.product_title}`
                      : ''}
                    {user?.role !== 'BUYER' && activeConversation.submission_title
                      ? ` · Submission: ${activeConversation.submission_title}`
                      : ''}
                  </div>
                </div>
                <span className="text-[11px] text-[#5D6168] whitespace-nowrap shrink-0">
                  {wsConnected ? 'Live WebSocket' : 'Connecting...'}
                </span>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {loadingMsgs ? (
                  <div className="text-xs text-[#5D6168]">Loading message history...</div>
                ) : messages.length === 0 ? (
                  <div className="text-xs text-[#5D6168] py-8 text-center">
                    No messages yet. Write below to start this brokered thread.
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.sender_id === user?.id;
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          isMine ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-[11px] text-[#5D6168] mb-1">
                          <span className="font-medium text-[#17191C]">
                            {isMine ? 'You' : msg.sender_name}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {msg.sender_role === 'ADMIN'
                              ? 'Broker'
                              : msg.sender_role === 'SELLER'
                                ? 'Seller'
                                : 'Buyer'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatTimestamp(msg.created_at)}
                          </span>
                        </div>
                        <div
                          className={`max-w-[82%] rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                            isMine
                              ? 'bg-[#1B3B32] text-white'
                              : 'bg-[#F3F1ED] text-[#17191C] border border-[#E6E2DA]'
                          }`}
                        >
                          {msg.product_title && (
                            <div
                              className={`text-xs pb-2 mb-2 border-b ${
                                isMine
                                  ? 'border-white/20 text-white/90'
                                  : 'border-[#E6E2DA] text-[#5D6168]'
                              }`}
                            >
                              Referenced Listing: {msg.product_title}
                              {msg.product_price
                                ? ` · ${formatCurrency(msg.product_price)}`
                                : ''}
                            </div>
                          )}
                          <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                        </div>
                        {isMine && (
                          <div className="mt-1 flex items-center gap-1 text-[11px] text-[#5D6168]">
                            {msg.is_read ? (
                              <>
                                <CheckCheck className="w-3.5 h-3.5 text-[#1B3B32]" />
                                <span>Read</span>
                              </>
                            ) : (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>Sent</span>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              <form
                onSubmit={handleSend}
                className="p-4 border-t border-[#E6E2DA] bg-[#FAF9F7] flex items-center gap-3"
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={
                    user?.role === 'ADMIN'
                      ? `Reply to ${activeConversation.participant_name}...`
                      : 'Send a confidential message to the Principal Broker...'
                  }
                  className="flex-1 px-4 py-2.5 text-sm bg-white border border-[#E6E2DA] rounded-lg focus:outline-none focus:border-[#1B3B32]"
                />
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>Send</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-center">
              <div className="max-w-sm space-y-2">
                <p className="text-sm font-semibold text-[#17191C]">
                  Select a conversation
                </p>
                <p className="text-xs text-[#5D6168]">
                  Choose an existing thread from the left or start a new brokered conversation.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {showNewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-[#E6E2DA] rounded-xl shadow-xl p-6 space-y-4">
            <h3 className="font-editorial text-xl font-semibold text-[#17191C]">
              {user?.role === 'ADMIN'
                ? 'Start Brokered Thread'
                : 'Message Principal Broker'}
            </h3>

            <form onSubmit={handleCreateConversation} className="space-y-3.5">
              {user?.role === 'ADMIN' && (
                <div>
                  <label className="block text-xs font-medium text-[#17191C] mb-1">
                    Recipient (Seller or Buyer)
                  </label>
                  <select
                    required
                    value={newParticipantId}
                    onChange={(e) => setNewParticipantId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                  >
                    <option value="">Select user...</option>
                    {directoryUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.role}) — {u.email}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#17191C] mb-1">
                  Subject
                </label>
                <input
                  type="text"
                  required
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  placeholder="e.g. Valuation inquiry or purchase coordination"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                />
              </div>

              {user?.role !== 'SELLER' && productsList.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-[#17191C] mb-1">
                    Reference Listing (Optional)
                  </label>
                  <select
                    value={newProductId}
                    onChange={(e) => setNewProductId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                  >
                    <option value="">None</option>
                    {productsList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({formatCurrency(p.price)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {user?.role === 'SELLER' && submissionsList.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-[#17191C] mb-1">
                    Reference Submission (Optional)
                  </label>
                  <select
                    value={newSubmissionId}
                    onChange={(e) => setNewSubmissionId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E6E2DA] rounded-lg"
                  >
                    <option value="">None</option>
                    {submissionsList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.product_name} ({s.status})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 text-xs font-medium text-[#5D6168] hover:text-[#17191C] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] rounded-lg cursor-pointer"
                >
                  Open Conversation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
