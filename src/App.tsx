import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LandingPage } from '@/pages/LandingPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { AvatarStudioPage } from '@/pages/AvatarStudioPage';
import { LiveCallPage } from '@/pages/LiveCallPage';
import { CharacterReplacementPage } from '@/pages/CharacterReplacementPage';
import { ObsOutputPage } from '@/pages/ObsOutputPage';
import { HistoryPage } from '@/pages/HistoryPage';
import { SettingsPage } from '@/pages/SettingsPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/character-replacement" element={<CharacterReplacementPage />} />
        <Route path="/obs-output" element={<ObsOutputPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/avatar-studio" element={<AvatarStudioPage />} />
        <Route path="/live-call" element={<LiveCallPage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
