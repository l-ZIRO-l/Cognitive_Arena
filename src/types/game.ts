export interface Coord {
  row: number;
  col: number;
}

export type BlockColor = 'blue' | 'emerald' | 'coral' | 'amber' | 'violet' | 'teal';

export interface PolyominoBlock {
  id: string;
  color: BlockColor;
  /** Absolute grid coordinates of every square in this rigid polyomino (1 to 4 connected cells) */
  cells: Coord[];
}

export type DifficultyTier = 'Easy' | 'Medium' | 'Hard';

export interface LevelDefinition {
  id: number;
  name: string;
  tier: DifficultyTier;
  rows: number;
  cols: number;
  hole: Coord;
  initialBall: Coord;
  obstacles: Coord[];
  blocks: PolyominoBlock[];
  parMoves: number;
}

export type GameState = 'EMAIL_LOGIN' | 'PLAYING' | 'PAUSED' | 'LEVEL_CLEAR' | 'GAME_OVER';

export type SelectedPiece = 'BALL' | string | null;

export interface MoveSnapshot {
  ballPos: Coord;
  blocks: PolyominoBlock[];
}

export interface RunRecord {
  id: string;
  completedAt: string;
  score: number;
  levelsCleared: number;
  totalMoves: number;
  efficiencyPct: number;
}

export interface PlayerProfile {
  email: string;
  bestScore: number;
  highestLevel: number;
  runsPlayed: number;
  recentRuns: RunRecord[];
}

export interface LevelClearSummary {
  levelNumber: number;
  levelName: string;
  movesTaken: number;
  parMoves: number;
  pointsAwarded: number;
  isOptimal: boolean;
}
