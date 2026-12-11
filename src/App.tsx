import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { LandingPage } from './components/LandingPage';

const EmailLoginScreen = lazy(() =>
  import('./components/EmailLoginScreen').then((m) => ({ default: m.EmailLoginScreen }))
);
const GameBriefingScreen = lazy(() =>
  import('./components/GameBriefingScreen').then((m) => ({ default: m.GameBriefingScreen }))
);
const GameHubScreen = lazy(() =>
  import('./components/GameHubScreen').then((m) => ({ default: m.GameHubScreen }))
);
const GameArenaHost = lazy(() =>
  import('./components/game-shell').then((m) => ({ default: m.GameArenaHost }))
);
const OrgAdminPortalScreen = lazy(() =>
  import('./components/org/OrgAdminPortalScreen').then((m) => ({ default: m.OrgAdminPortalScreen }))
);
const OwnerConsoleScreen = lazy(() =>
  import('./components/owner/OwnerConsoleScreen').then((m) => ({ default: m.OwnerConsoleScreen }))
);
import type {
  AppView,
  AuthSessionUser,
  GameId,
  ThemeMode,
  UserAccountProfile,
} from './types/platform';
import { fetchMyRunsProfile, logoutSession, setAuthToken } from './utils/api';
import { soundEngine } from './utils/sound';
import {
  createEmptyAccountProfile,
  getSavedMuted,
  getSavedTheme,
  setSavedMuted,
  setSavedTheme,
} from './utils/storage';

export default function App() {
  const [authUser, setAuthUser] = useState<AuthSessionUser | null>(null);
  const [account, setAccount] = useState<UserAccountProfile | null>(null);
  const [view, setView] = useState<AppView>('LANDING');
  const [activeGameId, setActiveGameId] = useState<GameId>('motion');
  const [pendingGameId, setPendingGameId] = useState<GameId | null>(null);
  const [scrollToContact, setScrollToContact] = useState(false);

  const activeUserIdRef = useRef<string | null>(null);

  const [theme, setTheme] = useState<ThemeMode>(() => getSavedTheme());

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    setSavedTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (view !== 'LANDING' || !scrollToContact) return;
    setScrollToContact(false);
    const frame = window.requestAnimationFrame(() => {
      document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [view, scrollToContact]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const [isMuted, setIsMuted] = useState<boolean>(() => {
    const m = getSavedMuted();
    soundEngine.setMuted(m);
    return m;
  });

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      setSavedMuted(next);
      return next;
    });
  }, []);

  const handleLaunchArena = useCallback(() => {
    setPendingGameId(null);
    if (authUser && account) {
      if (authUser.role === 'owner') {
        setView('OWNER');
      } else if (authUser.role === 'org_admin') {
        setView('ORG_ADMIN');
      } else {
        setView('HUB');
      }
    } else {
      setView('LOGIN');
    }
  }, [authUser, account]);

  const handleSelectChallengeFromLanding = useCallback(
    (gameId: GameId) => {
      setActiveGameId(gameId);
      if (authUser && account) {
        setView('BRIEFING');
      } else {
        setPendingGameId(gameId);
        setView('LOGIN');
      }
    },
    [authUser, account]
  );

  const handleAuthSuccess = useCallback(
    (user: AuthSessionUser, token: string) => {
      setAuthToken(token);
      activeUserIdRef.current = user.id;
      setAuthUser(user);
      setAccount(createEmptyAccountProfile(user.email));

      // Hydrate authoritative cloud run history from SQLite
      void fetchMyRunsProfile()
        .then((cloudProfile) => {
          if (activeUserIdRef.current === user.id) {
            setAccount(cloudProfile);
          }
        })
        .catch(() => {
          // Keep empty in-memory fallback if offline/transient error
        });

      if (pendingGameId) {
        setActiveGameId(pendingGameId);
        setPendingGameId(null);
        setView('BRIEFING');
      } else if (user.role === 'owner') {
        setView('OWNER');
      } else if (user.role === 'org_admin') {
        setView('ORG_ADMIN');
      } else {
        setView('HUB');
      }
    },
    [pendingGameId]
  );

  const handleSignOut = useCallback(() => {
    activeUserIdRef.current = null;
    void logoutSession();
    setAuthUser(null);
    setAccount(null);
    setPendingGameId(null);
    setView('LOGIN');
  }, []);

  const handleRequestDemoFromLogin = useCallback(() => {
    setPendingGameId(null);
    setScrollToContact(true);
    setView('LANDING');
  }, []);

  const handleSelectGame = useCallback((gameId: GameId) => {
    setActiveGameId(gameId);
    setView('BRIEFING');
  }, []);

  const handleStartGame = useCallback(() => {
    setView('PLAYING');
  }, []);

  const handleBackToHub = useCallback(() => {
    setView('HUB');
  }, []);

  const handleOpenOwnerConsole = useCallback(() => {
    if (authUser?.role === 'owner') {
      setView('OWNER');
    }
  }, [authUser]);

  const handleOpenOrgPortal = useCallback(() => {
    if (authUser?.role === 'org_admin') {
      setView('ORG_ADMIN');
    }
  }, [authUser]);

  const handleBackToLanding = useCallback(() => {
    setPendingGameId(null);
    setView('LANDING');
  }, []);

  if (view === 'LANDING') {
    return (
      <LandingPage
        theme={theme}
        account={account}
        onToggleTheme={handleToggleTheme}
        onLaunchArena={handleLaunchArena}
        onSelectChallenge={handleSelectChallengeFromLanding}
      />
    );
  }

  const routeFallback = (
    <div
      className="min-h-screen flex items-center justify-center bg-[#F8F9FA] dark:bg-[#1A1A1A] text-[#5F6368] dark:text-[#9AA0A6]"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3">
        <span className="w-4 h-4 rounded-full border-2 border-[#10B981] border-t-transparent animate-spin" />
        <span className="text-xs font-medium tracking-wide">Loading workspace…</span>
      </div>
    </div>
  );

  let screen: ReactNode;

  if (view === 'LOGIN' || !authUser || !account) {
    screen = (
      <EmailLoginScreen
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onBackToLanding={handleBackToLanding}
        onRequestDemo={handleRequestDemoFromLogin}
        onAuthSuccess={handleAuthSuccess}
      />
    );
  } else if (view === 'OWNER' && authUser.role === 'owner') {
    screen = (
      <OwnerConsoleScreen
        authUser={authUser}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onOpenGamesHub={handleBackToHub}
        onBackToLanding={handleBackToLanding}
        onSignOut={handleSignOut}
      />
    );
  } else if (view === 'ORG_ADMIN' && authUser.role === 'org_admin') {
    screen = (
      <OrgAdminPortalScreen
        authUser={authUser}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onOpenGamesHub={handleBackToHub}
        onBackToLanding={handleBackToLanding}
        onSignOut={handleSignOut}
      />
    );
  } else if (view === 'HUB') {
    screen = (
      <GameHubScreen
        account={account}
        authUser={authUser}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onBackToLanding={handleBackToLanding}
        onSelectGame={handleSelectGame}
        onOpenOwnerConsole={authUser.role === 'owner' ? handleOpenOwnerConsole : undefined}
        onOpenOrgPortal={authUser.role === 'org_admin' ? handleOpenOrgPortal : undefined}
        onSignOut={handleSignOut}
      />
    );
  } else if (view === 'BRIEFING') {
    screen = (
      <GameBriefingScreen
        gameId={activeGameId}
        account={account}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onBackToHub={handleBackToHub}
        onStartGame={handleStartGame}
      />
    );
  } else {
    screen = (
      <GameArenaHost
        gameId={activeGameId}
        account={account}
        isMuted={isMuted}
        onToggleMute={handleToggleMute}
        onAccountUpdated={setAccount}
        onBackToHub={handleBackToHub}
      />
    );
  }

  return <Suspense fallback={routeFallback}>{screen}</Suspense>;
}
