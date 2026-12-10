import type { Coord, LevelDefinition, PolyominoBlock } from '../types/game';

export const DIRS: ReadonlyArray<Coord> = [
  { row: -1, col: 0 },
  { row: 1, col: 0 },
  { row: 0, col: -1 },
  { row: 0, col: 1 },
];

export function coordKey(c: Coord): string {
  return `${c.row},${c.col}`;
}

export function coordsEqual(a: Coord, b: Coord): boolean {
  return a.row === b.row && a.col === b.col;
}

export function cloneBlocks(blocks: PolyominoBlock[]): PolyominoBlock[] {
  return blocks.map((b) => ({
    ...b,
    cells: b.cells.map((c) => ({ row: c.row, col: c.col })),
  }));
}

export function translateBlock(block: PolyominoBlock, dr: number, dc: number): PolyominoBlock {
  return {
    ...block,
    cells: block.cells.map((c) => ({ row: c.row + dr, col: c.col + dc })),
  };
}

export function buildObstacleSet(level: Pick<LevelDefinition, 'obstacles'>): Set<string> {
  const set = new Set<string>();
  for (const obs of level.obstacles) {
    set.add(coordKey(obs));
  }
  return set;
}

/**
 * Computes every grid square the ball can reach via an unobstructed 4-directional
 * connected path (including the black hole if reachable).
 * Maps `"row,col"` -> shortest Coord[] path from ballPos (excluding ballPos, including target).
 */
export function getBallReachablePaths(
  level: Pick<LevelDefinition, 'rows' | 'cols' | 'obstacles' | 'hole'>,
  ballPos: Coord,
  blocks: PolyominoBlock[]
): Map<string, Coord[]> {
  const blocked = buildObstacleSet(level);
  for (const b of blocks) {
    for (const cell of b.cells) {
      blocked.add(coordKey(cell));
    }
  }

  const visited = new Map<string, Coord[]>();
  const startKey = coordKey(ballPos);
  visited.set(startKey, []);

  const queue: Coord[] = [ballPos];
  let head = 0;

  while (head < queue.length) {
    const curr = queue[head++];
    const currPath = visited.get(coordKey(curr))!;

    for (const d of DIRS) {
      const nr = curr.row + d.row;
      const nc = curr.col + d.col;
      if (nr < 0 || nr >= level.rows || nc < 0 || nc >= level.cols) continue;

      const nKey = `${nr},${nc}`;
      if (blocked.has(nKey) || visited.has(nKey)) continue;

      const nextCoord: Coord = { row: nr, col: nc };
      const nextPath = [...currPath, nextCoord];
      visited.set(nKey, nextPath);

      // The ball can enter the hole (goal), and stops there
      if (!coordsEqual(nextCoord, level.hole)) {
        queue.push(nextCoord);
      }
    }
  }

  // Exclude the starting position itself from selectable destinations
  visited.delete(startKey);
  return visited;
}

export interface ReachableOffset {
  dr: number;
  dc: number;
  steps: number;
}

/**
 * Checks whether translating `block` by `(dr, dc)` stays in-bounds and clear of
 * obstacles, the hole, the ball, and all other blocks.
 */
export function canPlaceBlockAtOffset(
  level: Pick<LevelDefinition, 'rows' | 'cols' | 'obstacles' | 'hole'>,
  ballPos: Coord,
  otherBlocked: Set<string>,
  block: PolyominoBlock,
  dr: number,
  dc: number
): boolean {
  for (const c of block.cells) {
    const nr = c.row + dr;
    const nc = c.col + dc;
    if (nr < 0 || nr >= level.rows || nc < 0 || nc >= level.cols) return false;
    if (nr === level.hole.row && nc === level.hole.col) return false;
    if (nr === ballPos.row && nc === ballPos.col) return false;
    if (otherBlocked.has(`${nr},${nc}`)) return false;
  }
  return true;
}

/**
 * Computes every rigid-body translation offset `(dr, dc)` reachable by `blockId`
 * through continuous 1-cell orthogonal slides without passing through walls,
 * other blocks, the ball, or the hole.
 * Includes `(0, 0)` only when `includeOrigin` is true.
 */
export function getBlockReachableOffsets(
  level: Pick<LevelDefinition, 'rows' | 'cols' | 'obstacles' | 'hole'>,
  ballPos: Coord,
  blocks: PolyominoBlock[],
  blockId: string,
  includeOrigin = false
): Map<string, ReachableOffset> {
  const targetBlock = blocks.find((b) => b.id === blockId);
  const result = new Map<string, ReachableOffset>();
  if (!targetBlock) return result;

  const otherBlocked = buildObstacleSet(level);
  for (const b of blocks) {
    if (b.id === blockId) continue;
    for (const c of b.cells) {
      otherBlocked.add(coordKey(c));
    }
  }

  const visited = new Map<string, ReachableOffset>();
  visited.set('0,0', { dr: 0, dc: 0, steps: 0 });
  const queue: ReachableOffset[] = [{ dr: 0, dc: 0, steps: 0 }];
  let head = 0;

  while (head < queue.length) {
    const curr = queue[head++];
    for (const d of DIRS) {
      const ndr = curr.dr + d.row;
      const ndc = curr.dc + d.col;
      const key = `${ndr},${ndc}`;
      if (visited.has(key)) continue;
      if (!canPlaceBlockAtOffset(level, ballPos, otherBlocked, targetBlock, ndr, ndc)) {
        continue;
      }
      const nextOffset: ReachableOffset = { dr: ndr, dc: ndc, steps: curr.steps + 1 };
      visited.set(key, nextOffset);
      queue.push(nextOffset);
    }
  }

  if (!includeOrigin) {
    visited.delete('0,0');
  }
  return visited;
}

/**
 * Checks if a level definition has zero overlapping initial cells and valid bounds.
 */
export function validateLevelGeometry(level: LevelDefinition): string | null {
  const inBounds = (c: Coord) => c.row >= 0 && c.row < level.rows && c.col >= 0 && c.col < level.cols;
  if (!inBounds(level.hole)) return 'Hole out of bounds';
  if (!inBounds(level.initialBall)) return 'Ball out of bounds';
  if (coordsEqual(level.hole, level.initialBall)) return 'Ball starts on hole';

  const occupied = new Set<string>([coordKey(level.hole), coordKey(level.initialBall)]);

  for (const obs of level.obstacles) {
    if (!inBounds(obs)) return `Obstacle out of bounds: ${coordKey(obs)}`;
    const k = coordKey(obs);
    if (occupied.has(k)) return `Obstacle overlaps cell: ${k}`;
    occupied.add(k);
  }

  for (const block of level.blocks) {
    if (block.cells.length < 1 || block.cells.length > 4) {
      return `Block ${block.id} has invalid size ${block.cells.length}`;
    }
    const blockKeys = new Set<string>();
    for (const c of block.cells) {
      if (!inBounds(c)) return `Block ${block.id} out of bounds: ${coordKey(c)}`;
      const k = coordKey(c);
      if (occupied.has(k)) return `Block ${block.id} overlaps cell: ${k}`;
      occupied.add(k);
      blockKeys.add(k);
    }
    // Verify 4-connectivity of polyomino cells
    const seen = new Set<string>([coordKey(block.cells[0])]);
    const q: Coord[] = [block.cells[0]];
    while (q.length > 0) {
      const curr = q.shift()!;
      for (const d of DIRS) {
        const nk = `${curr.row + d.row},${curr.col + d.col}`;
        if (blockKeys.has(nk) && !seen.has(nk)) {
          seen.add(nk);
          q.push({ row: curr.row + d.row, col: curr.col + d.col });
        }
      }
    }
    if (seen.size !== block.cells.length) {
      return `Block ${block.id} is not orthogonally connected`;
    }
  }

  return null;
}

/**
 * Exact BFS solver returning the minimum number of moves required to put the ball
 * into the hole (where 1 move = either moving the ball to any connected cell OR
 * sliding 1 polyomino block to any reachable translation offset).
 * Returns `null` if unsolvable within `maxStates`.
 */
export function solveLevelMinMoves(
  level: Pick<LevelDefinition, 'rows' | 'cols' | 'obstacles' | 'hole' | 'initialBall' | 'blocks'>,
  maxStates = 35000
): number | null {
  interface SolverState {
    ball: Coord;
    offsets: Array<{ dr: number; dc: number }>;
    moves: number;
  }

  const holeKey = coordKey(level.hole);
  const initialOffsets = level.blocks.map(() => ({ dr: 0, dc: 0 }));

  const serialize = (ball: Coord, offsets: Array<{ dr: number; dc: number }>) => {
    let s = `${ball.row},${ball.col}|`;
    for (let i = 0; i < offsets.length; i++) {
      s += `${offsets[i].dr},${offsets[i].dc};`;
    }
    return s;
  };

  const materializeBlocks = (offsets: Array<{ dr: number; dc: number }>): PolyominoBlock[] =>
    level.blocks.map((b, idx) => translateBlock(b, offsets[idx].dr, offsets[idx].dc));

  const visited = new Set<string>();
  const startKey = serialize(level.initialBall, initialOffsets);
  visited.add(startKey);

  const queue: SolverState[] = [{ ball: level.initialBall, offsets: initialOffsets, moves: 0 }];
  let head = 0;

  while (head < queue.length && visited.size < maxStates) {
    const curr = queue[head++];
    const blocksNow = materializeBlocks(curr.offsets);

    // 1. Check ball moves first (immediate win if hole is reachable!)
    const ballReach = getBallReachablePaths(level, curr.ball, blocksNow);
    if (ballReach.has(holeKey)) {
      return curr.moves + 1;
    }

    // Also explore relocating the ball (needed when ball blocks a corridor for a piece!)
    for (const [k] of ballReach) {
      const [rStr, cStr] = k.split(',');
      const nextBall = { row: Number(rStr), col: Number(cStr) };
      const stateKey = serialize(nextBall, curr.offsets);
      if (!visited.has(stateKey)) {
        visited.add(stateKey);
        queue.push({ ball: nextBall, offsets: curr.offsets, moves: curr.moves + 1 });
      }
    }

    // 2. Explore sliding each polyomino block to every reachable translation
    for (let i = 0; i < blocksNow.length; i++) {
      const reachOffsets = getBlockReachableOffsets(level, curr.ball, blocksNow, blocksNow[i].id);
      for (const offset of reachOffsets.values()) {
        const nextOffsets = curr.offsets.map((o, idx) =>
          idx === i ? { dr: o.dr + offset.dr, dc: o.dc + offset.dc } : o
        );
        const stateKey = serialize(curr.ball, nextOffsets);
        if (!visited.has(stateKey)) {
          visited.add(stateKey);
          queue.push({ ball: curr.ball, offsets: nextOffsets, moves: curr.moves + 1 });
        }
      }
    }
  }

  return null;
}

/**
 * Computes normalized score awarded for completing a Motion level (max 100 per run):
 * - Easy:   up to 5 pts (4 base + 1 optimal par bonus)
 * - Medium: up to 7 pts (5 base + 2 optimal par bonus)
 * - Hard:   up to 8 pts (6 base + 2 optimal par bonus)
 * Completing ~14–15 adaptive levels at optimal par yields 100 / 100.
 */
export function calculateLevelScore(
  levelNumber: number,
  movesTaken: number,
  parMoves: number,
  tier?: 'Easy' | 'Medium' | 'Hard'
): { points: number; isOptimal: boolean } {
  const isOptimal = movesTaken <= parMoves;
  const extraMoves = Math.max(0, movesTaken - parMoves);
  const resolvedTier: 'Easy' | 'Medium' | 'Hard' =
    tier ?? (levelNumber <= 5 ? 'Easy' : levelNumber <= 10 ? 'Medium' : 'Hard');

  if (resolvedTier === 'Easy') {
    const points = isOptimal ? 5 : Math.max(2, 4 - Math.floor(extraMoves / 2));
    return { points, isOptimal };
  }

  if (resolvedTier === 'Medium') {
    const points = isOptimal ? 7 : Math.max(3, 5 - Math.floor(extraMoves / 2));
    return { points, isOptimal };
  }

  const points = isOptimal ? 8 : Math.max(4, 6 - Math.floor(extraMoves / 2));
  return { points, isOptimal };
}
