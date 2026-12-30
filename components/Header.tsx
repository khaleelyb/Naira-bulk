import React from 'react';
import { User, Page } from '../types';
import { ALL_NIGERIA, NIGERIA_STATES } from '../constants';

interface HeaderProps {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  onPostAdClick: () => void;
  activePage: Page;
  setActivePage: (page: Page) => void;
  currentUser: User | null;
  onLoginClick: () => void;
  unreadCount?: number;
  location: string;
  setLocation: (loc: string) => void;
  /** 'full' shows the brand hero search on mobile; 'compact' shows only the bar */
  variant?: 'full' | 'compact';
  /** Hide the header on mobile (pages that render their own mobile top bar) */
  desktopOnly?: boolean;
}

const Logo: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button onClick={onClick} className="flex items-center gap-2 flex-shrink-0" aria-label="NairaBulk home">
    <span className="w-8 h-8 rounded-xl bg-[#F59E0B] flex items-center justify-center shadow-sm">
      <span className="text-[#0F172A] font-extrabold text-xl leading-none">₦</span>
    </span>
    <span className="text-white font-extrabold text-xl tracking-tight leading-none">
      Naira<span className="text-[#FBBF24]">Bulk</span>
    </span>
  </button>
);

export const Header: React.FC<HeaderProps> = ({
  searchQuery, setSearchQuery, onPostAdClick, activePage, setActivePage,
  currentUser, onLoginClick, unreadCount = 0, location, setLocation,
  variant = 'full', desktopOnly = false,
}) => {
  const isFull = variant === 'full';

  const locationSelect = (
    <div className="relative flex items-center bg-white/95 rounded-xl h-11 min-w-0 flex-shrink-0">
      <select
        value={location}
        onChange={e => setLocation(e.target.value)}
        aria-label="Choose location"
        className={`appearance-none bg-transparent pl-3 pr-7 text-slate-800 text-sm font-semibold focus:outline-none h-full rounded-xl cursor-pointer ${isFull ? 'w-[122px] sm:w-[150px]' : 'w-[112px]'}`}
      >
        <option value={ALL_NIGERIA}>{ALL_NIGERIA}</option>
        {NIGERIA_STATES.map(s => <option key={s} value={s}>{s}</option>)}
      </select>
      <svg className="w-4 h-4 text-slate-500 absolute right-2 pointer-events-none" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
      </svg>
    </div>
  );

  const searchBox = (
    <div className="flex-1 min-w-0 flex items-center bg-white/95 rounded-xl h-11 overflow-hidden focus-within:ring-2 focus-within:ring-[#FBBF24]">
      <input
        type="text"
        placeholder="Search items, brands or categories..."
        value={searchQuery}
        onChange={e => setSearchQuery(e.target.value)}
        aria-label="Search marketplace"
        className="w-full h-full px-4 bg-transparent text-slate-800 text-sm placeholder-slate-400 focus:outline-none"
      />
      {searchQuery && (
        <button onClick={() => setSearchQuery('')} aria-label="Clear search" className="px-2 text-slate-400 hover:text-slate-700">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
          </svg>
        </button>
      )}
      <span className="pr-3.5 pl-1 text-[#4338CA] flex items-center">
        <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" strokeWidth={2.4} stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
        </svg>
      </span>
    </div>
  );

  const navBtnClass = (page: Page) =>
    `relative flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold transition-colors ${
      activePage === page ? 'bg-white/10 text-[#FBBF24]' : 'text-slate-300 hover:bg-white/10 hover:text-white'
    }`;

  return (
    <header className={`sticky top-0 z-50 bg-[#0F172A] ${desktopOnly ? 'hidden md:block' : ''}`}>
      <div className="max-w-7xl mx-auto px-3 sm:px-6">
        {/* Top bar: logo + (desktop search) + actions */}
        <div className={`flex items-center justify-between gap-3 ${isFull ? 'h-14' : 'h-12'}`}>
          <Logo onClick={() => setActivePage('home')} />

          {/* Desktop search */}
          <div className="hidden md:flex items-center gap-2 flex-1 max-w-2xl ml-4">
            {locationSelect}
            {searchBox}
          </div>

          <div className="flex items-center gap-1.5">
            {/* Desktop nav */}
            <nav className="hidden md:flex items-center gap-0.5">
              <button onClick={() => setActivePage('home')} className={navBtnClass('home')}>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.9} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m2.25 12 8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h7.5" /></svg>
                Home
              </button>
              <button onClick={() => setActivePage('saved')} className={navBtnClass('saved')}>Saved</button>
              <button onClick={() => setActivePage('messages')} className={navBtnClass('messages')}>
                Messages
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 bg-[#F59E0B] text-[#0F172A] text-[9px] font-bold rounded-full flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
              <button onClick={() => setActivePage('orders')} className={navBtnClass('orders')}>Safe Deal</button>
            </nav>

            <div className="w-px h-5 bg-white/15 hidden md:block mx-1" />

            {currentUser ? (
              <button
                onClick={() => setActivePage('profile')}
                className="flex items-center gap-2 rounded-full hover:bg-white/10 p-0.5 pr-1 transition-colors"
                aria-label="Profile"
              >
                <img src={currentUser.profilePicture} alt={currentUser.name} className="w-8 h-8 rounded-full object-cover ring-2 ring-[#F59E0B]/70" />
                <span className="hidden lg:block text-sm font-medium text-white max-w-[100px] truncate">{currentUser.name}</span>
              </button>
            ) : (
              <button
                onClick={onLoginClick}
                className="px-3 py-1.5 rounded-lg text-sm font-semibold text-white hover:bg-white/10 transition-colors"
              >
                Login
              </button>
            )}

            <button
              onClick={onPostAdClick}
              className="hidden sm:flex items-center gap-1.5 bg-[#F59E0B] hover:bg-[#FBBF24] text-[#0F172A] font-bold text-sm px-4 py-2 rounded-xl shadow-sm transition-colors"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              List an item
            </button>
          </div>
        </div>

        {/* Mobile brand hero + search */}
        {isFull && (
          <div className="md:hidden pb-5 pt-1">
            <p className="text-[10.5px] uppercase tracking-[0.2em] text-[#FBBF24] font-bold mb-1.5">NairaBulk marketplace</p>
            <h1 className="text-white font-extrabold text-[22px] leading-tight mb-3.5">
              Find it. Buy it. <span className="text-[#FBBF24]">Bulk it.</span>
            </h1>
            <div className="flex items-stretch gap-2">
              {locationSelect}
              {searchBox}
            </div>
          </div>
        )}
      </div>
      {/* Signature brand stripe */}
      <div className="h-[3px] bg-gradient-to-r from-[#F59E0B] via-[#F97316] to-[#4338CA]" />
    </header>
  );
};
