import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';

import BankApp from './apps/bank';
import HowItWorksApp from './apps/how-it-works';
import LandingApp from './apps/landing';
import { entryMode, useWallet } from './lib/wallet';

/**
 * Two doors, one house: the landing page is the front door and `/book` is the
 * bank behind it. The book opens only after a visitor connected a wallet or
 * deliberately entered the demonstration; a bare `/book` is sent back outside.
 */
export default function App() {
  useScrollToTop();
  return (
    <Routes>
      <Route path="/" element={<LandingApp />} />
      <Route path="/book" element={<BookGate />} />
      <Route path="/how-it-works" element={<HowItWorksApp />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

/** Every door opens at the top of the page, not where the last one was left. */
function useScrollToTop(): void {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
}

function BookGate() {
  const entry = entryMode();
  const wallet = useWallet();

  if (!entry) return <Navigate to="/" replace />;
  if (entry === 'live' && !wallet.account) return <Navigate to="/" replace />;
  return <BankApp />;
}
