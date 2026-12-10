import type { GameCatalogEntry, GameId } from '../types/platform';

/**
 * Central extensible game registry.
 * Adding a future cognitive game only requires adding an entry here
 * and mounting its game component in App.tsx.
 */
export const GAME_CATALOG: GameCatalogEntry[] = [
  {
    id: 'motion',
    title: 'Motion Challenge',
    shortTitle: 'Motion Game',
    category: 'Spatial Planning',
    tagline: 'Slide connected Tetris-shaped blocks to clear a path from the ball to the hole.',
    description:
      'Navigate a grid filled with fixed obstacles and movable 1- to 4-square Tetris-shaped blocks. Rearrange the pieces strategically to open a clear orthogonal route so the yellow ball can reach the black target hole in as few moves as possible.',
    sessionFormat: '4-minute timed challenge',
    difficultyRange: 'Easy (50) · Medium (50) · Hard (50)',
    howToPlay: [
      'Click or drag any colored block to slide it across open squares without rotating it.',
      'Click or drag the yellow ball to move it to any square along a clear connected path.',
      'Dark gray tiles marked with an X are fixed barriers that neither blocks nor the ball can pass.',
      'Reach the black hole in as few moves as possible to earn optimal par efficiency bonuses.',
      'Each completed level increases grid size and introduces tougher multi-square Tetris shapes.',
    ],
    scoringRules: [
      'Completion-gated 0–100 score: Easy up to 5 pts · Medium up to 7 pts · Hard up to 8 pts',
      'Skip Level unlocks after 10s (−1 pt, steps difficulty down); Final Score = rawPoints × Completion Rate',
      '150 verified puzzles (50 Easy, 50 Medium, 50 Hard) with Undo & Reset anytime',
    ],
    accentColor: '#E37400',
  },
  {
    id: 'deductive',
    title: 'Deductive Challenge',
    shortTitle: 'Deductive Game',
    category: 'Logical Reasoning',
    tagline: 'Deduce which symbol completes the grid without repeating in any row or column.',
    description:
      'A grid of geometric symbols is displayed with one highlighted cell marked by a question mark (?). Solve as many grids as accurately as possible in a 4-minute adaptive sprint—remembering that no symbol can ever repeat in any row or column.',
    sessionFormat: '4-minute adaptive sprint',
    difficultyRange: 'Easy (3×3) · Medium (4×4) · Hard (5×5)',
    howToPlay: [
      'Inspect the symbols already placed in the same row and column as the question mark (?).',
      'Apply row-and-column elimination to deduce the one unique symbol that fits the empty cell.',
      'Select the matching symbol from the option tray below (or press keys 1–5 on your keyboard).',
      'Solve continuously across the 4-minute clock; accuracy and streaks promote you up to Hard 5×5 grids.',
    ],
    scoringRules: [
      'Accuracy-gated 0–100 score: Easy +2 · Medium +3 · Hard +4 pts (wrong −1)',
      'Final score multiplies net throughput by your accuracy rate (Correct / Attempted)',
      '150 unique puzzles (50 Easy 3×3, 50 Medium 4×4, 50 Hard 5×5) served without repeats',
    ],
    accentColor: '#1A73E8',
  },
  {
    id: 'inductive',
    title: 'Inductive Challenge',
    shortTitle: 'Inductive Game',
    category: 'Pattern Recognition',
    tagline: 'Study two example grids and pick the 2 option grids that share the exact same pattern.',
    description:
      'Observe the two example grids on the left side—both share the same underlying visual pattern using the same target symbol (such as a row, column, diagonal, four corners, plus sign, X-cross, or 4×4 formation). On the right side, identify which TWO of the four option grids follow that exact same rule across a continuous 4-minute sprint.',
    sessionFormat: '4-minute adaptive sprint',
    difficultyRange: 'Easy (3×3) · Medium (3×3) · Hard (4×4)',
    howToPlay: [
      'Compare both example grids on the left to isolate the shared shape and geometric pattern.',
      'Look for invariant structures like full rows, columns, diagonals, four corners, plus signs, X-crosses, or 4×4 formations.',
      'Click to select the 2 option grids on the right (or press keys 1–4) that obey the exact same pattern with the same symbol.',
      'Keep solving across the 4-minute timer as grids adapt smoothly from 3×3 into dense 4×4 hard patterns.',
    ],
    scoringRules: [
      'Accuracy-gated 0–100 score: Easy +2 · Medium +3 · Hard +4 pts (wrong −1)',
      'Final score multiplies net throughput by your accuracy rate (Correct / Attempted)',
      '150 verified puzzles (50 Easy, 50 Medium, 50 Hard) shuffled fresh every run',
    ],
    accentColor: '#9334E6',
  },
  {
    id: 'switch',
    title: 'Switch Challenge',
    shortTitle: 'Switch Game',
    category: 'Symbolic Permutations',
    tagline: 'Trace how the top row of symbols reorders into the bottom row through switch layers.',
    description:
      'Study the top input row of 4 symbols and the final rearranged bottom row. Between them sit 1 to 3 switch layers containing 4-digit permutation codes—select the exact code at each unlocked layer across a continuous 4-minute adaptive sprint.',
    sessionFormat: '4-minute adaptive sprint',
    difficultyRange: 'Easy (1 Layer) · Medium (2 Layers) · Hard (3 Layers)',
    howToPlay: [
      'Read the top row positions left-to-right as 1, 2, 3, and 4.',
      'A switch code like "2 3 4 1" means output position 1 takes symbol 2, position 2 takes symbol 3, position 3 takes symbol 4, and position 4 takes symbol 1.',
      'Select one sequence per unlocked layer in between to transform the top row into the bottom row.',
      'On Hard tiers (3 layers), one layer is pre-locked in purple—deduce and select the remaining 2 layers.',
    ],
    scoringRules: [
      'Accuracy-gated 0–100 score: Easy +2 · Medium +3 · Hard +4 pts (wrong −1)',
      'Final score multiplies net throughput by your accuracy rate (Correct / Attempted)',
      '150 unique switch puzzles (50 Easy, 50 Medium, 50 Hard) served without repeats',
    ],
    accentColor: '#0F9D58',
  },
  {
    id: 'grid',
    title: 'Grid Challenge',
    shortTitle: 'Grid Game',
    category: 'Working Memory & Visual Logic',
    tagline: 'Memorize a glowing dot sequence while alternating symmetry and dot-matrix arithmetic checks.',
    description:
      'Test your divided attention across a continuous 5-minute adaptive sprint. In every round, memorize a chronological sequence of highlighted dots inside a clean scattered constellation while completing a visual verification check between each flash—alternating Mirror Symmetry (odd rounds) with Dot-Matrix Addition & Subtraction (even rounds)—then recall all dots in exact order.',
    sessionFormat: '5-minute adaptive sprint',
    difficultyRange: 'Adaptive span: 3 to 7 dots',
    howToPlay: [
      'Watch the glowing yellow dot in the constellation during each brief flash and remember its exact step order.',
      'Between flashes on odd rounds, decide whether the two dot-matrix figures are mirror-symmetrical across the center axis.',
      'Between flashes on even rounds, verify whether Matrix A + Matrix B = Matrix C or Matrix A − Matrix B = Matrix C is valid.',
      'After all flashes complete, click the highlighted dots in exact sequence order (1, 2, 3...)—dot span climbs up to 7 as you pass rounds.',
    ],
    scoringRules: [
      'Normalized 0–100 score weighted by adaptive dot span (3 to 7 dots per round)',
      'Combined round accuracy weights 60% exact-order recall + 40% chance-corrected checks',
      '150 unique validation checks (50 Easy, 50 Medium, 50 Hard) drawn fresh each run',
    ],
    accentColor: '#00897B',
  },
];

export function getGameById(id: GameId): GameCatalogEntry {
  const found = GAME_CATALOG.find((g) => g.id === id);
  if (!found) {
    return GAME_CATALOG[0];
  }
  return found;
}
