import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  BlockColor,
  Coord,
  LevelDefinition,
  PolyominoBlock,
  SelectedPiece,
} from '../../types/game';
import {
  coordKey,
  coordsEqual,
  DIRS,
  getBallReachablePaths,
  getBlockReachableOffsets,
  type ReachableOffset,
} from '../../engine/gameAdapters';

interface PuzzleBoardProps {
  level: LevelDefinition;
  ballPos: Coord;
  blocks: PolyominoBlock[];
  selectedPiece: SelectedPiece;
  selectedAnchorCell: Coord | null;
  ballDisplayPos: Coord;
  isAnimatingBall: boolean;
  disabled: boolean;
  onSelectPiece: (piece: SelectedPiece, anchorCell?: Coord | null) => void;
  onCommitBallMove: (target: Coord, path: Coord[]) => void;
  onCommitBlockMove: (blockId: string, dr: number, dc: number) => void;
}

const BLOCK_PALETTE: Record<
  BlockColor,
  { fill: string; border: string; ghost: string; ring: string }
> = {
  blue: {
    fill: '#42A5F5',
    border: '#1E88E5',
    ghost: 'rgba(66, 165, 245, 0.32)',
    ring: '#1A73E8',
  },
  emerald: {
    fill: '#34A853',
    border: '#1E8E3E',
    ghost: 'rgba(52, 168, 83, 0.30)',
    ring: '#137333',
  },
  coral: {
    fill: '#EA4335',
    border: '#D93025',
    ghost: 'rgba(234, 67, 53, 0.28)',
    ring: '#C5221F',
  },
  amber: {
    fill: '#F9AB00',
    border: '#E37400',
    ghost: 'rgba(249, 171, 0, 0.32)',
    ring: '#B06000',
  },
  violet: {
    fill: '#9334E6',
    border: '#7627BB',
    ghost: 'rgba(147, 52, 230, 0.28)',
    ring: '#681DA8',
  },
  teal: {
    fill: '#12B5CB',
    border: '#007B83',
    ghost: 'rgba(18, 181, 203, 0.30)',
    ring: '#007B83',
  },
};

interface ActiveBlockDrag {
  type: 'BLOCK';
  blockId: string;
  anchorCell: Coord;
  startX: number;
  startY: number;
  hasDragged: boolean;
  snapped: { dr: number; dc: number };
  nudgeX: number;
  nudgeY: number;
  reachable: Map<string, ReachableOffset>;
}

interface ActiveBallDrag {
  type: 'BALL';
  startX: number;
  startY: number;
  hasDragged: boolean;
  hoveredTarget: Coord | null;
  pixelX: number;
  pixelY: number;
  reachable: Map<string, Coord[]>;
}

type DragSession = ActiveBlockDrag | ActiveBallDrag;

function computeCellSize(rows: number, cols: number, viewportW: number, viewportH: number): number {
  const gap = 6;
  const boardPad = 24;
  // Reserve clean room for TopHud (~65px), Level header (~68px), Controls/hint (~92px), breathing space
  const availW = Math.max(260, Math.min(viewportW - 32, 620)) - boardPad;
  const availH = Math.max(260, viewportH - 270) - boardPad;

  const maxByW = Math.floor((availW - (cols - 1) * gap) / cols);
  const maxByH = Math.floor((availH - (rows - 1) * gap) / rows);

  const idealMax = Math.max(rows, cols) <= 5 ? 70 : Math.max(rows, cols) === 6 ? 60 : 54;
  return Math.max(40, Math.min(idealMax, maxByW, maxByH));
}

export const PuzzleBoard: React.FC<PuzzleBoardProps> = ({
  level,
  ballPos,
  blocks,
  selectedPiece,
  selectedAnchorCell,
  ballDisplayPos,
  isAnimatingBall,
  disabled,
  onSelectPiece,
  onCommitBallMove,
  onCommitBlockMove,
}) => {
  const boardGridRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const [drag, setDrag] = useState<DragSession | null>(null);
  const [hoverCell, setHoverCell] = useState<Coord | null>(null);

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Reset hover/drag cleanly when level changes
  useEffect(() => {
    setDrag(null);
    setHoverCell(null);
  }, [level.id]);

  const gap = 6;
  const cellSize = useMemo(
    () => computeCellSize(level.rows, level.cols, viewport.w, viewport.h),
    [level.rows, level.cols, viewport.w, viewport.h]
  );
  const step = cellSize + gap;
  const gridWidth = level.cols * cellSize + (level.cols - 1) * gap;
  const gridHeight = level.rows * cellSize + (level.rows - 1) * gap;

  const obstacleSet = useMemo(() => {
    const s = new Set<string>();
    for (const o of level.obstacles) s.add(coordKey(o));
    return s;
  }, [level.obstacles]);

  // Reachable targets when BALL is selected (or dragged)
  const ballReachable = useMemo(() => {
    if (selectedPiece === 'BALL' || drag?.type === 'BALL') {
      return getBallReachablePaths(level, ballPos, blocks);
    }
    return new Map<string, Coord[]>();
  }, [level, ballPos, blocks, selectedPiece, drag?.type]);

  // Reachable offsets when a BLOCK is selected
  const selectedBlock = useMemo(
    () => (selectedPiece && selectedPiece !== 'BALL' ? blocks.find((b) => b.id === selectedPiece) ?? null : null),
    [blocks, selectedPiece]
  );

  const selectedBlockOffsets = useMemo(() => {
    if (!selectedBlock) return new Map<string, ReachableOffset>();
    return getBlockReachableOffsets(level, ballPos, blocks, selectedBlock.id, false);
  }, [level, ballPos, blocks, selectedBlock]);

  // Anchor cell used for click-to-move destination highlights on a selected block
  const effectiveAnchor = useMemo(() => {
    if (!selectedBlock) return null;
    if (
      selectedAnchorCell &&
      selectedBlock.cells.some((c) => coordsEqual(c, selectedAnchorCell))
    ) {
      return selectedAnchorCell;
    }
    return selectedBlock.cells[0];
  }, [selectedBlock, selectedAnchorCell]);

  // Map highlighted grid cell key -> offset `(dr, dc)` for clicking a valid block destination
  const blockTargetCellToOffset = useMemo(() => {
    const map = new Map<string, ReachableOffset>();
    if (!selectedBlock || !effectiveAnchor) return map;
    for (const offset of selectedBlockOffsets.values()) {
      const destRow = effectiveAnchor.row + offset.dr;
      const destCol = effectiveAnchor.col + offset.dc;
      map.set(`${destRow},${destCol}`, offset);
    }
    return map;
  }, [selectedBlock, effectiveAnchor, selectedBlockOffsets]);

  // Preview ghost offset when hovering a valid destination cell for a selected block
  const hoverBlockOffset: ReachableOffset | null = useMemo(() => {
    if (drag || !selectedBlock || !hoverCell) return null;
    return blockTargetCellToOffset.get(coordKey(hoverCell)) ?? null;
  }, [drag, selectedBlock, hoverCell, blockTargetCellToOffset]);

  // Preview dotted path when ball is selected and user hovers (or drags to) a reachable cell
  const previewBallPath: Coord[] = useMemo(() => {
    if (drag?.type === 'BALL' && drag.hoveredTarget) {
      return drag.reachable.get(coordKey(drag.hoveredTarget)) ?? [];
    }
    if (!drag && selectedPiece === 'BALL' && hoverCell) {
      return ballReachable.get(coordKey(hoverCell)) ?? [];
    }
    return [];
  }, [drag, selectedPiece, hoverCell, ballReachable]);

  const holeIsReachableByBall =
    (selectedPiece === 'BALL' || drag?.type === 'BALL') &&
    ballReachable.has(coordKey(level.hole));

  // ---------- BLOCK POINTER HANDLERS ----------
  const handleBlockPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    block: PolyominoBlock,
    cell: Coord
  ) => {
    if (disabled || isAnimatingBall) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);

    const reachable = getBlockReachableOffsets(level, ballPos, blocks, block.id, true);
    setDrag({
      type: 'BLOCK',
      blockId: block.id,
      anchorCell: cell,
      startX: e.clientX,
      startY: e.clientY,
      hasDragged: false,
      snapped: { dr: 0, dc: 0 },
      nudgeX: 0,
      nudgeY: 0,
      reachable,
    });
  };

  const handleBlockPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag || drag.type !== 'BLOCK') return;
    e.stopPropagation();

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const dist = Math.hypot(dx, dy);
    const hasDragged = drag.hasDragged || dist > 6;
    if (!hasDragged) return;

    const floatDr = dy / step;
    const floatDc = dx / step;

    // Greedy continuous walk along reachable 4-neighbor offsets from current snapped offset
    // Ensures blocks glide smoothly around corners and NEVER teleport through walls!
    let currDr = drag.snapped.dr;
    let currDc = drag.snapped.dc;

    for (let iter = 0; iter < 16; iter++) {
      let bestDr = currDr;
      let bestDc = currDc;
      let bestDistSq = (currDr - floatDr) ** 2 + (currDc - floatDc) ** 2;

      for (const d of DIRS) {
        const nr = currDr + d.row;
        const nc = currDc + d.col;
        if (!drag.reachable.has(`${nr},${nc}`)) continue;
        const dSq = (nr - floatDr) ** 2 + (nc - floatDc) ** 2;
        if (dSq + 0.001 < bestDistSq) {
          bestDistSq = dSq;
          bestDr = nr;
          bestDc = nc;
        }
      }

      if (bestDr === currDr && bestDc === currDc) break;
      currDr = bestDr;
      currDc = bestDc;
    }

    // Subtle tactile rubber-band nudge toward pointer (clamped to +-7px)
    const rawRemX = dx - currDc * step;
    const rawRemY = dy - currDr * step;
    const clamp = (v: number, lim: number) => Math.max(-lim, Math.min(lim, v));

    setDrag({
      ...drag,
      hasDragged: true,
      snapped: { dr: currDr, dc: currDc },
      nudgeX: clamp(rawRemX * 0.22, 7),
      nudgeY: clamp(rawRemY * 0.22, 7),
    });
  };

  const handleBlockPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag || drag.type !== 'BLOCK') return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const finished = drag;
    setDrag(null);

    if (finished.hasDragged && (finished.snapped.dr !== 0 || finished.snapped.dc !== 0)) {
      onCommitBlockMove(finished.blockId, finished.snapped.dr, finished.snapped.dc);
      return;
    }

    // Click-to-select toggle (or re-anchor if clicking a different square of the same block)
    if (
      selectedPiece === finished.blockId &&
      effectiveAnchor &&
      coordsEqual(effectiveAnchor, finished.anchorCell)
    ) {
      onSelectPiece(null, null);
    } else {
      onSelectPiece(finished.blockId, finished.anchorCell);
    }
  };

  // ---------- BALL POINTER HANDLERS ----------
  const handleBallPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || isAnimatingBall) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);

    const reachable = getBallReachablePaths(level, ballPos, blocks);
    setDrag({
      type: 'BALL',
      startX: e.clientX,
      startY: e.clientY,
      hasDragged: false,
      hoveredTarget: null,
      pixelX: 0,
      pixelY: 0,
      reachable,
    });
  };

  const handleBallPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag || drag.type !== 'BALL') return;
    e.stopPropagation();

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const hasDragged = drag.hasDragged || Math.hypot(dx, dy) > 6;
    if (!hasDragged) return;

    let hoveredTarget: Coord | null = null;
    const rect = boardGridRef.current?.getBoundingClientRect();
    if (rect) {
      const relX = e.clientX - rect.left;
      const relY = e.clientY - rect.top;
      const col = Math.floor(relX / step);
      const row = Math.floor(relY / step);
      if (row >= 0 && row < level.rows && col >= 0 && col < level.cols) {
        const k = `${row},${col}`;
        if (drag.reachable.has(k)) {
          hoveredTarget = { row, col };
        }
      }
    }

    setDrag({
      ...drag,
      hasDragged: true,
      hoveredTarget,
      pixelX: dx,
      pixelY: dy,
    });
  };

  const handleBallPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag || drag.type !== 'BALL') return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const finished = drag;
    setDrag(null);

    if (finished.hasDragged && finished.hoveredTarget) {
      const path = finished.reachable.get(coordKey(finished.hoveredTarget));
      if (path && path.length > 0) {
        onCommitBallMove(finished.hoveredTarget, path);
        return;
      }
    }

    if (!finished.hasDragged) {
      onSelectPiece(selectedPiece === 'BALL' ? null : 'BALL', null);
    }
  };

  // ---------- EMPTY CELL / HOLE CLICK HANDLER ----------
  const handleCellClick = (row: number, col: number) => {
    if (disabled || isAnimatingBall || drag) return;
    const key = `${row},${col}`;

    if (selectedPiece === 'BALL') {
      const path = ballReachable.get(key);
      if (path && path.length > 0) {
        onCommitBallMove({ row, col }, path);
        return;
      }
      onSelectPiece(null, null);
      return;
    }

    if (selectedBlock) {
      const offset = blockTargetCellToOffset.get(key);
      if (offset) {
        onCommitBlockMove(selectedBlock.id, offset.dr, offset.dc);
        return;
      }
      onSelectPiece(null, null);
    }
  };

  // Helper to render a seamless fused polyomino shape (used for live blocks AND ghost previews)
  const renderFusedPolyomino = (
    pieceCells: Coord[],
    color: BlockColor,
    options: {
      isGhost?: boolean;
      isSelected?: boolean;
      isDragging?: boolean;
      translateX: number;
      translateY: number;
      onCellPointerDown?: (e: React.PointerEvent<HTMLDivElement>, cell: Coord) => void;
      onPointerMove?: (e: React.PointerEvent<HTMLDivElement>) => void;
      onPointerUp?: (e: React.PointerEvent<HTMLDivElement>) => void;
      anchorCell?: Coord | null;
    }
  ) => {
    const palette = BLOCK_PALETTE[color];
    const cellSet = new Set(pieceCells.map(coordKey));
    const outerRadius = Math.max(8, Math.round(cellSize * 0.16));

    return (
      <div
        className={`absolute inset-0 pointer-events-none ${
          options.isDragging ? 'z-30' : options.isGhost ? 'z-10' : options.isSelected ? 'z-20' : 'z-10'
        }`}
        style={{
          transform: `translate3d(${options.translateX}px, ${options.translateY}px, 0)`,
          transition: options.isDragging
            ? 'none'
            : 'transform 160ms cubic-bezier(0.2, 0, 0, 1)',
          willChange: 'transform',
        }}
      >
        {pieceCells.map((cell) => {
          const hasTop = cellSet.has(`${cell.row - 1},${cell.col}`);
          const hasBottom = cellSet.has(`${cell.row + 1},${cell.col}`);
          const hasLeft = cellSet.has(`${cell.row},${cell.col - 1}`);
          const hasRight = cellSet.has(`${cell.row},${cell.col + 1}`);
          const hasBottomRight = cellSet.has(`${cell.row + 1},${cell.col + 1}`);

          const x = cell.col * step;
          const y = cell.row * step;

          const rTL = !hasTop && !hasLeft ? outerRadius : 0;
          const rTR = !hasTop && !hasRight ? outerRadius : 0;
          const rBR = !hasBottom && !hasRight ? outerRadius : 0;
          const rBL = !hasBottom && !hasLeft ? outerRadius : 0;

          const isAnchor = Boolean(options.anchorCell && coordsEqual(options.anchorCell, cell));

          return (
            <React.Fragment key={coordKey(cell)}>
              {/* Main square body */}
              <div
                onPointerDown={
                  options.onCellPointerDown
                    ? (e) => options.onCellPointerDown!(e, cell)
                    : undefined
                }
                onPointerMove={options.onPointerMove}
                onPointerUp={options.onPointerUp}
                onPointerCancel={options.onPointerUp}
                className={
                  options.isGhost
                    ? 'absolute pointer-events-none'
                    : 'absolute pointer-events-auto touch-none cursor-grab active:cursor-grabbing select-none'
                }
                style={{
                  left: x,
                  top: y,
                  width: cellSize,
                  height: cellSize,
                  backgroundColor: options.isGhost ? palette.ghost : palette.fill,
                  borderRadius: `${rTL}px ${rTR}px ${rBR}px ${rBL}px`,
                  boxShadow: options.isGhost
                    ? `inset 0 0 0 2px ${palette.border}`
                    : options.isDragging
                      ? `0 10px 22px rgba(32,33,36,0.22), inset 0 1px 0 rgba(255,255,255,0.28)`
                      : options.isSelected
                        ? `0 4px 12px rgba(32,33,36,0.16), inset 0 1px 0 rgba(255,255,255,0.32)`
                        : `0 2px 4px rgba(32,33,36,0.12), inset 0 1px 0 rgba(255,255,255,0.22)`,
                  outline:
                    !options.isGhost && options.isSelected
                      ? `2.5px solid #202124`
                      : 'none',
                  outlineOffset: '-2px',
                }}
              >
                {/* Subtle tactile anchor dot when selected so players clearly know which square maps to targets */}
                {!options.isGhost && options.isSelected && isAnchor && pieceCells.length > 1 && (
                  <span
                    className="absolute inset-0 m-auto w-2.5 h-2.5 rounded-full bg-white/85 shadow-sm pointer-events-none"
                    aria-hidden="true"
                  />
                )}
              </div>

              {/* Seamless right bridge across grid gap */}
              {hasRight && (
                <div
                  className="absolute pointer-events-none"
                  style={{
                    left: x + cellSize - 1,
                    top: y,
                    width: gap + 2,
                    height: cellSize,
                    backgroundColor: options.isGhost ? palette.ghost : palette.fill,
                  }}
                />
              )}

              {/* Seamless bottom bridge across grid gap */}
              {hasBottom && (
                <div
                  className="absolute pointer-events-none"
                  style={{
                    left: x,
                    top: y + cellSize - 1,
                    width: cellSize,
                    height: gap + 2,
                    backgroundColor: options.isGhost ? palette.ghost : palette.fill,
                  }}
                />
              )}

              {/* Center junction filler for 2x2 solid squares */}
              {hasRight && hasBottom && hasBottomRight && (
                <div
                  className="absolute pointer-events-none"
                  style={{
                    left: x + cellSize - 1,
                    top: y + cellSize - 1,
                    width: gap + 2,
                    height: gap + 2,
                    backgroundColor: options.isGhost ? palette.ghost : palette.fill,
                  }}
                />
              )}
            </React.Fragment>
          );
        })}
      </div>
    );
  };

  // Visual ball position (either during drag or during smooth path glide)
  const ballBaseX = ballDisplayPos.col * step;
  const ballBaseY = ballDisplayPos.row * step;
  const isBallDragging = drag?.type === 'BALL' && drag.hasDragged;
  const ballRenderX = isBallDragging ? ballPos.col * step + drag.pixelX : ballBaseX;
  const ballRenderY = isBallDragging ? ballPos.row * step + drag.pixelY : ballBaseY;
  const ballDiameter = Math.round(cellSize * 0.56);
  const holeDiameter = Math.round(cellSize * 0.46);
  const cellRadius = Math.max(8, Math.round(cellSize * 0.16));

  return (
    <div
      className="inline-block rounded-2xl bg-[#E5E7EB] p-3 shadow-[0_1px_2px_rgba(60,64,67,0.08),0_10px_26px_rgba(60,64,67,0.08)] border border-[#DADCE0]/90 select-none"
      onMouseLeave={() => setHoverCell(null)}
    >
      <div
        ref={boardGridRef}
        className="relative"
        style={{ width: gridWidth, height: gridHeight }}
      >
        {/* 1. Base Grid Cells (empty dashed tiles, fixed X walls, target hole, reachable indicators) */}
        {Array.from({ length: level.rows }).map((_, r) =>
          Array.from({ length: level.cols }).map((__, c) => {
            const key = `${r},${c}`;
            const isObstacle = obstacleSet.has(key);
            const isHole = level.hole.row === r && level.hole.col === c;
            const isBallStartCell = ballPos.row === r && ballPos.col === c;
            const isBallTarget =
              (selectedPiece === 'BALL' || drag?.type === 'BALL') && ballReachable.has(key);
            const isBlockTarget = !drag && selectedBlock !== null && blockTargetCellToOffset.has(key);
            const isClickableTarget = isBallTarget || isBlockTarget;

            const isPathNode = previewBallPath.some((p) => p.row === r && p.col === c);

            return (
              <div
                key={key}
                onClick={() => handleCellClick(r, c)}
                onMouseEnter={() => setHoverCell({ row: r, col: c })}
                className={`absolute flex items-center justify-center transition-colors duration-150 ${
                  isClickableTarget ? 'cursor-pointer' : ''
                }`}
                style={{
                  left: c * step,
                  top: r * step,
                  width: cellSize,
                  height: cellSize,
                  borderRadius: cellRadius,
                  backgroundColor: isObstacle
                    ? '#5F6368'
                    : isHole
                      ? '#7E8794'
                      : isBallStartCell && !isBallDragging
                        ? '#7E8794'
                        : isBallTarget
                          ? isPathNode
                            ? '#E8F0FE'
                            : '#F1F6FE'
                          : isBlockTarget
                            ? '#F1F6FE'
                            : '#F1F3F4',
                  border: isObstacle
                    ? '1px solid #52565B'
                    : isHole
                      ? holeIsReachableByBall
                        ? '2.5px solid #34A853'
                        : '1px solid #6E7785'
                      : isBallStartCell && !isBallDragging
                        ? '1px solid #6E7785'
                        : isClickableTarget
                          ? '1.5px dashed #1A73E8'
                          : '1.5px dashed #C7CCD1',
                }}
              >
                {/* Fixed X Barrier */}
                {isObstacle && (
                  <svg
                    style={{ width: cellSize * 0.5, height: cellSize * 0.5 }}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    aria-label="Immovable obstacle"
                  >
                    <line x1="5.5" y1="5.5" x2="18.5" y2="18.5" />
                    <line x1="18.5" y1="5.5" x2="5.5" y2="18.5" />
                  </svg>
                )}

                {/* Black Target Hole */}
                {isHole && (
                  <div className="relative flex items-center justify-center">
                    <div
                      className="rounded-full bg-[#111827] shadow-[inset_0_2px_6px_rgba(0,0,0,0.85)]"
                      style={{ width: holeDiameter, height: holeDiameter }}
                    />
                    {holeIsReachableByBall && (
                      <div
                        className="absolute rounded-full border-2 border-[#34A853] pointer-events-none"
                        style={{
                          width: holeDiameter + 10,
                          height: holeDiameter + 10,
                        }}
                      />
                    )}
                  </div>
                )}

                {/* Clean subtle destination indicator dot for reachable cells */}
                {!isObstacle && !isHole && isClickableTarget && (
                  <span
                    className={`rounded-full pointer-events-none transition-transform duration-150 ${
                      isPathNode
                        ? 'w-3 h-3 bg-[#1A73E8]'
                        : isBallTarget
                          ? 'w-2 h-2 bg-[#1A73E8]/55'
                          : 'w-2.5 h-2.5 bg-[#1A73E8]/55'
                    }`}
                  />
                )}
              </div>
            );
          })
        )}

        {/* 2. Ghost Preview for Selected Block (on hover) OR Dragging Block (landing snap preview) */}
        {selectedBlock &&
          hoverBlockOffset &&
          renderFusedPolyomino(selectedBlock.cells, selectedBlock.color, {
            isGhost: true,
            translateX: hoverBlockOffset.dc * step,
            translateY: hoverBlockOffset.dr * step,
          })}

        {drag?.type === 'BLOCK' &&
          drag.hasDragged &&
          (drag.snapped.dr !== 0 || drag.snapped.dc !== 0) &&
          (() => {
            const draggedBlock = blocks.find((b) => b.id === drag.blockId);
            if (!draggedBlock) return null;
            return renderFusedPolyomino(draggedBlock.cells, draggedBlock.color, {
              isGhost: true,
              translateX: drag.snapped.dc * step,
              translateY: drag.snapped.dr * step,
            });
          })()}

        {/* 3. Movable Fused Polyomino Blocks */}
        {blocks.map((block) => {
          const isThisDragging = drag?.type === 'BLOCK' && drag.blockId === block.id && drag.hasDragged;
          const isThisSelected = selectedPiece === block.id;
          const tx = isThisDragging ? drag.snapped.dc * step + drag.nudgeX : 0;
          const ty = isThisDragging ? drag.snapped.dr * step + drag.nudgeY : 0;

          return (
            <React.Fragment key={block.id}>
              {renderFusedPolyomino(block.cells, block.color, {
                isSelected: isThisSelected,
                isDragging: isThisDragging,
                translateX: tx,
                translateY: ty,
                anchorCell: isThisSelected ? effectiveAnchor : null,
                onCellPointerDown: (e, cell) => handleBlockPointerDown(e, block, cell),
                onPointerMove: handleBlockPointerMove,
                onPointerUp: handleBlockPointerUp,
              })}
            </React.Fragment>
          );
        })}

        {/* 4. Ball Snap Destination Preview while Dragging Ball */}
        {isBallDragging && drag.hoveredTarget && (
          <div
            className="absolute z-20 pointer-events-none flex items-center justify-center"
            style={{
              left: drag.hoveredTarget.col * step,
              top: drag.hoveredTarget.row * step,
              width: cellSize,
              height: cellSize,
            }}
          >
            <div
              className="rounded-full border-2 border-[#F9AB00] bg-[#FBBC04]/30"
              style={{ width: ballDiameter, height: ballDiameter }}
            />
          </div>
        )}

        {/* 5. Interactive Yellow Ball */}
        <div
          onPointerDown={handleBallPointerDown}
          onPointerMove={handleBallPointerMove}
          onPointerUp={handleBallPointerUp}
          onPointerCancel={handleBallPointerUp}
          role="button"
          tabIndex={0}
          aria-label="Yellow ball. Click to select or drag to move along a clear path."
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelectPiece(selectedPiece === 'BALL' ? null : 'BALL', null);
            }
          }}
          className={`absolute touch-none flex items-center justify-center cursor-grab active:cursor-grabbing focus-visible:outline-none ${
            isBallDragging ? 'z-40' : 'z-25'
          }`}
          style={{
            width: cellSize,
            height: cellSize,
            transform: `translate3d(${ballRenderX}px, ${ballRenderY}px, 0)`,
            transition: isBallDragging
              ? 'none'
              : isAnimatingBall
                ? 'transform 65ms linear'
                : 'transform 160ms cubic-bezier(0.2, 0, 0, 1)',
            willChange: 'transform',
          }}
        >
          <div
            className="rounded-full transition-transform duration-150"
            style={{
              width: ballDiameter,
              height: ballDiameter,
              background: 'radial-gradient(circle at 35% 32%, #FFE169 0%, #FBBC04 58%, #E39D00 100%)',
              boxShadow: isBallDragging
                ? '0 10px 22px rgba(32,33,36,0.28), 0 0 0 3px rgba(255,255,255,0.9)'
                : selectedPiece === 'BALL'
                  ? '0 4px 12px rgba(26,115,232,0.35), 0 0 0 3px #1A73E8'
                  : '0 2px 6px rgba(32,33,36,0.28), inset 0 1px 1px rgba(255,255,255,0.45)',
              transform: isBallDragging
                ? 'scale(1.12)'
                : selectedPiece === 'BALL'
                  ? 'scale(1.06)'
                  : 'scale(1)',
            }}
          />
        </div>
      </div>
    </div>
  );
};
