import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { LangProvider, useLang } from './i18n.tsx';
import './index.css';
import './hints.ts';
import { BoardPage } from './pages/BoardPage.tsx';
import { FillPage } from './pages/FillPage.tsx';
import { GuidePage } from './pages/GuidePage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { NewRoomPage } from './pages/NewRoomPage.tsx';
import { PlayersPage } from './pages/PlayersPage.tsx';
import { PostPage } from './pages/PostPage.tsx';
import { ReviewPage } from './pages/ReviewPage.tsx';
import { RoomPage } from './pages/RoomPage.tsx';
import { ScreenPage } from './pages/ScreenPage.tsx';
import { SignInPage } from './pages/SignInPage.tsx';
import { WelcomePage } from './pages/WelcomePage.tsx';
import { DOMAIN, HOME_ORIGIN, JUDGE_ORIGIN } from '../shared/site.ts';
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

// The front page has one address only: https://werewolf.sg
const { hostname, origin, pathname, protocol, search, hash } = location;
const atWelcome = pathname === '/welcome';
if (hostname === `www.${DOMAIN}` || (atWelcome && [HOME_ORIGIN, JUDGE_ORIGIN].includes(origin))) {
  location.replace(HOME_ORIGIN + (atWelcome ? '/' : pathname) + search + hash);
} else if (protocol === 'http:' && [HOME_ORIGIN, JUDGE_ORIGIN].includes(`https://${hostname}`)) {
  // Over plain http, others on the same Wi-Fi could read a player's role.
  location.replace(`https://${hostname}${pathname}${search}${hash}`);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LangProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={isFrontPage() ? <WelcomePage /> : <HomePage />} />
          <Route path="/welcome" element={<WelcomePage />} />
          <Route path="/new" element={<NewRoomPage />} />
          <Route path="/test" element={<NewRoomPage key="test" test />} />
          <Route path="/sign-in" element={<SignInPage />} />
          <Route path="/players" element={<PlayersPage />} />
          <Route path="/r/:code" element={<RoomPage />} />
          <Route path="/g/:id" element={<ReviewPage />} />
          <Route path="/g/:id/fill" element={<FillPage />} />
          <Route path="/guide/:id" element={<GuidePage />} />
          <Route path="/board" element={<BoardPage />} />
          <Route path="/board/:id" element={<PostPage />} />
          <Route path="/screen/:code" element={<ScreenPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </LangProvider>
  </StrictMode>,
);
