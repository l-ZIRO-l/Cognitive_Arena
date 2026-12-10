import type React from 'react';
import type { UserAccountProfile } from '../../types/platform';

/**
 * Unified contract implemented by every cognitive game module in `src/games/`.
 * Allows `GameArenaHost` to mount any game generically via `GAME_REGISTRY`.
 */
export interface GameRuntimeProps {
  account: UserAccountProfile;
  isMuted: boolean;
  onToggleMute: () => void;
  onAccountUpdated: (account: UserAccountProfile) => void;
  onBackToHub: () => void;
}

export interface SummaryKpiItem {
  label: string;
  value: React.ReactNode;
  subtext?: React.ReactNode;
  valueClassName?: string;
}

export interface SummaryTableConfig {
  primaryHeader: string;
  secondaryHeader: string;
  secondarySans?: boolean;
}
