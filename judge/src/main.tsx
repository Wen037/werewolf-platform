import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { LangProvider, useLang } from './i18n.tsx';
import './index.css';
import { BoardPage } from './pages/BoardPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { NewRoomPage } from './pages/NewRoomPage.tsx';
import { PostPage } from './pages/PostPage.tsx';
import { ReviewPage } from './pages/ReviewPage.tsx';
import { RoomPage } from './pages/RoomPage.tsx';
import { ScreenPage } from './pages/ScreenPage.tsx';
import { WelcomePage } from './pages/WelcomePage.tsx';
import { isFrontPage } from './api.ts';
import { Notice } from './ui.tsx';

function NotFound() {
  const { t } = useLang();
  return (
    <Notice text={t.notFound}>
      <Link to="/" className="btn btn-gold">{t.home}</Link>
    </Notice>
  );
}

// Without a touch listener, Safari on iPhone does not show the pressed look of a button.
document.addEventListener('touchstart', () => {}, { passive: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LangProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={isFrontPage() ? <WelcomePage /> : <HomePage />} />
          <Route path="/welcome" element={<WelcomePage />} />
          <Route path="/new" element={<NewRoomPage />} />
          <Route path="/test" element={<NewRoomPage key="test" test />} />
          <Route path="/r/:code" element={<RoomPage />} />
          <Route path="/g/:id" element={<ReviewPage />} />
          <Route path="/board" element={<BoardPage />} />
          <Route path="/board/:id" element={<PostPage />} />
          <Route path="/screen/:code" element={<ScreenPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </LangProvider>
  </StrictMode>,
);
