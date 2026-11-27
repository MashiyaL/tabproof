import { Navigate, Route, Routes } from 'react-router-dom';

import AuroraApp from './apps/aurora';
import CrimsonApp from './apps/crimson';
import Chooser from './pages/Chooser';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Chooser />} />
      <Route path="/aurora" element={<AuroraApp />} />
      <Route path="/crimson" element={<CrimsonApp />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
