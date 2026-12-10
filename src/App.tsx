import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { EmailLoginScreen } from './components/EmailLoginScreen';
import { GameBriefingScreen } from './components/GameBriefingScreen';
import { GameHubScreen } from './components/GameHubScreen';
import { LandingPage } from './components/LandingPage';
import type { AppView, GameId, ThemeMode, UserAccountProfile } from './types/platform';
import { soundEngine } from './utils/sound';
import {
  getOrCreateAccount,
  getSavedActiveEmail,
  getSavedMuted,
  getSavedTheme,
  setSavedActiveEmail,
  setSavedMuted,
  setSavedTheme,
} from './utils/storage';

const MotionGame = lazy(() =>
  import('./components/MotionGame').then((m) => ({ default: m.MotionGame }))
);
const DeductiveGame = lazy(() =>
  import('./components/DeductiveGame').then((m) => ({ default: m.DeductiveGame }))
);
const InductiveGame = lazy(() =>
  import('./components/InductiveGame').then((m) => ({ default: m.InductiveGame }))
);
const SwitchGame = lazy(() =>
  import('./components/SwitchGame').then((m) => ({ default: m.SwitchGame }))
);
const GridChallengeGame = lazy(() =>
  import('./components/GridChallengeGame').then((m) => ({ default: m.GridChallengeGame }))
);

function GameLoadingFallback() {
  return (
    <div className="min-h-screen bg-[#F5F6F8] dark:bg-[#1A1A1A] flex items-center justify-center">
      <div className="flex items-center gap-3 text-sm font-medium text-[#5F6368] dark:text-[#A8B0BA]">
        <span className="inline-grid grid-cols-2 gap-1 animate-pulse" aria-hidden="true">
          <span className="w-2 h-2 rounded-full bg-[#1A73E8]" />
          <span className="w-2 h-2 rounded-full bg-[#111315] dark:bg-white" />
          <span className="w-2 h-2 rounded-full bg-[#111315] dark:bg-white" />
          <span className="w-2 h-2 rounded-full bg-[#111315] dark:bg-white" />
        </span>
        <span>Loading challenge…</span>
      </div>
    </div>
  );
}

export default function App() {
  const [savedEmail] = useState<string | null>(() => getSavedActiveEmail());
  const [account, setAccount] = useState<UserAccountProfile | null>(null);
  const [view, setView] = useState<AppView>('LANDING');
  const [activeGameId, setActiveGameId] = useState<GameId>('motion');
  const [pendingGameId, setPendingGameId] = useState<GameId | null>(null);

  const [theme, setTheme] = useState<ThemeMode>(() => getSavedTheme());

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    setSavedTheme(theme);
  }, [theme]);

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
    if (account) {
      setView('HUB');
    } else {
      setView('LOGIN');
    }
  }, [account]);

  const handleSelectChallengeFromLanding = useCallback(
    (gameId: GameId) => {
      setActiveGameId(gameId);
      if (account) {
        setView('BRIEFING');
      } else {
        setPendingGameId(gameId);
        setView('LOGIN');
      }
    },
    [account]
  );

  const handleLogin = useCallback(
    (email: string) => {
      const profile = getOrCreateAccount(email);
      setAccount(profile);
      if (pendingGameId) {
        setActiveGameId(pendingGameId);
        setPendingGameId(null);
        setView('BRIEFING');
      } else {
        setView('HUB');
      }
    },
    [pendingGameId]
  );

  const handleQuickEmailLogin = useCallback((email: string) => {
    const profile = getOrCreateAccount(email);
    setAccount(profile);
    setPendingGameId(null);
    setView('HUB');
  }, []);

  const handleSwitchAccount = useCallback(() => {
    setSavedActiveEmail(null);
    setAccount(null);
    setPendingGameId(null);
    setView('LOGIN');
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
        onQuickEmailLogin={handleQuickEmailLogin}
      />
    );
  }

  if (view === 'LOGIN' || !account) {
    return (
      <EmailLoginScreen
        initialEmail={savedEmail}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onBackToLanding={handleBackToLanding}
        onLogin={handleLogin}
      />
    );
  }

  if (view === 'HUB') {
    return (
      <GameHubScreen
        account={account}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onBackToLanding={handleBackToLanding}
        onSelectGame={handleSelectGame}
        onSwitchAccount={handleSwitchAccount}
      />
    );
  }

  if (view === 'BRIEFING') {
    return (
      <GameBriefingScreen
        gameId={activeGameId}
        account={account}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onBackToHub={handleBackToHub}
        onStartGame={handleStartGame}
      />
    );
  }

  // Active game router — lazy-loaded per game to keep initial bundle lean
  const activeGameNode = (() => {
    switch (activeGameId) {
      case 'deductive':
        return (
          <DeductiveGame
            account={account}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
            onAccountUpdated={setAccount}
            onBackToHub={handleBackToHub}
          />
        );
      case 'inductive':
        return (
          <InductiveGame
            account={account}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
            onAccountUpdated={setAccount}
            onBackToHub={handleBackToHub}
          />
        );
      case 'switch':
        return (
          <SwitchGame
            account={account}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
            onAccountUpdated={setAccount}
            onBackToHub={handleBackToHub}
          />
        );
      case 'grid':
        return (
          <GridChallengeGame
            account={account}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
            onAccountUpdated={setAccount}
            onBackToHub={handleBackToHub}
          />
        );
      case 'motion':
      default:
        return (
          <MotionGame
            account={account}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
            onAccountUpdated={setAccount}
            onBackToHub={handleBackToHub}
          />
        );
    }
  })();

  return <Suspense fallback={<GameLoadingFallback />}>{activeGameNode}</Suspense>;
}
