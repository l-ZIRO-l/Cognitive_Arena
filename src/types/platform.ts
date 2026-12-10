export type GameId = 'motion' | 'deductive' | 'inductive' | 'switch' | 'grid';

export type AppView = 'LANDING' | 'LOGIN' | 'HUB' | 'BRIEFING' | 'PLAYING';

export type ThemeMode = 'light' | 'dark';

export interface GameCatalogEntry {
  id: GameId;
  title: string;
  shortTitle: string;
  category: string;
  tagline: string;
  description: string;
  sessionFormat: string;
  difficultyRange: string;
  howToPlay: string[];
  scoringRules: string[];
  accentColor: string;
}

export interface GameRunRecord {
  id: string;
  completedAt: string;
  score: number;
  primaryMetricLabel: string;
  primaryMetricValue: string;
  secondaryMetricLabel: string;
  secondaryMetricValue: string;
}

export interface GameStats {
  bestScore: number;
  runsPlayed: number;
  highestMilestone: string;
  recentRuns: GameRunRecord[];
}

export interface UserAccountProfile {
  email: string;
  createdAt: string;
  games: Record<GameId, GameStats>;
}
