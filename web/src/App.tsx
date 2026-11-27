import { Navigate, Route, Routes } from 'react-router-dom';

import CrimsonApp from './apps/crimson';

/**
 * One screen, one house: the bonded bank is the product. `/crimson` and any
 * stray old link land on it rather than a chooser that no longer exists.
 */
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<CrimsonApp />} />
      <Route path="/crimson" element={<Navigate to="/" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
