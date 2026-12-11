import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Award,
  FileJson,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Layers,
  Loader2,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import type {
  GameId,
  OrgAdminOverviewResponse,
  OrgGroupSummaryRow,
  OrgMemberAnalyticsRow,
  ThemeMode,
} from '../../types/platform';
import { GAME_DOMAIN_META as GAME_META, GAME_ORDER } from '../../data/gameCatalog';
import { ActivityAreaChart } from '../owner/ActivityAreaChart';

interface CohortGroupsViewProps {
  overview: OrgAdminOverviewResponse;
  filteredGroups: OrgGroupSummaryRow[];
  theme: ThemeMode;
  exportBusy: string | null;
  onViewMembers: (groupName: string) => void;
  onInspectMember: (member: OrgMemberAnalyticsRow) => void;
  onExportCohort: (format: 'csv' | 'json' | 'pdf', groupName: string) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

const ParticipationRing: React.FC<{ percent: number; size?: number }> = ({
  percent,
  size = 42,
}) => {
  const stroke = 3.5;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (Math.min(100, Math.max(0, percent)) / 100) * circ;
  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          className="stroke-[#E8ECF2] dark:stroke-white/[0.1]"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={percent > 0 ? '#10B981' : 'transparent'}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          className="transition-all duration-300"
        />
      </svg>
      <span className="absolute text-[10px] font-mono font-semibold tabular-nums text-[#111315] dark:text-white">
        {percent}%
      </span>
    </div>
  );
};

export const CohortGroupsView: React.FC<CohortGroupsViewProps> = ({
  overview,
  filteredGroups,
  theme,
  exportBusy,
  onViewMembers,
  onInspectMember,
  onExportCohort,
}) => {
  const [focusedGroupName, setFocusedGroupName] = useState<string>(
    filteredGroups[0]?.groupName ?? ''
  );

  useEffect(() => {
    if (
      filteredGroups.length > 0 &&
      !filteredGroups.some((g) => g.groupName === focusedGroupName)
    ) {
      setFocusedGroupName(filteredGroups[0].groupName);
    }
  }, [filteredGroups, focusedGroupName]);

  const membersByGroup = useMemo(() => {
    const map = new Map<string, OrgMemberAnalyticsRow[]>();
    for (const m of overview.members) {
      const key = m.groupName || 'Unassigned';
      const list = map.get(key);
      if (list) list.push(m);
      else map.set(key, [m]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => b.avgScore - a.avgScore || b.runsPlayed - a.runsPlayed);
    }
    return map;
  }, [overview.members]);

  const orgGameAvgMap = useMemo(() => {
    const out: Record<GameId, number> = {
      motion: 0,
      deductive: 0,
      inductive: 0,
      switch: 0,
      grid: 0,
    };
    for (const item of overview.gameBreakdown) {
      out[item.gameId] = item.avgScore;
    }
    return out;
  }, [overview.gameBreakdown]);

  const summaryKpis = useMemo(() => {
    const activeCohorts = overview.groups.filter((g) => g.groupName !== 'Unassigned');
    const scored = activeCohorts.filter((g) => g.totalRuns > 0);
    const leader = [...scored].sort((a, b) => b.avgScore - a.avgScore || b.totalRuns - a.totalRuns)[0] ?? null;
    const mostActive = [...activeCohorts].sort((a, b) => b.totalRuns - a.totalRuns)[0] ?? null;
    const fullPartCount = activeCohorts.filter(
      (g) => g.memberCount > 0 && g.activeParticipants === g.memberCount
    ).length;
    return {
      namedCount: activeCohorts.length,
      leader,
      mostActive,
      fullPartCount,
    };
  }, [overview.groups]);

  if (filteredGroups.length === 0) {
    return (
      <div className="rounded-[26px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-12 text-center space-y-2">
        <FolderKanban className="w-8 h-8 mx-auto text-[#10B981]/70" />
        <h3 className="text-sm font-semibold text-[#111315] dark:text-white">
          No cohorts match your search
        </h3>
        <p className="text-xs text-[#6B7280] dark:text-[#9AA0A6]">
          Try clearing the search bar or assign members to cohorts in the Members tab.
        </p>
      </div>
    );
  }

  const focusedGroup =
    filteredGroups.find((g) => g.groupName === focusedGroupName) ?? filteredGroups[0];
  const focusedSlice = overview.cohortActivity?.[focusedGroup.groupName] ?? null;
  const focusedMembers = membersByGroup.get(focusedGroup.groupName) ?? [];
  const topPerformer = focusedMembers.find((m) => m.runsPlayed > 0) ?? null;
  const focusedDelta =
    focusedGroup.totalRuns > 0 && overview.metrics.avgScore > 0
      ? focusedGroup.avgScore - overview.metrics.avgScore
      : null;

  return (
    <div className="space-y-6">
      {/* Top 4-KPI Cohort Pulse Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-5">
          <div className="flex items-center justify-between text-xs text-[#6B7280] dark:text-[#9AA0A6]">
            <span>Active Cohorts</span>
            <Layers className="w-3.5 h-3.5 text-[#10B981]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-semibold font-mono tabular-nums text-[#111315] dark:text-white">
              {summaryKpis.namedCount}
            </span>
            <span className="text-xs text-[#6B7280] dark:text-[#9AA0A6]">named batches</span>
          </div>
          <div className="mt-1 text-xs font-mono text-[#6B7280] dark:text-[#9AA0A6]">
            {summaryKpis.fullPartCount}/{summaryKpis.namedCount} at 100% participation
          </div>
        </div>

        <div className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-5">
          <div className="flex items-center justify-between text-xs text-[#6B7280] dark:text-[#9AA0A6]">
            <span>Top Scoring Cohort</span>
            <Award className="w-3.5 h-3.5 text-[#10B981]" />
          </div>
          <div className="mt-2 text-lg font-semibold text-[#111315] dark:text-white truncate">
            {summaryKpis.leader ? summaryKpis.leader.groupName : '—'}
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-[#10B981] dark:text-[#34D399]">
            {summaryKpis.leader
              ? `Avg ${summaryKpis.leader.avgScore}/100 · Peak ${summaryKpis.leader.bestScore}`
              : 'Awaiting completed runs'}
          </div>
        </div>

        <div className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-5">
          <div className="flex items-center justify-between text-xs text-[#6B7280] dark:text-[#9AA0A6]">
            <span>Highest Volume</span>
            <Activity className="w-3.5 h-3.5 text-[#10B981]" />
          </div>
          <div className="mt-2 text-lg font-semibold text-[#111315] dark:text-white truncate">
            {summaryKpis.mostActive ? summaryKpis.mostActive.groupName : '—'}
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-[#6B7280] dark:text-[#9AA0A6]">
            {summaryKpis.mostActive
              ? `${summaryKpis.mostActive.totalRuns} runs · ${summaryKpis.mostActive.activeParticipants}/${summaryKpis.mostActive.memberCount} active`
              : '0 runs'}
          </div>
        </div>

        <div className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-5">
          <div className="flex items-center justify-between text-xs text-[#6B7280] dark:text-[#9AA0A6]">
            <span>Org Benchmark</span>
            <Users className="w-3.5 h-3.5 text-[#10B981]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-semibold font-mono tabular-nums text-[#111315] dark:text-white">
              {overview.metrics.avgScore || '—'}
            </span>
            {overview.metrics.avgScore > 0 && (
              <span className="text-xs font-mono text-[#6B7280] dark:text-[#9AA0A6]">/100</span>
            )}
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-[#6B7280] dark:text-[#9AA0A6]">
            Across {overview.metrics.totalRuns} org runs
          </div>
        </div>
      </div>

      {/* 2-Column Asymmetric Interactive Comparison Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Head-to-Head Cohort Ranking Matrix */}
        <section className="lg:col-span-5 rounded-[28px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#111315] dark:text-white">
                Cohort Benchmark Matrix
              </h2>
              <span className="text-[11px] font-mono text-[#6B7280] dark:text-[#9AA0A6]">
                Click to spotlight
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9AA0A6]">
              Cohort averages compared against organization baseline ({overview.metrics.avgScore}/100)
            </p>

            <div className="mt-5 space-y-2.5">
              {filteredGroups.map((group) => {
                const isSelected = group.groupName === focusedGroup.groupName;
                const partPct =
                  group.memberCount > 0
                    ? Math.round((group.activeParticipants / group.memberCount) * 100)
                    : 0;
                const delta =
                  group.totalRuns > 0 && overview.metrics.avgScore > 0
                    ? group.avgScore - overview.metrics.avgScore
                    : null;

                return (
                  <button
                    key={group.groupName}
                    type="button"
                    onClick={() => setFocusedGroupName(group.groupName)}
                    className={`w-full text-left rounded-2xl p-3.5 transition-all border ${
                      isSelected
                        ? 'bg-[#F7FBF9] dark:bg-[#10B981]/[0.08] border-[#10B981]/60 shadow-[0_6px_20px_rgba(16,185,129,0.10)]'
                        : 'bg-[#F7F9FC] dark:bg-[#1B1B1B] border-transparent hover:border-[#E5E8EE] dark:hover:border-white/[0.12]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isSelected ? 'bg-[#10B981]' : 'bg-[#9CA3AF]/50'
                          }`}
                        />
                        <span className="text-xs font-semibold text-[#111315] dark:text-white truncate">
                          {group.groupName}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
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
                        <span className="text-sm font-semibold text-[#111315] dark:text-white">
                          {group.totalRuns > 0 ? group.avgScore : '—'}
                        </span>
                      </div>
                    </div>

                    {/* Comparative score bar with Org avg marker */}
                    <div className="relative mt-2.5 h-2 w-full rounded-full bg-[#E5E8EE] dark:bg-white/[0.08]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#10B981] to-[#34D399] transition-all duration-300"
                        style={{ width: `${group.totalRuns > 0 ? Math.min(100, group.avgScore) : 0}%` }}
                      />
                      {overview.metrics.avgScore > 0 && (
                        <span
                          title={`Org Average: ${overview.metrics.avgScore}`}
                          className="absolute top-1/2 -translate-y-1/2 w-0.5 h-3.5 rounded-full bg-[#111315] dark:bg-white/80"
                          style={{ left: `${Math.min(100, overview.metrics.avgScore)}%` }}
                        />
                      )}
                    </div>

                    <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-[#6B7280] dark:text-[#9AA0A6]">
                      <span>
                        {group.memberCount} {group.memberCount === 1 ? 'member' : 'members'} ·{' '}
                        {partPct}% active
                      </span>
                      <span>{group.totalRuns} runs</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[#F1F3F4] dark:border-white/[0.08] flex items-center justify-between text-[11px] text-[#6B7280] dark:text-[#9AA0A6]">
            <span>Vertical tick = Organization average</span>
            <span className="font-mono text-[#10B981] dark:text-[#34D399]">
              {overview.metrics.participatingMembers}/{overview.metrics.totalMembers} participating
            </span>
          </div>
        </section>

        {/* Right: Interactive Cohort Spotlight Panel */}
        <section className="lg:col-span-7 rounded-[28px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs text-[#10B981] dark:text-[#34D399] font-semibold">
                <FolderKanban className="w-3.5 h-3.5" />
                <span>Cohort Spotlight</span>
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
                <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#111315] dark:text-white">
                  {focusedGroup.groupName}
                </h2>
                {focusedDelta !== null && (
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-mono font-semibold ${
                      focusedDelta >= 0
                        ? 'text-[#10B981] dark:text-[#34D399]'
                        : 'text-[#D97706] dark:text-[#FBBF24]'
                    }`}
                  >
                    {focusedDelta >= 0 ? (
                      <TrendingUp className="w-3.5 h-3.5" />
                    ) : (
                      <TrendingDown className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {focusedDelta >= 0 ? '+' : ''}
                      {focusedDelta} vs Org avg
                    </span>
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs font-mono text-[#6B7280] dark:text-[#9AA0A6]">
                {focusedGroup.totalRuns} total runs · Peak{' '}
                {focusedGroup.totalRuns > 0 ? `${focusedGroup.bestScore}/100` : '—'} ·{' '}
                {focusedGroup.activeParticipants}/{focusedGroup.memberCount} candidates active
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onViewMembers(focusedGroup.groupName)}
                className="h-9 px-3.5 rounded-full bg-gradient-to-r from-[#10B981] to-[#22C55E] hover:brightness-105 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-[0_8px_18px_rgba(16,185,129,0.25)] whitespace-nowrap"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Open Roster</span>
              </button>
              <button
                type="button"
                onClick={() => onExportCohort('pdf', focusedGroup.groupName)}
                disabled={exportBusy !== null}
                className="h-9 px-3.5 rounded-full border border-[#E5E8EE] dark:border-white/[0.12] bg-[#F7F9FC] dark:bg-[#1B1B1B] hover:bg-[#EEF2F6] dark:hover:bg-white/[0.08] text-xs font-semibold text-[#111315] dark:text-white inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5 text-[#E37400]" />
                <span>PDF</span>
              </button>
            </div>
          </div>

          {/* Cohort Live Activity Curve */}
          <div className="rounded-2xl bg-[#F8FAFC] dark:bg-[#1B1B1B] border border-[#EEF2F6] dark:border-white/[0.06] px-4 pt-3 pb-2">
            <div className="flex items-center justify-between text-[11px] text-[#6B7280] dark:text-[#9AA0A6] mb-1">
              <span>Daily Submission Velocity ({overview.range.toUpperCase()})</span>
              <span className="font-mono">
                {focusedSlice ? `${focusedSlice.runsLast7Days} runs in last 7d` : '0 runs'}
              </span>
            </div>
            <ActivityAreaChart
              points={focusedSlice?.activitySeries ?? overview.activitySeries.map((p) => ({ ...p, runs: 0 }))}
              theme={theme}
              heightClassName="h-[160px]"
              ariaLabel={`${focusedGroup.groupName} daily activity`}
            />
          </div>

          {/* 5-Game Domain Profile + Top Performer Callout */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-stretch">
            <div className="sm:col-span-8 grid grid-cols-5 gap-2">
              {GAME_ORDER.map((gId) => {
                const score = focusedGroup.gameAverages[gId];
                const orgAvg = orgGameAvgMap[gId];
                return (
                  <div
                    key={gId}
                    className="rounded-2xl bg-[#F7F9FC] dark:bg-[#1B1B1B] p-2.5 flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-semibold text-[#6B7280] dark:text-[#9AA0A6] truncate">
                        {GAME_META[gId].short}
                      </span>
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: GAME_META[gId].accent }}
                      />
                    </div>
                    <div className="text-base font-mono font-semibold tabular-nums text-[#111315] dark:text-white">
                      {score > 0 ? score : '—'}
                    </div>
                    <div className="relative h-1.5 rounded-full bg-[#E5E8EE] dark:bg-white/[0.08]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${score > 0 ? Math.min(100, score) : 0}%`,
                          backgroundColor: GAME_META[gId].accent,
                        }}
                      />
                      {orgAvg > 0 && (
                        <span
                          title={`Org ${GAME_META[gId].title} avg: ${orgAvg}`}
                          className="absolute top-1/2 -translate-y-1/2 w-0.5 h-2.5 rounded-full bg-[#111315] dark:bg-white/75"
                          style={{ left: `${Math.min(100, orgAvg)}%` }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Top Performer Spotlight Tile */}
            <div className="sm:col-span-4 rounded-2xl bg-[#F7F9FC] dark:bg-[#1B1B1B] border border-[#EEF2F6] dark:border-white/[0.06] p-3.5 flex flex-col justify-between">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#10B981] dark:text-[#34D399]">
                Top Performer
              </div>
              {topPerformer ? (
                <>
                  <div className="mt-1">
                    <div className="text-xs font-semibold text-[#111315] dark:text-white truncate">
                      {topPerformer.name}
                    </div>
                    <div className="text-[11px] font-mono text-[#6B7280] dark:text-[#9AA0A6] mt-0.5">
                      Avg {topPerformer.avgScore} · Peak {topPerformer.bestScore}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onInspectMember(topPerformer)}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#10B981] hover:underline self-start"
                  >
                    <span>Inspect profile</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                </>
              ) : (
                <div className="text-xs text-[#6B7280] dark:text-[#9AA0A6] mt-1">
                  No runs completed in this cohort yet.
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Bottom 2-Column Modern Cohort Card Grid */}
      <div>
        <div className="flex items-center justify-between mb-3.5 px-1">
          <h3 className="text-sm font-semibold text-[#111315] dark:text-white">
            All Cohorts ({filteredGroups.length})
          </h3>
          <span className="text-xs text-[#6B7280] dark:text-[#9AA0A6]">
            Select any cohort to compare velocity &amp; domain balance
          </span>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filteredGroups.map((group) => {
            const participationPct =
              group.memberCount > 0
                ? Math.round((group.activeParticipants / group.memberCount) * 100)
                : 0;
            const groupMembers = membersByGroup.get(group.groupName) ?? [];
            const isSelected = group.groupName === focusedGroup.groupName;
            const delta =
              group.totalRuns > 0 && overview.metrics.avgScore > 0
                ? group.avgScore - overview.metrics.avgScore
                : null;
            const isUnassigned = group.groupName === 'Unassigned';

            return (
              <div
                key={group.groupName}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                onClick={() => setFocusedGroupName(group.groupName)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setFocusedGroupName(group.groupName);
                  }
                }}
                className={`cursor-pointer rounded-[26px] bg-white dark:bg-[#222222] border p-5 sm:p-6 transition-all flex flex-col justify-between gap-5 ${
                  isSelected
                    ? 'border-[#10B981]/60 ring-1 ring-[#10B981]/25 shadow-[0_12px_30px_rgba(16,185,129,0.10)]'
                    : isUnassigned
                    ? 'border-[#E8ECF2] dark:border-white/[0.06] opacity-85 hover:opacity-100 hover:border-[#D0D7E2] dark:hover:border-white/[0.14]'
                    : 'border-[#E8ECF2] dark:border-white/[0.08] hover:border-[#CFD6E0] dark:hover:border-white/[0.16]'
                }`}
              >
                {/* Card Header: Ring + Title + Big Avg */}
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <ParticipationRing percent={participationPct} />
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-[#111315] dark:text-white truncate">
                        {group.groupName}
                      </h3>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs font-mono text-[#6B7280] dark:text-[#9AA0A6]">
                        <span>
                          {group.memberCount} {group.memberCount === 1 ? 'member' : 'members'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{group.totalRuns} runs</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="flex items-baseline justify-end gap-1 font-mono tabular-nums">
                      <span className="text-2xl font-semibold text-[#111315] dark:text-white">
                        {group.totalRuns > 0 ? group.avgScore : '—'}
                      </span>
                      {group.totalRuns > 0 && (
                        <span className="text-[11px] text-[#6B7280] dark:text-[#9AA0A6]">/100</span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums">
                      {delta !== null ? (
                        <span
                          className={
                            delta >= 0
                              ? 'text-[#10B981] dark:text-[#34D399]'
                              : 'text-[#D97706] dark:text-[#FBBF24]'
                          }
                        >
                          {delta >= 0 ? '+' : ''}
                          {delta} vs org
                        </span>
                      ) : (
                        <span className="text-[#6B7280] dark:text-[#9AA0A6]">No runs yet</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* 5-Game Domain Mini Bars */}
                <div className="grid grid-cols-5 gap-2">
                  {GAME_ORDER.map((gId) => {
                    const val = group.gameAverages[gId];
                    return (
                      <div
                        key={gId}
                        className="rounded-2xl bg-[#F7F9FC] dark:bg-[#1B1B1B] px-2.5 py-2.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-1 text-[10px]">
                          <span className="text-[#6B7280] dark:text-[#9AA0A6] truncate">
                            {GAME_META[gId].short}
                          </span>
                          <span className="font-mono font-semibold text-[#111315] dark:text-white">
                            {val > 0 ? val : '—'}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#E5E8EE] dark:bg-white/[0.08] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${val > 0 ? Math.min(100, val) : 0}%`,
                              backgroundColor: GAME_META[gId].accent,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Footer: Member Avatars + Action Controls */}
                <div
                  className="pt-3.5 border-t border-[#F1F3F4] dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="flex -space-x-2">
                      {groupMembers.slice(0, 4).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          title={`Inspect ${m.name}`}
                          onClick={() => onInspectMember(m)}
                          className="w-7 h-7 rounded-full bg-[#EEF2F6] dark:bg-[#2D2D2D] border-2 border-white dark:border-[#222222] text-[10px] font-semibold text-[#111315] dark:text-white flex items-center justify-center hover:border-[#10B981] hover:z-10 transition-colors"
                        >
                          {getInitials(m.name)}
                        </button>
                      ))}
                      {groupMembers.length > 4 && (
                        <span className="w-7 h-7 rounded-full bg-[#F4F6F9] dark:bg-[#1A1A1A] border-2 border-white dark:border-[#222222] text-[10px] font-mono text-[#6B7280] dark:text-[#9AA0A6] flex items-center justify-center">
                          +{groupMembers.length - 4}
                        </span>
                      )}
                    </div>
                    {groupMembers[0] && (
                      <span className="text-[11px] text-[#6B7280] dark:text-[#9AA0A6] truncate">
                        {groupMembers[0].runsPlayed > 0
                          ? `Lead: ${groupMembers[0].name.split(' ')[0]}`
                          : groupMembers[0].name}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onViewMembers(group.groupName)}
                      className="h-8 px-3 rounded-full bg-gradient-to-r from-[#10B981] to-[#22C55E] hover:brightness-105 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Users className="w-3 h-3" />
                      <span>Members</span>
                    </button>
                    <button
                      type="button"
                      disabled={exportBusy !== null}
                      onClick={() => onExportCohort('csv', group.groupName)}
                      className="h-8 px-2.5 rounded-full border border-[#E5E8EE] dark:border-white/[0.12] bg-[#F7F9FC] dark:bg-[#1B1B1B] hover:bg-[#EEF2F6] dark:hover:bg-white/[0.08] text-[11px] font-medium text-[#111315] dark:text-white inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      {exportBusy === `grp-csv-${group.groupName}` ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <FileSpreadsheet className="w-3 h-3 text-[#10B981]" />
                      )}
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      disabled={exportBusy !== null}
                      onClick={() => onExportCohort('json', group.groupName)}
                      className="h-8 px-2.5 rounded-full border border-[#E5E8EE] dark:border-white/[0.12] bg-[#F7F9FC] dark:bg-[#1B1B1B] hover:bg-[#EEF2F6] dark:hover:bg-white/[0.08] text-[11px] font-medium text-[#111315] dark:text-white inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <FileJson className="w-3 h-3 text-[#1A73E8]" />
                      <span>JSON</span>
                    </button>
                    <button
                      type="button"
                      disabled={exportBusy !== null}
                      onClick={() => onExportCohort('pdf', group.groupName)}
                      className="h-8 px-2.5 rounded-full border border-[#E5E8EE] dark:border-white/[0.12] bg-[#F7F9FC] dark:bg-[#1B1B1B] hover:bg-[#EEF2F6] dark:hover:bg-white/[0.08] text-[11px] font-medium text-[#111315] dark:text-white inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <FileText className="w-3 h-3 text-[#E37400]" />
                      <span>PDF</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
