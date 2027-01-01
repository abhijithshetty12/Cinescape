import "./App.css";
import Navbar from "./components/Navbar.tsx";
import ConditionalRoute from './components/ConditionalRoute.tsx';
import ProtectedRoute from './components/ProtectedRoute.tsx';
import License from "./components/License.tsx";
import CommandMenu from "./components/CommandMenu.tsx";
import ShortcutHint from "./components/ShortcutSheet.tsx";
import Onboarding from "./components/Onboarding.tsx";
import AiCinemaAssistant from "./components/AiCinemaAssistant.tsx";
import SmoothScroll from "./components/SmoothScroll.tsx";
import { motion } from "framer-motion";
import { MediaEntityRoute, MemberEntityRoute, SharedListEntityRoute } from "./components/EntityRoute.tsx";
import Home from "./pages/Home.tsx";
import MyList from "./pages/MyList.tsx";
import Review from './pages/Review.tsx';
import React, { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";

const LegacyMediaRedirect = ({ prefix }) => {
  const { id = '' } = useParams();
  return <Navigate to={`${prefix}/${id}`} replace />;
};

const Explore = lazy(() => import("./pages/Explore.tsx"));
const FilmDetails = lazy(() => import("./pages/FilmDetails.tsx"));
const TopRated = lazy(() => import("./pages/TopRated.jsx"));
const TalentDetails = lazy(() => import("./pages/TalentDetails.tsx"));
const LoginPage = lazy(() => import("./pages/LoginPage.tsx"));
const ProfilePage = lazy(() => import("./pages/ProfilePage.tsx"));
const TalentProfilePage = lazy(() => import("./pages/TalentProfilePage.tsx"));
const SeriesDetails = lazy(() => import("./pages/SeriesDetails.tsx"));
const Favourites = lazy(() => import("./pages/Favourites.tsx"));
const Trending = lazy(() => import("./pages/Trending.tsx"));
const Watchlist = lazy(() => import("./pages/Watchlist.tsx"));
const Upcoming = lazy(() => import("./pages/Upcoming.tsx"));
const SearchResults = lazy(() => import("./pages/SearchResults.tsx"));
const HistoryPage = lazy(() => import("./pages/History.tsx"));
const DirectorsCut = lazy(() => import("./pages/DirectorsCut.tsx"));
const TalentConnections = lazy(() => import("./pages/TalentConnections.tsx"));
const Friends = lazy(() => import("./pages/Friends.tsx"));
const MemberProfile = lazy(() => import("./pages/MemberProfile.tsx"));
const SharedList = lazy(() => import("./pages/SharedList.tsx"));
const Settings = lazy(() => import("./pages/Settings.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));
const Franchises = lazy(() => import("./pages/Franchises.tsx"));
const Diary = lazy(() => import("./pages/Diary.tsx"));
const Community = lazy(() => import("./pages/Community.tsx"));
const CompanyPage = lazy(() => import("./pages/CompanyPage.tsx"));

const PageLoader = () => (
  <div
    role="status"
    aria-live="polite"
    className="flex min-h-[60dvh] items-center justify-center"
  >
    <div className="h-7 w-7 animate-spin rounded-full border-2 border-white/15 border-t-white/80" />
    <span className="sr-only">Loading page</span>
  </div>
);

const AppRoutes = ({ isCmdMenuOpen, setIsCmdMenuOpen, isDark, toggleDark }) => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    let chord = false;
    let timer = null;
    const isTyping = (target) => {
      const element = target;
      if (!element) return false;
      const tag = element.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || element.isContentEditable;
    };
    const onKeyDown = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      const key = event.key.toLowerCase();
      if (event.key === '/') {
        if (window.location.pathname === '/search') return;
        event.preventDefault();
        window.dispatchEvent(new CustomEvent('cinescape:search'));
        return;
      }
      if (key === 'g') {
        chord = true;
        if (timer) window.clearTimeout(timer);
        timer = window.setTimeout(() => { chord = false; }, 900);
        return;
      }
      if (!chord) return;
      chord = false;
      if (timer) window.clearTimeout(timer);
      const routes = { h: '/home', w: '/watchlist', m: '/mylist', d: '/diary', f: '/franchises', c: '/community', a: '/activity', r: '/reviews', s: '/search', v: '/history' };
      if (routes[key]) {
        event.preventDefault();
        navigate(routes[key]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (timer) window.clearTimeout(timer);
    };
  }, [navigate]);

  return (
    <>
      {location.pathname !== "/login" && <Navbar />}
      <SmoothScroll />
      <Suspense fallback={<PageLoader />}>
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        >
        <Routes location={location}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<ConditionalRoute />} />

          <Route element={<ProtectedRoute />}>
            <Route path="/shared-list/:ownerUid/:folderId" element={<SharedListEntityRoute>{({ ownerUid, folderId }) => <SharedList routeOwnerUid={ownerUid} routeFolderId={folderId} />}</SharedListEntityRoute>} />
            <Route path="/home" element={<Home />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/members/:uid" element={<MemberEntityRoute>{(routeUid) => <MemberProfile routeUid={routeUid} />}</MemberEntityRoute>} />
            <Route path="/talents" element={<TalentProfilePage />} />
            <Route path="/explore" element={<Explore />} />
            <Route path="/film/:id" element={<MediaEntityRoute kind="movie">{(routeId) => <FilmDetails routeId={routeId} />}</MediaEntityRoute>} />
            <Route path="/movie/:id" element={<LegacyMediaRedirect prefix="/film" />} />
            <Route path="/talent/:id" element={<MediaEntityRoute kind="talent">{(routeId) => <TalentDetails routeId={routeId} />}</MediaEntityRoute>} />
            <Route path="/talent/:id/connections" element={<MediaEntityRoute kind="talent">{(routeId) => <TalentConnections routeId={routeId} />}</MediaEntityRoute>} />
            <Route path="/series/:id" element={<MediaEntityRoute kind="tv">{(routeId) => <SeriesDetails routeId={routeId} />}</MediaEntityRoute>} />
            <Route path="/tv/:id" element={<LegacyMediaRedirect prefix="/series" />} />
            <Route path="/top-rated" element={<TopRated />} />
            <Route path="/favourites" element={<Favourites />} />
            <Route path="/trending" element={<Trending />} />
            <Route path="/watchlist" element={<Watchlist />} />
            <Route path="/upcoming" element={<Upcoming />} />
            <Route path="/search" element={<SearchResults />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/directors-cut" element={<DirectorsCut />} />
            <Route path="/mylist/:listSlug?" element={<MyList />} />
            <Route path="/activity" element={<Friends />} />
            <Route path="/friends" element={<Friends />} />
            <Route path="/reviews" element={<Review />} />
            <Route path="/franchises" element={<Franchises />} />
            <Route path="/franchise/:id" element={<Franchises />} />
            <Route path="/diary" element={<Diary />} />
            <Route path="/community" element={<Community />} />
            <Route path="/company/:id" element={<CompanyPage />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
        </motion.div>
      </Suspense>
      {location.pathname !== "/login" && <License />}
    </>
  );
};

function App() {
  const [isCmdMenuOpen, setIsCmdMenuOpen] = useState(false);
  const [isDark, setIsDark] = useState(() => {
    const saved = localStorage.getItem('theme');
    return saved !== null ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = isDark ? 'dark' : 'light';
    root.classList.toggle('dark', isDark);
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  const toggleDark = useCallback(() => {
    setIsDark((v) => !v);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      const isMac = navigator.platform.toLowerCase().includes('mac');
      const mod = isMac ? e.metaKey : e.ctrlKey;
      const key = e.key?.toLowerCase();
      const target = e.target;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

      if (!typing && e.altKey && !e.ctrlKey && !e.metaKey && key === 'a') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('cinescape:assistant'));
      }

      if (mod && key === 'k') {
        e.preventDefault();
        setIsCmdMenuOpen(true);
      }

      if (e.key === 'Escape') {
        setIsCmdMenuOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <BrowserRouter>
      <div className="min-h-[100dvh] bg-black text-white relative">
        <AppRoutes
          isCmdMenuOpen={isCmdMenuOpen}
          setIsCmdMenuOpen={setIsCmdMenuOpen}
          isDark={isDark}
          toggleDark={toggleDark}
        />
        <CommandMenu
          isOpen={isCmdMenuOpen}
          onClose={() => setIsCmdMenuOpen(false)}
        />
        <ShortcutHint />
        <Onboarding />
        <AiCinemaAssistant />
      </div>
    </BrowserRouter>
  );
}

export default App;
