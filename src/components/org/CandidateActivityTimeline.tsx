import React, { useMemo, useState } from 'react';
import { Activity } from 'lucide-react';
import type {
  GameId,
  OrgMemberRunDetail,
  OwnerActivityPoint,
  ThemeMode,
} from '../../types/platform';
import { GAME_DOMAIN_META as GAME_META } from '../../data/gameCatalog';
import { ActivityAreaChart } from '../owner/ActivityAreaChart';

type TimelineRange = '7d' | '30d' | '90d' | 'all';

interface CandidateActivityTimelineProps {
  runs: OrgMemberRunDetail[];
  selectedGame: GameId | 'all';
  theme: ThemeMode;
}

function formatTimeOfDay(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

/**
 * Candidate-level Submission Activity Timeline mirroring the Organization Activity
 * area chart, with a point-anchored popover listing every game submitted on the
 * hovered day alongside its exact timestamp and score.
 */
export const CandidateActivityTimeline: React.FC<CandidateActivityTimelineProps> = ({
  runs,
  selectedGame,
  theme,
}) => {
  const [range, setRange] = useState<TimelineRange>('30d');

  const scopedRuns = useMemo(
    () => (selectedGame === 'all' ? runs : runs.filter((r) => r.gameId === selectedGame)),
    [runs, selectedGame]
  );

  const { points, runsByDate, totalInWindow, activeDays, peakInDay } = useMemo(() => {
    const now = new Date();
    let daySpan = range === '7d' ? 7 : range === '30d' ? 30 : range === '90d' ? 90 : 30;

    if (range === 'all' && scopedRuns.length > 0) {
      let minMs = now.getTime();
      for (const r of scopedRuns) {
        const ms = Date.parse(r.completedAt);
        if (!Number.isNaN(ms) && ms < minMs) minMs = ms;
      }
      const diffDays = Math.ceil((now.getTime() - minMs) / (24 * 60 * 60 * 1000)) + 1;
      daySpan = Math.max(14, Math.min(180, diffDays));
    }

    const startDate = new Date(now);
    startDate.setUTCHours(0, 0, 0, 0);
    startDate.setUTCDate(startDate.getUTCDate() - (daySpan - 1));
    const startKey = startDate.toISOString().slice(0, 10);

    const byDate = new Map<string, OrgMemberRunDetail[]>();
    let inWindow = 0;

    for (const run of scopedRuns) {
      const dayKey = run.completedAt.slice(0, 10);
      if (dayKey < startKey) continue;
      inWindow += 1;
      const list = byDate.get(dayKey);
      if (list) list.push(run);
      else byDate.set(dayKey, [run]);
    }

    // Sort each day's submissions chronologically (earliest -> latest within that day)
    for (const list of byDate.values()) {
      list.sort((a, b) => a.completedAt.localeCompare(b.completedAt));
    }

    const monthNames = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];

    const series: OwnerActivityPoint[] = [];
    let daysWithActivity = 0;
    let maxPerDay = 0;

    for (let i = 0; i < daySpan; i++) {
      const dt = new Date(startDate);
      dt.setUTCDate(startDate.getUTCDate() + i);
      const key = dt.toISOString().slice(0, 10);
      const dayRuns = byDate.get(key) ?? [];
      if (dayRuns.length > 0) daysWithActivity += 1;
      if (dayRuns.length > maxPerDay) maxPerDay = dayRuns.length;

      series.push({
        date: key,
        label: `${monthNames[dt.getUTCMonth()]} ${dt.getUTCDate()}`,
        runs: dayRuns.length,
      });
    }

    return {
      points: series,
      runsByDate: byDate,
      totalInWindow: inWindow,
      activeDays: daysWithActivity,
      peakInDay: maxPerDay,
    };
  }, [scopedRuns, range]);

  return (
    <section className="rounded-[26px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#6B7280] dark:text-[#9AA0A6]">
            <Activity className="w-3.5 h-3.5 text-[#10B981]" />
            <span>
              Submission Activity Timeline
              {selectedGame !== 'all' ? ` · ${GAME_META[selectedGame].title}` : ''}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-baseline gap-2.5">
            <span className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-[#111315] dark:text-white">
              {totalInWindow}
            </span>
            <span className="text-xs text-[#6B7280] dark:text-[#9AA0A6]">
              {totalInWindow === 1 ? 'submission' : 'submissions'} in window
            </span>
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-[#6B7280] dark:text-[#9AA0A6]">
            {activeDays} active {activeDays === 1 ? 'day' : 'days'} · Peak {peakInDay}/day · Hover
            any day to inspect timestamps
          </div>
        </div>

        {/* Range Switcher */}
        <div className="inline-flex items-center p-1 rounded-full bg-[#F4F6F9] dark:bg-[#1A1A1A] border border-[#E8ECF2] dark:border-white/[0.08] self-start shrink-0">
          {(['7d', '30d', '90d', 'all'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wide transition-colors ${
                range === r
                  ? 'bg-gradient-to-r from-[#10B981] to-[#22C55E] text-white shadow-sm'
                  : 'text-[#6B7280] dark:text-[#9AA0A6] hover:text-[#111315] dark:hover:text-white'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      <ActivityAreaChart
        points={points}
        theme={theme}
        heightClassName="h-[190px] sm:h-[205px]"
        ariaLabel="Candidate daily submission activity timeline"
        renderTooltip={(pt) => {
          const dayRuns = runsByDate.get(pt.date) ?? [];
          if (dayRuns.length === 0) {
            return (
              <div className="px-3.5 py-2 flex items-center gap-2 text-xs whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-[#9AA0A6]" />
                <span className="font-mono text-[#6B7280] dark:text-[#9AA0A6]">{pt.label}</span>
                <span aria-hidden="true" className="text-[#DADCE0] dark:text-white/20">
                  ·
                </span>
                <span className="text-[#6B7280] dark:text-[#9AA0A6]">No submissions</span>
              </div>
            );
          }

          const visibleRuns = dayRuns.slice(0, 5);
          const extraCount = dayRuns.length - visibleRuns.length;

          return (
            <div className="px-3.5 py-2.5 min-w-[220px] max-w-[280px] space-y-2">
              <div className="flex items-center justify-between gap-3 border-b border-[#EEF2F6] dark:border-white/[0.08] pb-1.5">
                <span className="text-[11px] font-mono font-semibold text-[#111315] dark:text-white">
                  {pt.label}
                </span>
                <span className="text-[11px] font-mono font-semibold text-[#10B981] dark:text-[#34D399]">
                  {dayRuns.length} {dayRuns.length === 1 ? 'run' : 'runs'}
                </span>
              </div>

              <div className="space-y-1.5">
                {visibleRuns.map((run) => {
                  const meta = GAME_META[run.gameId];
                  return (
                    <div
                      key={run.id}
                      className="flex items-center justify-between gap-2.5 text-[11px]"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: meta?.accent ?? '#10B981' }}
                        />
                        <span className="font-medium text-[#111315] dark:text-white truncate">
                          {meta?.title ?? run.gameId}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                        <span className="font-semibold text-[#10B981] dark:text-[#34D399]">
                          {run.score}
                        </span>
                        <span className="text-[#6B7280] dark:text-[#9AA0A6]">
                          {formatTimeOfDay(run.completedAt)}
                        </span>
                      </div>
                    </div>
                  );
                })}
                {extraCount > 0 && (
                  <div className="text-[10px] font-mono text-[#6B7280] dark:text-[#9AA0A6] pt-0.5">
                    +{extraCount} more {extraCount === 1 ? 'submission' : 'submissions'}
                  </div>
                )}
              </div>
            </div>
          );
        }}
      />
    </section>
  );
};
