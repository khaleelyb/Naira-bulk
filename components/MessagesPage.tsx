import React, { useMemo, useState } from 'react';
import { MessageThread, User, Product } from '../types';

interface MessagesPageProps {
  threads: MessageThread[];
  currentUser: User;
  users: User[];
  products?: Product[];
  unreadThreadIds?: Set<string>;
  onSelectThread: (threadId: string) => void;
  onBack?: () => void;
}

type TabKey = 'all' | 'unread' | 'unanswered' | 'spam';

const formatThreadDate = (timestamp: number): string => {
  const d = new Date(timestamp);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (d.toDateString() === yest.toDateString()) return 'Yesterday';
  if (d.getFullYear() === now.getFullYear()) {
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  }
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

export const MessagesPage: React.FC<MessagesPageProps> = ({
  threads, currentUser, users, products = [], unreadThreadIds = new Set(), onSelectThread, onBack,
}) => {
  const [tab, setTab] = useState<TabKey>('all');
  const [query, setQuery] = useState('');

  const myThreads = useMemo(() =>
    threads
      .filter(t => t.participants.includes(currentUser.id) && t.messages.length > 0)
      .sort((a, b) => b.lastMessageTimestamp - a.lastMessageTimestamp),
    [threads, currentUser.id]
  );

  const lastFromOther = (t: MessageThread) => {
    const last = t.messages[t.messages.length - 1];
    return !!last && last.senderId !== currentUser.id;
  };

  const counts = useMemo(() => ({
    all: myThreads.length,
    unread: myThreads.filter(t => unreadThreadIds.has(t.id)).length,
    unanswered: myThreads.filter(lastFromOther).length,
    spam: 0,
  }), [myThreads, unreadThreadIds]);

  const filtered = useMemo(() => {
    let list = myThreads;
    if (tab === 'unread') list = list.filter(t => unreadThreadIds.has(t.id));
    else if (tab === 'unanswered') list = list.filter(lastFromOther);
    else if (tab === 'spam') list = [];

    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(t => {
      const otherId = t.participants.find(p => p !== currentUser.id);
      const other = users.find(u => u.id === otherId);
      const last = t.messages[t.messages.length - 1];
      return (
        (other?.name ?? '').toLowerCase().includes(q) ||
        t.productTitle.toLowerCase().includes(q) ||
        (last?.text ?? '').toLowerCase().includes(q)
      );
    });
  }, [myThreads, tab, query, unreadThreadIds, currentUser.id, users]);

  const TABS: { key: TabKey; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'unread', label: 'Unread' },
    { key: 'unanswered', label: 'Unanswered' },
    { key: 'spam', label: 'Spam' },
  ];

  return (
    <div className="min-h-screen bg-[#F4F2ED] dark:bg-gray-950 pb-4" style={{ fontFamily: "'Plus Jakarta Sans', 'Segoe UI', sans-serif" }}>
      {/* ── Green header with search ── */}
      <div className="bg-[#4338CA] sticky top-0 md:top-12 z-30 sm:rounded-t-xl">
        <div className="max-w-2xl mx-auto flex items-center gap-1.5 h-14 px-2">
          {onBack && (
            <button
              onClick={onBack}
              aria-label="Back"
              className="w-9 h-9 flex items-center justify-center rounded-full text-white hover:bg-white/10 transition-colors flex-shrink-0"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={2.3} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
              </svg>
            </button>
          )}
          <div className="relative flex-1 min-w-0">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
            </svg>
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search in messages"
              aria-label="Search in messages"
              className="w-full h-9 bg-white rounded-full pl-9 pr-8 text-[13.5px] text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-300"
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2.2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" /></svg>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Tabs ── */}
      <div className="bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-800 sticky top-14 md:top-[104px] z-20">
        <div className="max-w-2xl mx-auto flex">
          {TABS.map(t => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`relative flex-1 py-2.5 text-[13px] transition-colors ${
                  active ? 'text-[#4338CA] font-bold' : 'text-gray-500 dark:text-gray-400 font-medium hover:text-gray-700'
                }`}
              >
                {t.label}
                {t.key !== 'spam' && counts[t.key] > 0 && (
                  <span className={`ml-1 text-[11px] font-semibold ${active ? 'text-[#4338CA]' : 'text-gray-400'}`}>
                    ({counts[t.key]})
                  </span>
                )}
                {active && <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-1/2 h-[2.5px] bg-[#4338CA] rounded-t" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Thread list ── */}
      <div className="max-w-2xl mx-auto">
        {filtered.length === 0 ? (
          <div className="px-4 pt-6">
            <div className="bg-white dark:bg-gray-900 rounded-xl text-center py-14 px-6 border border-gray-100 dark:border-gray-800">
              <div className="w-14 h-14 mx-auto rounded-full bg-[#EEF2FF] flex items-center justify-center mb-3">
                <svg className="w-7 h-7 text-[#4338CA]" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.76c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.076-4.076a1.526 1.526 0 0 1 1.037-.443 48.282 48.282 0 0 0 5.68-.494c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z" />
                </svg>
              </div>
              <h2 className="text-[16px] font-bold text-gray-800 dark:text-gray-100">
                {query
                  ? 'No matching conversations'
                  : tab === 'all'
                    ? 'No messages yet'
                    : tab === 'spam'
                      ? 'No spam messages'
                      : `No ${tab} messages`}
              </h2>
              <p className="text-[13px] text-gray-500 dark:text-gray-400 mt-1.5">
                {query
                  ? 'Try a different name, product or keyword.'
                  : tab === 'all'
                    ? 'When you message a seller, your conversation will appear here.'
                    : 'You are all caught up here.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-gray-900 sm:mt-3 sm:rounded-xl overflow-hidden border-b sm:border border-gray-100 dark:border-gray-800 divide-y divide-gray-100 dark:divide-gray-800">
            {filtered.map(thread => {
              const otherId = thread.participants.find(p => p !== currentUser.id);
              const other = users.find(u => u.id === otherId);
              const last = thread.messages[thread.messages.length - 1];
              if (!other || !last) return null;

              const product = products.find(p => p.id === thread.productId);
              const thumb = product?.images?.[0] || '';
              const unread = unreadThreadIds.has(thread.id);

              return (
                <button
                  key={thread.id}
                  onClick={() => onSelectThread(thread.id)}
                  className="w-full flex items-center gap-3 px-3.5 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-800/60 active:bg-gray-100 dark:active:bg-gray-800 transition-colors"
                >
                  {/* Product thumbnail with seller avatar overlaid */}
                  <div className="relative w-[58px] h-[58px] flex-shrink-0">
                    <div className="w-full h-full rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
                      {thumb
                        ? <img src={thumb} alt="" className="w-full h-full object-cover" loading="lazy" />
                        : <svg className="w-6 h-6 text-gray-300 dark:text-gray-600" fill="none" viewBox="0 0 24 24" strokeWidth={1.4} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H3.75A1.5 1.5 0 0 0 2.25 6v12a1.5 1.5 0 0 0 1.5 1.5Z" /></svg>}
                    </div>
                    <img
                      src={other.profilePicture}
                      alt={other.name}
                      className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full object-cover ring-2 ring-white dark:ring-gray-900 bg-white"
                    />
                  </div>

                  {/* Text */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-[12.5px] text-gray-500 dark:text-gray-400 truncate">{other.name}</p>
                      <span className="text-[11px] text-gray-400 flex-shrink-0">{formatThreadDate(last.timestamp)}</span>
                    </div>
                    <p className={`text-[14px] truncate leading-snug ${unread ? 'font-bold text-gray-900 dark:text-white' : 'font-bold text-gray-800 dark:text-gray-100'}`}>
                      {thread.productTitle}
                    </p>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className={`text-[13px] truncate ${unread ? 'text-gray-800 dark:text-gray-200 font-medium' : 'text-gray-500 dark:text-gray-400'}`}>
                        {last.senderId === currentUser.id ? 'You: ' : ''}{last.text}
                      </p>
                      {unread && (
                        <span className="flex-shrink-0 min-w-[19px] h-[19px] px-1 rounded-full bg-[#4338CA] text-white text-[11px] font-bold flex items-center justify-center leading-none">
                          1
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
