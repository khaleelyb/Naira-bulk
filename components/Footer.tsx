import React from 'react';

export const Footer: React.FC = () => {
  return (
    <footer className="hidden md:block bg-white dark:bg-gray-900 border-t border-gray-100 dark:border-gray-800 mt-4">
      <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400">
        <p>
          <span className="font-bold text-[#4338CA]">NairaBulk</span> Marketplace — buy and sell safely across Nigeria.
        </p>
        <p className="flex items-center gap-1.5">
          <svg className="w-3.5 h-3.5 text-[#4338CA]" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" /></svg>
          Payments protected by Safe Deal · &copy; {new Date().getFullYear()} NairaBulk
        </p>
      </div>
    </footer>
  );
};
