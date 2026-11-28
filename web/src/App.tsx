import { Navigate, Route, Routes } from 'react-router-dom';

import BankApp from './apps/bank';

/**
 * One screen, one house: the bonded bank is the product. `/bank` and any
 * stray old link land on it rather than a chooser that no longer exists.
 */
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<BankApp />} />
      <Route path="/bank" element={<Navigate to="/" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
