import React from 'react';
import { Page } from '../types';

interface BottomNavProps {
  onPostAdClick: () => void;
  activePage: Page;
  setActivePage: (page: Page) => void;
  unreadCount?: number;
}

const iconClass = (active: boolean) =>
  `w-[22px] h-[22px] ${active ? 'text-[#4338CA]' : 'text-slate-500 dark:text-gray-400'}`;

export const BottomNav: React.FC<BottomNavProps> = ({
  onPostAdClick, activePage, setActivePage, unreadCount = 0,
}) => {
  const item = (page: Page, label: string, icon: React.ReactNode) => {
    const active = activePage === page;
    return (
      <button
        onClick={() => setActivePage(page)}
        className="relative flex flex-col items-center justify-center gap-0.5 w-full h-full pt-1.5"
      >
        <span className="relative flex items-center justify-center">
          {icon}
          {page === 'messages' && unreadCount > 0 && (
            <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center leading-none">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </span>
        <span className={`text-[11px] leading-none ${active ? 'font-bold text-[#4338CA]' : 'font-medium text-slate-500 dark:text-gray-400'}`}>
          {label}
        </span>
      </button>
    );
  };

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur dark:bg-gray-950/95 border-t border-black/5 dark:border-gray-800">
      <div className="flex h-[58px] items-stretch">
        <div className="w-1/5">
          {item('home', 'Home',
            <svg className={iconClass(activePage === 'home')} viewBox="0 0 24 24" fill={activePage === 'home' ? 'currentColor' : 'none'} strokeWidth={1.8} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="m2.25 12 8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h7.5" />
            </svg>
          )}
        </div>
        <div className="w-1/5">
          {item('saved', 'Saved',
            <svg className={iconClass(activePage === 'saved')} viewBox="0 0 24 24" fill={activePage === 'saved' ? 'currentColor' : 'none'} strokeWidth={1.8} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0Z" />
            </svg>
          )}
        </div>
        <div className="w-1/5 flex items-center justify-center">
          <button onClick={onPostAdClick} className="flex flex-col items-center justify-center gap-1 w-full h-full" aria-label="List an item">
            <span className="w-10 h-8 rounded-xl bg-[#F59E0B] text-[#0F172A] flex items-center justify-center shadow-sm shadow-amber-200 dark:shadow-none">
              <svg className="w-[19px] h-[19px]" fill="none" viewBox="0 0 24 24" strokeWidth={2.4} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
              </svg>
            </span>
            <span className="text-[11px] leading-none font-bold text-[#0F172A] dark:text-[#FBBF24]">Sell</span>
          </button>
        </div>
        <div className="w-1/5">
          {item('messages', 'Chats',
            <svg className={iconClass(activePage === 'messages')} viewBox="0 0 24 24" fill={activePage === 'messages' ? 'currentColor' : 'none'} strokeWidth={1.8} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.76c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.076-4.076a1.526 1.526 0 0 1 1.037-.443 48.282 48.282 0 0 0 5.68-.494c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z" />
            </svg>
          )}
        </div>
        <div className="w-1/5">
          {item('profile', 'Profile',
            <svg className={iconClass(activePage === 'profile')} viewBox="0 0 24 24" fill={activePage === 'profile' ? 'currentColor' : 'none'} strokeWidth={1.8} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
            </svg>
          )}
        </div>
      </div>
    </nav>
  );
};
