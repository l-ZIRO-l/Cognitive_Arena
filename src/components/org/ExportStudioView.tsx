import React, { useMemo } from 'react';
import {
  Building2,
  Check,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Layers,
  ListChecks,
  Loader2,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import type { OrgAdminOverviewResponse } from '../../types/platform';
import { SelectDropdown } from '../primitives';

interface ExportStudioViewProps {
  overview: OrgAdminOverviewResponse;
  exportScopeType: 'all' | 'group' | 'member';
  exportGroupName: string;
  exportMemberId: string;
  exportGranularity: 'summary' | 'runs';
  exportBusy: string | null;
  onChangeScopeType: (scope: 'all' | 'group' | 'member') => void;
  onChangeGroupName: (group: string) => void;
  onChangeMemberId: (memberId: string) => void;
  onChangeGranularity: (granularity: 'summary' | 'runs') => void;
  onRunExport: (opts: {
    format: 'csv' | 'json' | 'pdf';
    scope: 'summary' | 'runs';
    group?: string;
    memberId?: string;
    key: string;
  }) => void;
}

function slugify(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'report'
  );
}

export const ExportStudioView: React.FC<ExportStudioViewProps> = ({
  overview,
  exportScopeType,
  exportGroupName,
  exportMemberId,
  exportGranularity,
  exportBusy,
  onChangeScopeType,
  onChangeGroupName,
  onChangeMemberId,
  onChangeGranularity,
  onRunExport,
}) => {
  const todayStamp = useMemo(() => new Date().toISOString().slice(0, 10), []);

  // Compute live manifest & preview rows matching current export configuration
  const preview = useMemo(() => {
    const scopedMembers =
      exportScopeType === 'all'
        ? overview.members
        : exportScopeType === 'group'
        ? overview.members.filter((m) => (m.groupName || 'Unassigned') === exportGroupName)
        : overview.members.filter((m) => m.id === exportMemberId);

    const totalRuns = scopedMembers.reduce((acc, m) => acc + m.runsPlayed, 0);
    const weightedSum = scopedMembers.reduce((acc, m) => acc + m.avgScore * m.runsPlayed, 0);
    const avgScore = totalRuns > 0 ? Math.round(weightedSum / totalRuns) : 0;
    const peakScore = scopedMembers.reduce((mx, m) => Math.max(mx, m.bestScore), 0);

    const scopeLabel =
      exportScopeType === 'all'
        ? 'Whole Organization'
        : exportScopeType === 'group'
        ? exportGroupName || 'Selected Cohort'
        : scopedMembers[0]?.name || 'Selected Candidate';

    const scopeSlug =
      exportScopeType === 'all'
        ? 'all-org'
        : exportScopeType === 'group'
        ? slugify(exportGroupName || 'cohort')
        : slugify(scopedMembers[0]?.name || 'candidate');

    const baseFilename = `${slugify(overview.organization.name)}-${scopeSlug}-${exportGranularity}-${todayStamp}`;

    const sortedRows = [...scopedMembers].sort(
      (a, b) => b.avgScore - a.avgScore || b.runsPlayed - a.runsPlayed
    );

    const fields =
      exportGranularity === 'summary'
        ? [
            'Candidate Name',
            'Email',
            'Cohort',
            'Runs Played',
            'Overall Avg',
            'Peak Score',
            'Motion Avg',
            'Deductive Avg',
            'Inductive Avg',
            'Switch Avg',
            'Grid Avg',
          ]
        : [
            'Run ID',
            'Candidate Name',
            'Cohort',
            'Game Module',
            'Score',
            'Milestone',
            'Primary Metric',
            'Secondary Metric',
            'Completed Timestamp',
          ];

    return {
      scopedMembers: sortedRows,
      memberCount: sortedRows.length,
      totalRuns,
      avgScore,
      peakScore,
      scopeLabel,
      baseFilename,
      estimatedRows: exportGranularity === 'summary' ? sortedRows.length : totalRuns,
      fields,
    };
  }, [
    overview.members,
    overview.organization.name,
    exportScopeType,
    exportGroupName,
    exportMemberId,
    exportGranularity,
    todayStamp,
  ]);

  const activeGroupParam = exportScopeType === 'group' ? exportGroupName : undefined;
  const activeMemberParam = exportScopeType === 'member' ? exportMemberId : undefined;

  return (
    <div className="space-y-6">
      {/* Main 2-Column Interactive Studio Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: 3-Step Report Builder */}
        <section className="lg:col-span-7 rounded-[28px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-6 sm:p-7 space-y-6">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#10B981] dark:text-[#34D399]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Custom Report Builder</span>
            </div>
            <h2 className="mt-1 text-lg sm:text-xl font-semibold text-[#111315] dark:text-white">
              Configure &amp; Export Assessment Data
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#6B7280] dark:text-[#9AA0A6]">
              Choose your scope, dataset granularity, and format. The live manifest updates as you
              configure.
            </p>
          </div>

          {/* Step 1: Target Scope */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#111315] dark:text-white">
                1. Target Scope
              </span>
              <span className="text-[11px] font-mono text-[#6B7280] dark:text-[#9AA0A6]">
                {preview.memberCount} {preview.memberCount === 1 ? 'account' : 'accounts'} selected
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  {
                    id: 'all',
                    title: 'Whole Org',
                    meta: `${overview.members.length} accounts`,
                    icon: Building2,
                  },
                  {
                    id: 'group',
                    title: 'Cohort Group',
                    meta: `${overview.groups.length} cohorts`,
                    icon: FolderKanban,
                  },
                  {
                    id: 'member',
                    title: 'Single Candidate',
                    meta: 'Individual profile',
                    icon: User,
                  },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const isActive = exportScopeType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeScopeType(opt.id)}
                    className={`rounded-2xl p-3.5 text-left transition-all border flex flex-col justify-between gap-2 ${
                      isActive
                        ? 'bg-[#F7FBF9] dark:bg-[#10B981]/[0.10] border-[#10B981] shadow-[0_6px_18px_rgba(16,185,129,0.12)]'
                        : 'bg-[#F7F9FC] dark:bg-[#1B1B1B] border-transparent hover:border-[#E5E8EE] dark:hover:border-white/[0.12]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Icon
                        className={`w-4 h-4 ${
                          isActive ? 'text-[#10B981]' : 'text-[#6B7280] dark:text-[#9AA0A6]'
                        }`}
                      />
                      {isActive && <Check className="w-3.5 h-3.5 text-[#10B981]" />}
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-[#111315] dark:text-white">
                        {opt.title}
                      </div>
                      <div className="text-[11px] font-mono text-[#6B7280] dark:text-[#9AA0A6] mt-0.5">
                        {opt.meta}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {exportScopeType === 'group' && (
              <div className="pt-1">
                <SelectDropdown
                  value={exportGroupName}
                  onChange={onChangeGroupName}
                  icon={<FolderKanban className="w-4 h-4" />}
                  ariaLabel="Select cohort group for export"
                  options={overview.groups.map((g) => ({
                    value: g.groupName,
                    label: g.groupName,
                    subtitle: `${g.totalRuns} runs · Avg ${g.totalRuns > 0 ? g.avgScore : '—'}`,
                    meta: `${g.memberCount} ${g.memberCount === 1 ? 'member' : 'members'}`,
                  }))}
                />
              </div>
            )}

            {exportScopeType === 'member' && (
              <div className="pt-1">
                <SelectDropdown
                  value={exportMemberId}
                  onChange={onChangeMemberId}
                  searchable
                  icon={<User className="w-4 h-4" />}
                  searchPlaceholder="Search candidate by name, email, or cohort..."
                  ariaLabel="Select candidate for export"
                  options={overview.members.map((m) => ({
                    value: m.id,
                    label: m.name,
                    subtitle: m.email,
                    meta: m.groupName || 'Unassigned',
                  }))}
                />
              </div>
            )}
          </div>

          {/* Step 2: Data Granularity */}
          <div className="space-y-3">
            <span className="block text-xs font-semibold text-[#111315] dark:text-white">
              2. Dataset Granularity (CSV &amp; JSON)
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onChangeGranularity('summary')}
                className={`rounded-2xl p-4 text-left transition-all border space-y-1.5 ${
                  exportGranularity === 'summary'
                    ? 'bg-[#F7FBF9] dark:bg-white/[0.06] border-[#10B981]'
                    : 'bg-[#F7F9FC] dark:bg-[#1B1B1B] border-transparent hover:border-[#E5E8EE] dark:hover:border-white/[0.12]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#111315] dark:text-white">
                    <Layers className="w-4 h-4 text-[#10B981]" />
                    <span>Member Summary Matrix</span>
                  </div>
                  {exportGranularity === 'summary' && (
                    <Check className="w-3.5 h-3.5 text-[#10B981]" />
                  )}
                </div>
                <p className="text-[11px] text-[#6B7280] dark:text-[#9AA0A6] leading-relaxed">
                  One row per candidate with overall average, peak score, and all 5 module averages.
                </p>
              </button>

              <button
                type="button"
                onClick={() => onChangeGranularity('runs')}
                className={`rounded-2xl p-4 text-left transition-all border space-y-1.5 ${
                  exportGranularity === 'runs'
                    ? 'bg-[#F7FBF9] dark:bg-white/[0.06] border-[#10B981]'
                    : 'bg-[#F7F9FC] dark:bg-[#1B1B1B] border-transparent hover:border-[#E5E8EE] dark:hover:border-white/[0.12]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#111315] dark:text-white">
                    <ListChecks className="w-4 h-4 text-[#1A73E8]" />
                    <span>Detailed Run Log</span>
                  </div>
                  {exportGranularity === 'runs' && <Check className="w-3.5 h-3.5 text-[#10B981]" />}
                </div>
                <p className="text-[11px] text-[#6B7280] dark:text-[#9AA0A6] leading-relaxed">
                  Chronological audit log of every sprint with timestamps, milestones, and sub-metrics.
                </p>
              </button>
            </div>
          </div>

          {/* Step 3: Format & Download Cards */}
          <div className="space-y-3 pt-2 border-t border-[#F1F3F4] dark:border-white/[0.08]">
            <span className="block text-xs font-semibold text-[#111315] dark:text-white">
              3. Choose Format &amp; Download
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* CSV */}
              <button
                type="button"
                disabled={exportBusy !== null}
                onClick={() =>
                  onRunExport({
                    format: 'csv',
                    scope: exportGranularity,
                    group: activeGroupParam,
                    memberId: activeMemberParam,
                    key: 'studio-csv',
                  })
                }
                className="group rounded-2xl p-4 text-left bg-gradient-to-br from-[#10B981] to-[#16A34A] text-white shadow-[0_12px_28px_rgba(16,185,129,0.28)] hover:brightness-105 transition-all disabled:opacity-60 flex flex-col justify-between gap-4"
              >
                <div className="flex items-center justify-between">
                  <span className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
                    {exportBusy === 'studio-csv' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileSpreadsheet className="w-4 h-4" />
                    )}
                  </span>
                  <span className="text-[10px] font-mono font-semibold uppercase px-2 py-0.5 rounded-full bg-white/15">
                    .CSV
                  </span>
                </div>
                <div>
                  <div className="text-sm font-semibold">Spreadsheet</div>
                  <div className="text-[11px] text-white/80 mt-0.5">Excel &amp; Sheets ready</div>
                </div>
              </button>

              {/* JSON */}
              <button
                type="button"
                disabled={exportBusy !== null}
                onClick={() =>
                  onRunExport({
                    format: 'json',
                    scope: exportGranularity,
                    group: activeGroupParam,
                    memberId: activeMemberParam,
                    key: 'studio-json',
                  })
                }
                className="group rounded-2xl p-4 text-left bg-[#F7F9FC] dark:bg-[#1B1B1B] border border-[#E5E8EE] dark:border-white/[0.1] hover:border-[#1A73E8]/60 hover:bg-white dark:hover:bg-[#252525] transition-all disabled:opacity-60 flex flex-col justify-between gap-4"
              >
                <div className="flex items-center justify-between">
                  <span className="w-9 h-9 rounded-xl bg-[#1A73E8]/12 text-[#1A73E8] flex items-center justify-center">
                    {exportBusy === 'studio-json' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileJson className="w-4 h-4" />
                    )}
                  </span>
                  <span className="text-[10px] font-mono font-semibold uppercase px-2 py-0.5 rounded-full bg-[#1A73E8]/10 text-[#1A73E8]">
                    .JSON
                  </span>
                </div>
                <div>
                  <div className="text-sm font-semibold text-[#111315] dark:text-white">
                    Structured Data
                  </div>
                  <div className="text-[11px] text-[#6B7280] dark:text-[#9AA0A6] mt-0.5">
                    API &amp; BI pipeline schema
                  </div>
                </div>
              </button>

              {/* PDF */}
              <button
                type="button"
                disabled={exportBusy !== null}
                onClick={() =>
                  onRunExport({
                    format: 'pdf',
                    scope: exportGranularity,
                    group: activeGroupParam,
                    memberId: activeMemberParam,
                    key: 'studio-pdf',
                  })
                }
                className="group rounded-2xl p-4 text-left bg-[#F7F9FC] dark:bg-[#1B1B1B] border border-[#E5E8EE] dark:border-white/[0.1] hover:border-[#E37400]/60 hover:bg-white dark:hover:bg-[#252525] transition-all disabled:opacity-60 flex flex-col justify-between gap-4"
              >
                <div className="flex items-center justify-between">
                  <span className="w-9 h-9 rounded-xl bg-[#E37400]/12 text-[#E37400] flex items-center justify-center">
                    {exportBusy === 'studio-pdf' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileText className="w-4 h-4" />
                    )}
                  </span>
                  <span className="text-[10px] font-mono font-semibold uppercase px-2 py-0.5 rounded-full bg-[#E37400]/10 text-[#E37400]">
                    .PDF
                  </span>
                </div>
                <div>
                  <div className="text-sm font-semibold text-[#111315] dark:text-white">
                    Executive Report
                  </div>
                  <div className="text-[11px] text-[#6B7280] dark:text-[#9AA0A6] mt-0.5">
                    Print &amp; leadership brief
                  </div>
                </div>
              </button>
            </div>
          </div>
        </section>

        {/* Right: Live Report Manifest & Data Preview */}
        <aside className="lg:col-span-5 rounded-[28px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#111315] dark:text-white">
                Live Report Manifest
              </div>
              <div className="mt-1 text-[11px] font-mono text-[#10B981] dark:text-[#34D399] truncate">
                {preview.baseFilename}.*
              </div>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#10B981]/10 text-[#059669] dark:text-[#34D399] text-[10px] font-semibold shrink-0">
              <ShieldCheck className="w-3 h-3" />
              <span>Tenant Scoped</span>
            </span>
          </div>

          {/* 3-Metric Manifest Strip */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-[#F7F9FC] dark:bg-[#1B1B1B] p-3">
              <div className="text-[10px] text-[#6B7280] dark:text-[#9AA0A6]">Est. Rows</div>
              <div className="mt-1 text-lg font-mono font-semibold tabular-nums text-[#111315] dark:text-white">
                {preview.estimatedRows}
              </div>
            </div>
            <div className="rounded-2xl bg-[#F7F9FC] dark:bg-[#1B1B1B] p-3">
              <div className="text-[10px] text-[#6B7280] dark:text-[#9AA0A6]">Total Runs</div>
              <div className="mt-1 text-lg font-mono font-semibold tabular-nums text-[#111315] dark:text-white">
                {preview.totalRuns}
              </div>
            </div>
            <div className="rounded-2xl bg-[#F7F9FC] dark:bg-[#1B1B1B] p-3">
              <div className="text-[10px] text-[#6B7280] dark:text-[#9AA0A6]">Scope Avg</div>
              <div className="mt-1 text-lg font-mono font-semibold tabular-nums text-[#10B981] dark:text-[#34D399]">
                {preview.totalRuns > 0 ? preview.avgScore : '—'}
              </div>
            </div>
          </div>

          {/* Live Included Records Preview */}
          <div>
            <div className="flex items-center justify-between text-[11px] text-[#6B7280] dark:text-[#9AA0A6] mb-2">
              <span>Preview: {preview.scopeLabel}</span>
              <span className="font-mono">
                Showing {Math.min(5, preview.scopedMembers.length)} of {preview.memberCount}
              </span>
            </div>

            <div className="rounded-2xl bg-[#F7F9FC] dark:bg-[#1B1B1B] border border-[#EEF2F6] dark:border-white/[0.06] divide-y divide-[#EEF2F6] dark:divide-white/[0.06] overflow-hidden">
              {preview.scopedMembers.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#6B7280] dark:text-[#9AA0A6]">
                  No records match this selection.
                </div>
              ) : (
                preview.scopedMembers.slice(0, 5).map((m) => (
                  <div
                    key={m.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#111315] dark:text-white truncate">
                        {m.name}
                      </div>
                      <div className="text-[10px] font-mono text-[#6B7280] dark:text-[#9AA0A6] truncate">
                        {m.groupName || 'Unassigned'} · {m.runsPlayed} runs
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="font-semibold text-[#10B981] dark:text-[#34D399]">
                        {m.runsPlayed > 0 ? `${m.avgScore}/100` : '—'}
                      </div>
                      <div className="text-[10px] text-[#6B7280] dark:text-[#9AA0A6]">
                        {m.runsPlayed > 0 ? `Peak ${m.bestScore}` : 'Pending'}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Included Schema Columns */}
          <div>
            <div className="text-[11px] text-[#6B7280] dark:text-[#9AA0A6] mb-2">
              Included Fields ({preview.fields.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {preview.fields.map((f) => (
                <span
                  key={f}
                  className="px-2.5 py-1 rounded-lg bg-[#F4F6F9] dark:bg-[#1B1B1B] border border-[#E8ECF2] dark:border-white/[0.06] text-[10px] font-mono text-[#5F6368] dark:text-[#9AA0A6]"
                >
                  {f}
                </span>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* Bottom Strip: One-Click Quick Export Presets */}
      <div>
        <div className="flex items-center justify-between mb-3 px-1">
          <h3 className="text-sm font-semibold text-[#111315] dark:text-white">
            One-Click Report Presets
          </h3>
          <span className="text-xs text-[#6B7280] dark:text-[#9AA0A6]">
            Instant exports for {overview.organization.name}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            type="button"
            disabled={exportBusy !== null}
            onClick={() =>
              onRunExport({
                format: 'pdf',
                scope: 'summary',
                key: 'preset-exec-pdf',
              })
            }
            className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] hover:border-[#E37400]/50 p-5 text-left transition-all flex items-start justify-between gap-3 group"
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#111315] dark:text-white">
                <FileText className="w-4 h-4 text-[#E37400]" />
                <span>Placement Readiness Brief</span>
              </div>
              <p className="text-xs text-[#6B7280] dark:text-[#9AA0A6] leading-relaxed">
                Executive PDF with cohort rankings, participation rates, and 5-module averages.
              </p>
            </div>
            <Download className="w-4 h-4 text-[#6B7280] group-hover:text-[#10B981] shrink-0 mt-0.5 transition-colors" />
          </button>

          <button
            type="button"
            disabled={exportBusy !== null}
            onClick={() =>
              onRunExport({
                format: 'csv',
                scope: 'summary',
                key: 'preset-matrix-csv',
              })
            }
            className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] hover:border-[#10B981]/50 p-5 text-left transition-all flex items-start justify-between gap-3 group"
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#111315] dark:text-white">
                <FileSpreadsheet className="w-4 h-4 text-[#10B981]" />
                <span>Full Candidate Matrix</span>
              </div>
              <p className="text-xs text-[#6B7280] dark:text-[#9AA0A6] leading-relaxed">
                Formula-safe CSV covering all {overview.members.length} accounts for sorting and
                shortlisting.
              </p>
            </div>
            <Download className="w-4 h-4 text-[#6B7280] group-hover:text-[#10B981] shrink-0 mt-0.5 transition-colors" />
          </button>

          <button
            type="button"
            disabled={exportBusy !== null}
            onClick={() =>
              onRunExport({
                format: 'json',
                scope: 'runs',
                key: 'preset-audit-json',
              })
            }
            className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] hover:border-[#1A73E8]/50 p-5 text-left transition-all flex items-start justify-between gap-3 group"
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#111315] dark:text-white">
                <FileJson className="w-4 h-4 text-[#1A73E8]" />
                <span>Complete Run Audit Log</span>
              </div>
              <p className="text-xs text-[#6B7280] dark:text-[#9AA0A6] leading-relaxed">
                Every timestamped sprint ({overview.metrics.totalRuns} runs) in clean JSON for
                external analytics.
              </p>
            </div>
            <Download className="w-4 h-4 text-[#6B7280] group-hover:text-[#10B981] shrink-0 mt-0.5 transition-colors" />
          </button>
        </div>
      </div>
    </div>
  );
};
