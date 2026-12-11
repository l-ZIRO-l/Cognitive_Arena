import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Download,
  FileJson,
  FileText,
  Filter,
  KeyRound,
  Loader2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  GameId,
  OrgAdminOverviewResponse,
  OrgMemberAnalyticsRow,
  OrgMemberRunHistoryResponse,
  ThemeMode,
} from '../../types/platform';
import { GAME_DOMAIN_META as GAME_META, GAME_ORDER } from '../../data/gameCatalog';
import { CandidateActivityTimeline } from './CandidateActivityTimeline';
import { CandidateProgressionChart } from './CandidateProgressionChart';
import { CandidateRadarChart, type RadarAxisPoint } from './CandidateRadarChart';

interface CandidateAnalyticsViewProps {
  overview: OrgAdminOverviewResponse;
  member: OrgMemberAnalyticsRow;
  history: OrgMemberRunHistoryResponse | null;
  loadingHistory: boolean;
  theme: ThemeMode;
  exportBusy: string | null;
  resettingUserId: string | null;
  onBack: () => void;
  onExport: (format: 'csv' | 'json' | 'pdf') => void;
  onResetPassword: () => void;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'No runs yet';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const CandidateAnalyticsView: React.FC<CandidateAnalyticsViewProps> = ({
  overview,
  member,
  history,
  loadingHistory,
  theme,
  exportBusy,
  resettingUserId,
  onBack,
  onExport,
  onResetPassword,
}) => {
  const [benchmarkMode, setBenchmarkMode] = useState<'cohort' | 'org'>('cohort');
  const [selectedGame, setSelectedGame] = useState<GameId | 'all'>('all');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const filterMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!filterMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (filterMenuRef.current && !filterMenuRef.current.contains(e.target as Node)) {
        setFilterMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFilterMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [filterMenuOpen]);

  const cohortLabel = member.groupName || 'Unassigned';
  const cohortGroup = useMemo(
    () => overview.groups.find((g) => g.groupName === cohortLabel) ?? null,
    [overview.groups, cohortLabel]
  );

  // Build 5-axis radar dataset (Candidate Average vs Cohort or Org Average)
  const radarAxes: RadarAxisPoint[] = useMemo(() => {
    return GAME_ORDER.map((gId) => {
      const orgGame = overview.gameBreakdown.find((g) => g.gameId === gId);
      const cohortAvg = cohortGroup?.gameAverages[gId] ?? 0;
      const orgAvg = orgGame?.avgScore ?? 0;
      const benchmarkScore =
        benchmarkMode === 'cohort' && cohortAvg > 0 ? cohortAvg : orgAvg;

      return {
        gameId: gId,
        label: GAME_META[gId].title,
        domain: GAME_META[gId].domain,
        candidateScore: member.gameStats[gId].avgScore,
        benchmarkScore,
        runsPlayed: member.gameStats[gId].runsPlayed,
        accent: GAME_META[gId].accent,
      };
    });
  }, [member, overview.gameBreakdown, cohortGroup, benchmarkMode]);

  const benchmarkOverallAvg =
    benchmarkMode === 'cohort' && cohortGroup && cohortGroup.totalRuns > 0
      ? cohortGroup.avgScore
      : overview.metrics.avgScore;

  const benchmarkDelta =
    member.runsPlayed > 0 && benchmarkOverallAvg > 0
      ? member.avgScore - benchmarkOverallAvg
      : null;

  // Identify real strongest & focus/unattempted domains
  const domainInsights = useMemo(() => {
    const played = GAME_ORDER.filter((g) => member.gameStats[g].runsPlayed > 0);
    const unattempted = GAME_ORDER.filter((g) => member.gameStats[g].runsPlayed === 0);

    if (played.length === 0) {
      return {
        strongest: null as { gameId: GameId; score: number } | null,
        focus: null as { gameId: GameId; score: number; unattempted: boolean } | null,
      };
    }

    const sorted = [...played].sort(
      (a, b) => member.gameStats[b].avgScore - member.gameStats[a].avgScore
    );
    const topGame = sorted[0];
    const lowestPlayed = sorted[sorted.length - 1];

    return {
      strongest: { gameId: topGame, score: member.gameStats[topGame].avgScore },
      focus:
        unattempted.length > 0
          ? { gameId: unattempted[0], score: 0, unattempted: true }
          : played.length > 1
          ? { gameId: lowestPlayed, score: member.gameStats[lowestPlayed].avgScore, unattempted: false }
          : null,
    };
  }, [member]);

  const runs = history?.runs ?? [];
  const filteredRuns = useMemo(
    () => (selectedGame === 'all' ? runs : runs.filter((r) => r.gameId === selectedGame)),
    [runs, selectedGame]
  );

  return (
    <div className="space-y-6">
      {/* Top Drill-Down Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#10B981] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Members</span>
          </button>

          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-2xl sm:text-[30px] font-semibold tracking-[-0.03em] text-[#111315] dark:text-white">
              {member.name}
            </h1>
            <span className="text-xs font-mono text-[#6B7280] dark:text-[#9AA0A6]">
              {member.email} · {cohortLabel} · {member.role === 'org_admin' ? 'Admin' : 'Candidate'}
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onExport('pdf')}
            disabled={exportBusy !== null}
            className="h-10 px-4 rounded-full bg-gradient-to-r from-[#10B981] to-[#22C55E] hover:brightness-105 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-[0_8px_20px_rgba(16,185,129,0.28)] whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>PDF Report</span>
          </button>

          <button
            type="button"
            onClick={() => onExport('csv')}
            disabled={exportBusy !== null}
            className="h-10 px-3.5 rounded-full border border-[#E5E8EE] dark:border-white/[0.12] bg-white dark:bg-[#242424] hover:bg-[#F4F6F9] dark:hover:bg-white/[0.08] text-xs font-semibold text-[#111315] dark:text-white inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV Runs</span>
          </button>

          <button
            type="button"
            onClick={() => onExport('json')}
            disabled={exportBusy !== null}
            className="h-10 px-3.5 rounded-full border border-[#E5E8EE] dark:border-white/[0.12] bg-white dark:bg-[#242424] hover:bg-[#F4F6F9] dark:hover:bg-white/[0.08] text-xs font-semibold text-[#111315] dark:text-white inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>JSON</span>
          </button>

          {member.role === 'member' && (
            <button
              type="button"
              onClick={onResetPassword}
              disabled={resettingUserId === member.id}
              className="h-10 px-3.5 rounded-full border border-[#E5E8EE] dark:border-white/[0.12] bg-white dark:bg-[#242424] hover:bg-[#F4F6F9] dark:hover:bg-white/[0.08] text-xs font-semibold text-[#111315] dark:text-white inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {resettingUserId === member.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <KeyRound className="w-3.5 h-3.5 text-[#10B981]" />
              )}
              <span>Reset Password</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-Column Architectural KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-5">
          <div className="text-xs text-[#6B7280] dark:text-[#9AA0A6]">Overall Average</div>
          <div className="mt-1.5 flex items-baseline gap-2.5">
            <span className="text-3xl font-semibold font-mono tabular-nums text-[#111315] dark:text-white">
              {member.runsPlayed > 0 ? member.avgScore : '—'}
            </span>
            {member.runsPlayed > 0 && (
              <span className="text-xs font-mono text-[#6B7280] dark:text-[#9AA0A6]">/100</span>
            )}
          </div>
          <div className="mt-1.5 text-xs font-mono tabular-nums">
            {benchmarkDelta !== null ? (
              <span
                className={`inline-flex items-center gap-1 ${
                  benchmarkDelta >= 0
                    ? 'text-[#10B981] dark:text-[#34D399]'
                    : 'text-[#D97706] dark:text-[#FBBF24]'
                }`}
              >
                {benchmarkDelta >= 0 ? (
                  <TrendingUp className="w-3.5 h-3.5" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5" />
                )}
                <span>
                  {benchmarkDelta >= 0 ? '+' : ''}
                  {benchmarkDelta} vs {benchmarkMode === 'cohort' ? cohortLabel : 'Org'} avg (
                  {benchmarkOverallAvg})
                </span>
              </span>
            ) : (
              <span className="text-[#6B7280] dark:text-[#9AA0A6]">No benchmark delta yet</span>
            )}
          </div>
        </div>

        <div className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-5">
          <div className="text-xs text-[#6B7280] dark:text-[#9AA0A6]">Peak Performance</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-3xl font-semibold font-mono tabular-nums text-[#111315] dark:text-white">
              {member.runsPlayed > 0 ? member.bestScore : '—'}
            </span>
            {member.runsPlayed > 0 && (
              <span className="text-xs font-mono text-[#6B7280] dark:text-[#9AA0A6]">/100</span>
            )}
          </div>
          <div className="mt-1.5 text-xs text-[#6B7280] dark:text-[#9AA0A6] font-mono tabular-nums">
            {member.runsPlayed} completed {member.runsPlayed === 1 ? 'sprint' : 'sprints'}
          </div>
        </div>

        <div className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-5">
          <div className="text-xs text-[#6B7280] dark:text-[#9AA0A6]">Module Coverage</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-3xl font-semibold font-mono tabular-nums text-[#111315] dark:text-white">
              {member.gamesCompleted}/5
            </span>
            <span className="text-xs text-[#6B7280] dark:text-[#9AA0A6]">modules attempted</span>
          </div>
          <div className="mt-2.5 flex items-center gap-1.5">
            {GAME_ORDER.map((gId) => {
              const played = member.gameStats[gId].runsPlayed > 0;
              return (
                <span
                  key={gId}
                  title={GAME_META[gId].title}
                  className="h-1.5 flex-1 rounded-full"
                  style={{
                    backgroundColor: played
                      ? GAME_META[gId].accent
                      : theme === 'dark'
                      ? 'rgba(255,255,255,0.12)'
                      : '#E5E7EB',
                  }}
                />
              );
            })}
          </div>
        </div>

        <div className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-5">
          <div className="text-xs text-[#6B7280] dark:text-[#9AA0A6]">Cognitive Profile Signal</div>
          <div className="mt-1.5 text-sm font-semibold text-[#111315] dark:text-white truncate">
            {domainInsights.strongest
              ? `Strongest: ${GAME_META[domainInsights.strongest.gameId].title} (${domainInsights.strongest.score})`
              : 'Awaiting Assessment'}
          </div>
          <div className="mt-1.5 text-xs text-[#6B7280] dark:text-[#9AA0A6] truncate">
            {domainInsights.focus
              ? domainInsights.focus.unattempted
                ? `Pending: ${GAME_META[domainInsights.focus.gameId].title}`
                : `Focus area: ${GAME_META[domainInsights.focus.gameId].title} (${domainInsights.focus.score})`
              : formatDateTime(member.lastRunAt)}
          </div>
        </div>
      </div>

      {/* 2-Column Balanced Visual Charts Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: 5-Axis Cognitive Radar Chart */}
        <section className="lg:col-span-5 rounded-[28px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-6 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3 mb-2">
            <div>
              <h2 className="text-base font-semibold text-[#111315] dark:text-white">
                5-Axis Cognitive Profile
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9AA0A6]">
                Candidate module averages projected against benchmark
              </p>
            </div>

            <div className="inline-flex p-0.5 rounded-full bg-[#F4F6F9] dark:bg-[#1A1A1A] border border-[#E8ECF2] dark:border-white/[0.08] shrink-0">
              <button
                type="button"
                onClick={() => setBenchmarkMode('cohort')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  benchmarkMode === 'cohort'
                    ? 'bg-gradient-to-r from-[#10B981] to-[#22C55E] text-white'
                    : 'text-[#6B7280] dark:text-[#9AA0A6]'
                }`}
              >
                Cohort
              </button>
              <button
                type="button"
                onClick={() => setBenchmarkMode('org')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  benchmarkMode === 'org'
                    ? 'bg-gradient-to-r from-[#10B981] to-[#22C55E] text-white'
                    : 'text-[#6B7280] dark:text-[#9AA0A6]'
                }`}
              >
                Org
              </button>
            </div>
          </div>

          <CandidateRadarChart
            axes={radarAxes}
            benchmarkLabel={benchmarkMode === 'cohort' ? `${cohortLabel} Avg` : 'Org Avg'}
            theme={theme}
            hasCandidateRuns={member.runsPlayed > 0}
          />
        </section>

        {/* Right: Chronological Score Progression Chart */}
        <section className="lg:col-span-7 rounded-[28px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-6 flex flex-col justify-between">
          <div className="space-y-3 mb-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#111315] dark:text-white">
                  Score Progression & Consistency
                </h2>
                <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9AA0A6]">
                  Chronological sprint trajectory across completed attempts
                </p>
              </div>
              {selectedGame !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedGame('all')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium text-[#10B981] dark:text-[#34D399] bg-[#10B981]/10 hover:bg-[#10B981]/15 transition-colors"
                >
                  <span>Reset to All</span>
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-[#F4F6F9] dark:bg-[#1A1A1A] border border-[#E8ECF2] dark:border-white/[0.06] w-full">
              <button
                type="button"
                onClick={() => setSelectedGame('all')}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-all whitespace-nowrap ${
                  selectedGame === 'all'
                    ? 'bg-[#111315] dark:bg-[#2E2E2E] text-white shadow-sm'
                    : 'text-[#6B7280] dark:text-[#9AA0A6] hover:text-[#111315] dark:hover:text-white'
                }`}
              >
                All ({runs.length})
              </button>
              {GAME_ORDER.map((gId) => {
                const count = member.gameStats[gId].runsPlayed;
                const isActive = selectedGame === gId;
                return (
                  <button
                    key={gId}
                    type="button"
                    onClick={() => setSelectedGame(gId)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold transition-all whitespace-nowrap ${
                      isActive
                        ? 'bg-[#111315] dark:bg-[#2E2E2E] text-white shadow-sm'
                        : 'text-[#6B7280] dark:text-[#9AA0A6] hover:text-[#111315] dark:hover:text-white'
                    }`}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: GAME_META[gId].accent }}
                    />
                    <span>{GAME_META[gId].title}</span>
                    <span className="text-[10px] font-mono opacity-65">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {loadingHistory ? (
            <div className="h-[250px] flex items-center justify-center gap-2 text-xs text-[#6B7280]">
              <Loader2 className="w-4 h-4 animate-spin text-[#10B981]" />
              <span>Loading assessment trajectory...</span>
            </div>
          ) : (
            <CandidateProgressionChart runs={runs} selectedGame={selectedGame} theme={theme} />
          )}
        </section>
      </div>

      {/* Candidate Daily Submission Activity Timeline */}
      {!loadingHistory && (
        <CandidateActivityTimeline runs={runs} selectedGame={selectedGame} theme={theme} />
      )}

      {/* 5-Module Benchmark Comparison Bars */}
      <section className="rounded-[26px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-base font-semibold text-[#111315] dark:text-white">
            Module-by-Module Precision Breakdown
          </h2>
          <span className="text-xs text-[#6B7280] dark:text-[#9AA0A6]">
            Vertical marker indicates {benchmarkMode === 'cohort' ? cohortLabel : 'Org'} average
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3.5">
          {radarAxes.map((axis) => {
            const st = member.gameStats[axis.gameId];
            const delta =
              st.runsPlayed > 0 && axis.benchmarkScore > 0
                ? st.avgScore - axis.benchmarkScore
                : null;
            const isSelected = selectedGame === axis.gameId;
            return (
              <button
                key={axis.gameId}
                type="button"
                onClick={() =>
                  setSelectedGame((prev) => (prev === axis.gameId ? 'all' : axis.gameId))
                }
                className={`text-left rounded-2xl p-4 flex flex-col justify-between gap-3 transition-all border ${
                  isSelected
                    ? 'bg-white dark:bg-[#252525] border-[#10B981] ring-1 ring-[#10B981]/30 shadow-[0_8px_24px_rgba(16,185,129,0.12)]'
                    : 'bg-[#F7F9FC] dark:bg-[#1C1C1C] border-transparent hover:border-[#E5E8EE] dark:hover:border-white/[0.12]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#111315] dark:text-white">
                      {axis.label}
                    </span>
                    <span className="text-[11px] font-mono text-[#6B7280] dark:text-[#9AA0A6]">
                      {st.runsPlayed} {st.runsPlayed === 1 ? 'run' : 'runs'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#6B7280] dark:text-[#9AA0A6] mt-0.5">
                    {axis.domain}
                  </div>
                </div>

                <div>
                  <div className="flex items-baseline justify-between font-mono tabular-nums">
                    <span className="text-2xl font-semibold text-[#111315] dark:text-white">
                      {st.runsPlayed > 0 ? st.avgScore : '—'}
                    </span>
                    {delta !== null && (
                      <span
                        className={`text-[11px] font-semibold ${
                          delta >= 0
                            ? 'text-[#10B981] dark:text-[#34D399]'
                            : 'text-[#D97706] dark:text-[#FBBF24]'
                        }`}
                      >
                        {delta >= 0 ? '+' : ''}
                        {delta}
                      </span>
                    )}
                  </div>

                  {/* Comparative bar with benchmark tick */}
                  <div className="relative mt-2 h-2 w-full rounded-full bg-[#E5E8EE] dark:bg-white/[0.08] overflow-visible">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${st.runsPlayed > 0 ? Math.min(100, st.avgScore) : 0}%`,
                        backgroundColor: axis.accent,
                      }}
                    />
                    {axis.benchmarkScore > 0 && (
                      <span
                        title={`${benchmarkMode === 'cohort' ? cohortLabel : 'Org'} avg: ${axis.benchmarkScore}`}
                        className="absolute top-1/2 -translate-y-1/2 w-0.5 h-3.5 rounded-full bg-[#111315] dark:bg-white/80"
                        style={{ left: `${Math.min(100, axis.benchmarkScore)}%` }}
                      />
                    )}
                  </div>
                </div>

                <div className="text-[11px] font-mono tabular-nums text-[#6B7280] dark:text-[#9AA0A6] truncate">
                  {st.runsPlayed > 0 ? `Best ${st.bestScore} · ${st.highestMilestone}` : 'Not attempted'}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Filterable Assessment Run History */}
      <section className="rounded-[26px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-semibold text-[#111315] dark:text-white">
              Completed Assessment Runs ({filteredRuns.length})
            </h2>
            {selectedGame !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedGame('all')}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#10B981]/12 text-[#10B981] dark:text-[#34D399] hover:bg-[#10B981]/20 transition-colors"
              >
                <span>Clear filter</span>
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Interactive Game Module Filter Button & Popover */}
          <div className="relative" ref={filterMenuRef}>
            <button
              type="button"
              onClick={() => setFilterMenuOpen((open) => !open)}
              aria-expanded={filterMenuOpen}
              aria-haspopup="listbox"
              className={`h-9 px-3.5 rounded-full border text-xs font-semibold inline-flex items-center gap-2 transition-all whitespace-nowrap ${
                selectedGame !== 'all'
                  ? 'border-[#10B981]/50 bg-[#10B981]/10 text-[#059669] dark:text-[#34D399]'
                  : 'border-[#E5E8EE] dark:border-white/[0.12] bg-[#F7F9FC] dark:bg-[#1C1C1C] hover:bg-[#EEF2F6] dark:hover:bg-white/[0.06] text-[#111315] dark:text-white'
              }`}
            >
              <Filter className="w-3.5 h-3.5 text-[#10B981]" />
              <span>
                {selectedGame === 'all'
                  ? 'Filter: All Modules'
                  : `Module: ${GAME_META[selectedGame].title}`}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 opacity-70 transition-transform duration-150 ${
                  filterMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {filterMenuOpen && (
              <div
                role="listbox"
                aria-label="Filter assessment runs by game module"
                className="absolute right-0 mt-2 w-64 rounded-2xl bg-white dark:bg-[#262626] border border-[#E5E8EE] dark:border-white/[0.12] shadow-[0_18px_40px_rgba(0,0,0,0.22)] p-1.5 z-30"
              >
                <button
                  type="button"
                  role="option"
                  aria-selected={selectedGame === 'all'}
                  onClick={() => {
                    setSelectedGame('all');
                    setFilterMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-colors ${
                    selectedGame === 'all'
                      ? 'bg-[#10B981]/12 text-[#059669] dark:text-[#34D399] font-semibold'
                      : 'text-[#111315] dark:text-[#E5E7EB] hover:bg-[#F4F6F9] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                    <span>All Modules</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono opacity-70">{runs.length} runs</span>
                    {selectedGame === 'all' && <Check className="w-3.5 h-3.5" />}
                  </div>
                </button>

                <div className="my-1 h-px bg-[#EEF2F6] dark:bg-white/[0.08]" />

                {GAME_ORDER.map((gId) => {
                  const meta = GAME_META[gId];
                  const stats = member.gameStats[gId];
                  const isActive = selectedGame === gId;
                  return (
                    <button
                      key={gId}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onClick={() => {
                        setSelectedGame(gId);
                        setFilterMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-colors ${
                        isActive
                          ? 'bg-[#10B981]/12 text-[#059669] dark:text-[#34D399] font-semibold'
                          : 'text-[#111315] dark:text-[#E5E7EB] hover:bg-[#F4F6F9] dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: meta.accent }}
                        />
                        <div className="text-left truncate">
                          <div className="leading-tight">{meta.title}</div>
                          <div className="text-[10px] opacity-65 font-normal truncate">
                            {meta.domain}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 ml-2">
                        <span className="text-[11px] font-mono opacity-70">
                          {stats.runsPlayed > 0 ? `Avg ${stats.avgScore}` : '0 runs'}
                        </span>
                        {isActive && <Check className="w-3.5 h-3.5" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {loadingHistory ? (
          <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#6B7280]">
            <Loader2 className="w-4 h-4 animate-spin text-[#10B981]" />
            <span>Loading runs...</span>
          </div>
        ) : filteredRuns.length === 0 ? (
          <div className="rounded-2xl bg-[#F7F9FC] dark:bg-[#1C1C1C] p-8 text-center text-xs sm:text-sm text-[#6B7280] dark:text-[#9AA0A6]">
            No completed runs recorded for this selection yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E8ECF2] dark:border-white/[0.08] text-[#6B7280] dark:text-[#9AA0A6]">
                  <th className="py-2.5 pr-4 font-medium">Module</th>
                  <th className="py-2.5 px-3 font-medium">Score</th>
                  <th className="py-2.5 px-3 font-medium">Milestone</th>
                  <th className="py-2.5 px-3 font-medium">Primary Metric</th>
                  <th className="py-2.5 px-3 font-medium">Secondary Metric</th>
                  <th className="py-2.5 pl-3 text-right font-medium">Completed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F3F4] dark:divide-white/[0.06]">
                {filteredRuns.map((run) => (
                  <tr
                    key={run.id}
                    className="hover:bg-[#F7F9FC] dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-3 pr-4 font-semibold text-[#111315] dark:text-white whitespace-nowrap">
                      {GAME_META[run.gameId]?.title ?? run.gameId}
                    </td>
                    <td className="py-3 px-3 font-mono font-semibold tabular-nums text-[#10B981] dark:text-[#34D399] whitespace-nowrap">
                      {run.score}/100
                    </td>
                    <td className="py-3 px-3 text-[#3C4043] dark:text-[#D1D5DB] whitespace-nowrap">
                      {run.milestone}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6] whitespace-nowrap">
                      {run.primaryMetricLabel}: {run.primaryMetricValue}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6] whitespace-nowrap">
                      {run.secondaryMetricLabel}: {run.secondaryMetricValue}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono tabular-nums text-[#6B7280] dark:text-[#9AA0A6] whitespace-nowrap">
                      {formatDateTime(run.completedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
