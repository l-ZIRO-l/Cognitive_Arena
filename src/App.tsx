import { useCallback, useEffect, useState } from 'react';
import { EmailLoginScreen } from './components/EmailLoginScreen';
import { GameBriefingScreen } from './components/GameBriefingScreen';
import { GameHubScreen } from './components/GameHubScreen';
import { GameArenaHost } from './components/game-shell';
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

  return (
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
