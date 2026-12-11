import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Building2,
  Check,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Gamepad2,
  KeyRound,
  LayoutGrid,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  Tag,
  Users,
} from 'lucide-react';
import type {
  AuthSessionUser,
  GameId,
  OneTimeCredential,
  OrgAdminOverviewResponse,
  OrgMemberAnalyticsRow,
  OrgMemberRunHistoryResponse,
  ThemeMode,
} from '../../types/platform';
import {
  ApiError,
  downloadOrgExport,
  fetchOrgMemberRuns,
  fetchOrgOverview,
  resetOrgMemberPassword,
  updateOrgMemberGroup,
} from '../../utils/api';
import { downloadMemberTemplateSheet } from '../../utils/memberSheet';
import { downloadMemberPdf, downloadOrgSummaryPdf } from '../../utils/pdfReport';
import { ActivityAreaChart } from '../owner/ActivityAreaChart';
import { CredentialSheetModal } from '../owner/CredentialSheetModal';
import { BrandLogo, SelectDropdown, ThemeToggleButton } from '../primitives';
import { GAME_DOMAIN_META as GAME_META, GAME_ORDER } from '../../data/gameCatalog';
import { CandidateAnalyticsView } from './CandidateAnalyticsView';
import { CohortGroupsView } from './CohortGroupsView';
import { ExportStudioView } from './ExportStudioView';

interface OrgAdminPortalScreenProps {
  authUser: AuthSessionUser;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenGamesHub: () => void;
  onBackToLanding: () => void;
  onSignOut: () => void;
}

type PortalTab = 'overview' | 'members' | 'groups' | 'exports';
type QuickBarMode = 'export' | 'reset';
type ActivityRange = '7d' | '30d' | '90d' | 'all';
type MemberSort = 'score' | 'runs' | 'name';

export const OrgAdminPortalScreen: React.FC<OrgAdminPortalScreenProps> = ({
  authUser,
  theme,
  onToggleTheme,
  onOpenGamesHub,
  onBackToLanding,
  onSignOut,
}) => {
  const [activeTab, setActiveTab] = useState<PortalTab>('overview');
  const [quickMode, setQuickMode] = useState<QuickBarMode>('export');
  const [range, setRange] = useState<ActivityRange>('30d');
  const [activityCohort, setActivityCohort] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [overview, setOverview] = useState<OrgAdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Quick bar states
  const [quickExportGroup, setQuickExportGroup] = useState<string>('');
  const [quickExportFormat, setQuickExportFormat] = useState<'csv' | 'json' | 'pdf'>('csv');
  const [quickResetMemberId, setQuickResetMemberId] = useState<string>('');
  const [quickResetBusy, setQuickResetBusy] = useState(false);

  // Members tab filters & inline cohort editing
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string>('ALL');
  const [memberSort, setMemberSort] = useState<MemberSort>('score');
  const [editingGroupMemberId, setEditingGroupMemberId] = useState<string | null>(null);
  const [editingGroupDraft, setEditingGroupDraft] = useState('');
  const [savingGroupId, setSavingGroupId] = useState<string | null>(null);
  const [resettingUserId, setResettingUserId] = useState<string | null>(null);

  // Member Detail Drawer state
  const [inspectedMember, setInspectedMember] = useState<OrgMemberAnalyticsRow | null>(null);
  const [memberHistory, setMemberHistory] = useState<OrgMemberRunHistoryResponse | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Exports Studio states
  const [exportScopeType, setExportScopeType] = useState<'all' | 'group' | 'member'>('all');
  const [exportGroupName, setExportGroupName] = useState('');
  const [exportMemberId, setExportMemberId] = useState('');
  const [exportGranularity, setExportGranularity] = useState<'summary' | 'runs'>('summary');
  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const [templateBusy, setTemplateBusy] = useState(false);

  // One-time credential modal
  const [credentialModal, setCredentialModal] = useState<{
    title: string;
    subtitle: string;
    credentials: OneTimeCredential[];
  } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const loadOverview = useCallback(
    async (targetRange: ActivityRange, silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setErrorMessage(null);
      try {
        const data = await fetchOrgOverview(targetRange);
        setOverview(data);
        const resettableMembers = data.members.filter((m) => m.role === 'member');
        if (resettableMembers.length > 0) {
          setQuickResetMemberId((prev) =>
            prev && resettableMembers.some((m) => m.id === prev) ? prev : resettableMembers[0].id
          );
          setExportMemberId((prev) =>
            prev && data.members.some((m) => m.id === prev) ? prev : data.members[0].id
          );
        }
        if (data.groups.length > 0) {
          setExportGroupName((prev) =>
            prev && data.groups.some((g) => g.groupName === prev) ? prev : data.groups[0].groupName
          );
        }
      } catch (err) {
        const message = err instanceof ApiError ? err.message : 'Unable to load organization data.';
        setErrorMessage(message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadOverview(range, false);
  }, [range, loadOverview]);

  const openMemberInspector = useCallback(async (member: OrgMemberAnalyticsRow) => {
    setInspectedMember(member);
    setMemberHistory(null);
    setLoadingHistory(true);
    try {
      const data = await fetchOrgMemberRuns(member.id);
      setMemberHistory(data);
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : 'Unable to load member history.');
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  const handleResetPassword = useCallback(
    async (member: OrgMemberAnalyticsRow) => {
      if (member.role !== 'member') return;
      setResettingUserId(member.id);
      setErrorMessage(null);
      try {
        const { credential } = await resetOrgMemberPassword(member.id);
        setCredentialModal({
          title: 'Member Password Reset',
          subtitle: `New one-time password generated for ${member.name}. Previous active sessions were signed out immediately.`,
          credentials: [credential],
        });
        showToast(`Reset password for ${member.name}`);
      } catch (err) {
        setErrorMessage(err instanceof ApiError ? err.message : 'Unable to reset member password.');
      } finally {
        setResettingUserId(null);
      }
    },
    [showToast]
  );

  const handleQuickResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview || !quickResetMemberId) return;
    const member = overview.members.find((m) => m.id === quickResetMemberId && m.role === 'member');
    if (!member) return;
    setQuickResetBusy(true);
    await handleResetPassword(member);
    setQuickResetBusy(false);
  };

  const handleSaveGroup = async (member: OrgMemberAnalyticsRow) => {
    setSavingGroupId(member.id);
    setErrorMessage(null);
    try {
      await updateOrgMemberGroup(member.id, editingGroupDraft.trim());
      setEditingGroupMemberId(null);
      setEditingGroupDraft('');
      showToast(`Updated cohort for ${member.name}`);
      await loadOverview(range, true);
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : 'Unable to update cohort group.');
    } finally {
      setSavingGroupId(null);
    }
  };

  const handleRunExport = useCallback(
    async (options: {
      format: 'csv' | 'json' | 'pdf';
      scope: 'summary' | 'runs';
      group?: string;
      memberId?: string;
      key: string;
    }) => {
      if (!overview) return;
      setExportBusy(options.key);
      setErrorMessage(null);
      try {
        if (options.format === 'pdf') {
          if (options.memberId) {
            const member = overview.members.find((m) => m.id === options.memberId);
            if (!member) throw new Error('Member not found.');
            const history =
              memberHistory && memberHistory.member.id === member.id
                ? memberHistory
                : await fetchOrgMemberRuns(member.id);
            const cohort = overview.groups.find(
              (g) => g.groupName === (member.groupName || 'Unassigned')
            );
            const benchmarkByGame = {
              motion:
                cohort && cohort.gameAverages.motion > 0
                  ? cohort.gameAverages.motion
                  : overview.gameBreakdown.find((g) => g.gameId === 'motion')?.avgScore ?? 0,
              deductive:
                cohort && cohort.gameAverages.deductive > 0
                  ? cohort.gameAverages.deductive
                  : overview.gameBreakdown.find((g) => g.gameId === 'deductive')?.avgScore ?? 0,
              inductive:
                cohort && cohort.gameAverages.inductive > 0
                  ? cohort.gameAverages.inductive
                  : overview.gameBreakdown.find((g) => g.gameId === 'inductive')?.avgScore ?? 0,
              switch:
                cohort && cohort.gameAverages.switch > 0
                  ? cohort.gameAverages.switch
                  : overview.gameBreakdown.find((g) => g.gameId === 'switch')?.avgScore ?? 0,
              grid:
                cohort && cohort.gameAverages.grid > 0
                  ? cohort.gameAverages.grid
                  : overview.gameBreakdown.find((g) => g.gameId === 'grid')?.avgScore ?? 0,
            };
            downloadMemberPdf(
              overview.organization.name,
              member,
              history.runs,
              benchmarkByGame,
              cohort ? `${cohort.groupName} Avg` : 'Org Avg'
            );
          } else {
            downloadOrgSummaryPdf(overview, options.group || undefined);
          }
          showToast('PDF report downloaded');
        } else {
          await downloadOrgExport({
            format: options.format,
            scope: options.scope,
            group: options.group || undefined,
            memberId: options.memberId || undefined,
          });
          showToast(`${options.format.toUpperCase()} report downloaded`);
        }
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to export report.');
      } finally {
        setExportBusy(null);
      }
    },
    [overview, memberHistory, showToast]
  );

  const handleQuickExportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleRunExport({
      format: quickExportFormat,
      scope: 'summary',
      group: quickExportGroup || undefined,
      key: 'quick-export',
    });
  };

  const resettableMembers = useMemo(
    () => (overview?.members ?? []).filter((m) => m.role === 'member'),
    [overview]
  );

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = (overview?.members ?? []).filter((m) => {
      if (selectedGroupFilter !== 'ALL') {
        const label = m.groupName || 'Unassigned';
        if (label !== selectedGroupFilter) return false;
      }
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        (m.groupName || 'unassigned').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (memberSort === 'score') {
        return b.avgScore - a.avgScore || b.runsPlayed - a.runsPlayed || a.name.localeCompare(b.name);
      }
      if (memberSort === 'runs') {
        return b.runsPlayed - a.runsPlayed || b.avgScore - a.avgScore || a.name.localeCompare(b.name);
      }
      return a.name.localeCompare(b.name);
    });
  }, [overview, selectedGroupFilter, searchQuery, memberSort]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (overview?.groups ?? []).filter((g) => !q || g.groupName.toLowerCase().includes(q));
  }, [overview, searchQuery]);

  const weeklyDelta = useMemo(() => {
    if (!overview) return 0;
    return overview.metrics.runsLast7Days - overview.metrics.runsPrev7Days;
  }, [overview]);

  const navItems: Array<{ id: PortalTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Overview', icon: <LayoutGrid className="w-[18px] h-[18px]" /> },
    { id: 'members', label: 'Members', icon: <Users className="w-[18px] h-[18px]" /> },
    { id: 'groups', label: 'Cohorts', icon: <FolderKanban className="w-[18px] h-[18px]" /> },
    { id: 'exports', label: 'Exports', icon: <Download className="w-[18px] h-[18px]" /> },
  ];

  const inputClass =
    'h-11 rounded-2xl bg-[#F4F6F9] dark:bg-[#1E1E1E] border border-[#E5E8EE] dark:border-white/[0.11] px-4 text-sm text-[#111315] dark:text-white placeholder:text-[#8A94A6] dark:placeholder:text-[#7E8590] focus:outline-none focus:border-[#10B981] focus:ring-2 focus:ring-[#10B981]/20 transition-[border-color,box-shadow] duration-150';

  return (
    <div className="min-h-screen w-full bg-[#F5F7FA] dark:bg-[#181818] text-[#111315] dark:text-[#F1F3F4] flex">
      {/* Slim Left Curved Vertical Icon Rail */}
      <aside className="hidden md:flex flex-col items-center w-[76px] shrink-0 py-5 bg-white dark:bg-[#202020] border-r border-[#E8ECF2] dark:border-white/[0.08] sticky top-0 h-screen">
        <button
          type="button"
          onClick={onBackToLanding}
          title="Cognitive Arena"
          className="w-11 h-11 rounded-2xl flex items-center justify-center hover:bg-[#F4F6F9] dark:hover:bg-white/[0.06] transition-colors"
        >
          <BrandLogo size="sm" />
        </button>

        <div className="mt-7 flex flex-col items-center gap-2.5 flex-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setInspectedMember(null);
                }}
                title={item.label}
                aria-label={item.label}
                className={`relative w-11 h-11 rounded-2xl flex items-center justify-center transition-all duration-200 ${
                  active
                    ? 'bg-gradient-to-br from-[#10B981] to-[#22C55E] text-white shadow-[0_8px_20px_rgba(16,185,129,0.34)]'
                    : 'text-[#6B7280] dark:text-[#9AA0A6] hover:bg-[#F3F5F8] dark:hover:bg-white/[0.06] hover:text-[#111315] dark:hover:text-white'
                }`}
              >
                {item.icon}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenGamesHub}
            title="Open Games Hub"
            aria-label="Open Games Hub"
            className="w-11 h-11 rounded-2xl text-[#6B7280] dark:text-[#9AA0A6] hover:bg-[#F3F5F8] dark:hover:bg-white/[0.06] hover:text-[#111315] dark:hover:text-white flex items-center justify-center transition-colors"
          >
            <Gamepad2 className="w-[18px] h-[18px]" />
          </button>
          <button
            type="button"
            onClick={onSignOut}
            title="Sign Out"
            aria-label="Sign Out"
            className="w-11 h-11 rounded-2xl text-[#6B7280] dark:text-[#9AA0A6] hover:bg-[#FEE2E2]/60 dark:hover:bg-red-500/15 hover:text-[#DC2626] dark:hover:text-red-400 flex items-center justify-center transition-colors"
          >
            <LogOut className="w-[18px] h-[18px]" />
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Curved Top Bar */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-7 bg-white/90 dark:bg-[#202020]/90 backdrop-blur-md border-b border-[#E8ECF2] dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-[440px]">
            <button
              type="button"
              onClick={onBackToLanding}
              className="md:hidden shrink-0"
              aria-label="Back to landing"
            >
              <BrandLogo size="sm" />
            </button>

            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-[#8A94A6] dark:text-[#7E8590] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search members, emails, or cohorts..."
                className="w-full h-10 pl-10 pr-4 rounded-full bg-[#F4F6F9] dark:bg-[#2A2A2A] border border-transparent focus:border-[#10B981]/50 text-xs sm:text-sm text-[#111315] dark:text-white placeholder:text-[#8A94A6] dark:placeholder:text-[#7E8590] focus:outline-none transition-[border-color,box-shadow] duration-150"
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadOverview(range, true)}
              disabled={refreshing}
              title="Refresh data"
              className="h-9 w-9 rounded-full border border-[#E5E8EE] dark:border-white/[0.12] bg-white dark:bg-[#282828] hover:bg-[#F4F6F9] dark:hover:bg-white/[0.08] flex items-center justify-center text-[#5F6368] dark:text-[#9AA0A6] transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#10B981]' : ''}`} />
            </button>

            <button
              type="button"
              onClick={onOpenGamesHub}
              className="hidden sm:inline-flex h-9 px-3.5 rounded-full border border-[#E5E8EE] dark:border-white/[0.12] bg-white dark:bg-[#282828] hover:bg-[#F4F6F9] dark:hover:bg-white/[0.08] text-xs font-medium text-[#111315] dark:text-white items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Gamepad2 className="w-3.5 h-3.5 text-[#10B981]" />
              <span>Games Hub</span>
            </button>

            <ThemeToggleButton theme={theme} onToggleTheme={onToggleTheme} />

            <div className="hidden lg:flex items-center gap-2.5 pl-2 ml-1 border-l border-[#E8ECF2] dark:border-white/[0.1]">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#10B981] to-[#059669] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {(authUser.name || authUser.email).slice(0, 2).toUpperCase()}
              </div>
              <div className="leading-tight min-w-0">
                <div className="text-xs font-semibold text-[#111315] dark:text-white truncate max-w-[150px]">
                  {authUser.name || 'Org Admin'}
                </div>
                <div className="text-[11px] text-[#6B7280] dark:text-[#9AA0A6] truncate max-w-[150px]">
                  {overview?.organization.name || authUser.orgName || 'Organization Admin'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              className="h-9 px-3.5 rounded-full border border-[#E5E8EE] dark:border-white/[0.12] bg-white dark:bg-[#282828] hover:bg-[#F4F6F9] dark:hover:bg-white/[0.08] text-xs font-medium text-[#3C4043] dark:text-[#E8EAED] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        {/* Mobile Nav Strip */}
        <div className="md:hidden px-4 py-2.5 bg-white dark:bg-[#202020] border-b border-[#E8ECF2] dark:border-white/[0.08] flex items-center gap-1.5 overflow-x-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setInspectedMember(null);
                }}
                className={`px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-gradient-to-r from-[#10B981] to-[#22C55E] text-white'
                    : 'bg-[#F4F6F9] dark:bg-[#2A2A2A] text-[#5F6368] dark:text-[#9AA0A6]'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Main Workspace Canvas */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-7 lg:px-10 py-6 sm:py-8 space-y-6">
          {/* Status Notifications */}
          {errorMessage && (
            <div
              role="alert"
              className="rounded-2xl bg-[#FEF2F2] dark:bg-red-500/12 border border-[#FECACA] dark:border-red-500/25 px-4 py-3 text-xs sm:text-sm text-[#B91C1C] dark:text-red-300 flex items-center justify-between gap-3"
            >
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="text-xs font-semibold underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {toastMessage && (
            <div className="rounded-2xl bg-[#ECFDF5] dark:bg-emerald-500/12 border border-[#A7F3D0] dark:border-emerald-500/25 px-4 py-3 text-xs sm:text-sm text-[#065F46] dark:text-emerald-300 flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{toastMessage}</span>
            </div>
          )}

          {loading && !overview ? (
            <div className="rounded-[28px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-12 flex flex-col items-center justify-center gap-3 text-sm text-[#6B7280] dark:text-[#9AA0A6]">
              <Loader2 className="w-6 h-6 animate-spin text-[#10B981]" />
              <span>Loading organization analytics...</span>
            </div>
          ) : overview && inspectedMember ? (
            <CandidateAnalyticsView
              overview={overview}
              member={
                overview.members.find((m) => m.id === inspectedMember.id) ?? inspectedMember
              }
              history={memberHistory}
              loadingHistory={loadingHistory}
              theme={theme}
              exportBusy={exportBusy}
              resettingUserId={resettingUserId}
              onBack={() => setInspectedMember(null)}
              onExport={(fmt) =>
                void handleRunExport({
                  format: fmt,
                  scope: fmt === 'pdf' ? 'summary' : 'runs',
                  memberId: inspectedMember.id,
                  key: `member-${fmt}-${inspectedMember.id}`,
                })
              }
              onResetPassword={() => void handleResetPassword(inspectedMember)}
            />
          ) : overview ? (
            <>
              {/* Page Title & Organization Seat Summary */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#6B7280] dark:text-[#9AA0A6]">
                    <Building2 className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                    <span>Organization Portal</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {overview.organization.activeSeatsUsed}/{overview.organization.seatLimit} seats active
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {overview.metrics.cohortCount}{' '}
                      {overview.metrics.cohortCount === 1 ? 'cohort' : 'cohorts'}
                    </span>
                  </div>
                  <h1 className="mt-1 text-2xl sm:text-[30px] font-semibold tracking-[-0.03em] text-[#111315] dark:text-white">
                    {activeTab === 'overview' && overview.organization.name}
                    {activeTab === 'members' && 'Members & Individual Progress'}
                    {activeTab === 'groups' && 'Cohort Groups'}
                    {activeTab === 'exports' && 'Export Center'}
                  </h1>
                </div>

                {/* Quick View Switcher / Summary Action */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={async () => {
                      setTemplateBusy(true);
                      try {
                        await downloadMemberTemplateSheet(overview.organization.name);
                        showToast('Member onboarding template (.xlsx) downloaded.');
                      } catch {
                        setErrorMessage('Unable to generate member template spreadsheet.');
                      } finally {
                        setTemplateBusy(false);
                      }
                    }}
                    disabled={templateBusy}
                    className="h-10 px-4 rounded-full border border-[#E5E8EE] dark:border-white/[0.12] bg-white dark:bg-[#242424] hover:bg-[#F4F6F9] dark:hover:bg-white/[0.08] text-xs font-semibold text-[#111315] dark:text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    {templateBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#10B981]" />
                    ) : (
                      <FileSpreadsheet className="w-3.5 h-3.5 text-[#10B981]" />
                    )}
                    <span>Member Template</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleRunExport({
                        format: 'pdf',
                        scope: 'summary',
                        key: 'header-pdf',
                      })
                    }
                    disabled={exportBusy === 'header-pdf'}
                    className="h-10 px-4 rounded-full border border-[#E5E8EE] dark:border-white/[0.12] bg-white dark:bg-[#242424] hover:bg-[#F4F6F9] dark:hover:bg-white/[0.08] text-xs font-semibold text-[#111315] dark:text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#10B981]" />
                    <span>PDF Report</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleRunExport({
                        format: 'csv',
                        scope: 'summary',
                        key: 'header-csv',
                      })
                    }
                    disabled={exportBusy === 'header-csv'}
                    className="h-10 px-4 rounded-full bg-gradient-to-r from-[#10B981] to-[#22C55E] hover:brightness-105 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-[0_8px_20px_rgba(16,185,129,0.28)] whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>

              {/* ======================== TAB 1: OVERVIEW ======================== */}
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* Folder-Tabbed Curved Quick Action Surface */}
                  <div>
                    <div className="inline-flex items-end gap-1 pl-2">
                      <button
                        type="button"
                        onClick={() => setQuickMode('export')}
                        className={`px-5 py-2.5 rounded-t-[18px] text-xs font-semibold transition-colors whitespace-nowrap ${
                          quickMode === 'export'
                            ? 'bg-white dark:bg-[#222222] text-[#111315] dark:text-white border-t border-x border-[#E8ECF2] dark:border-white/[0.08]'
                            : 'bg-[#EAEFF5] dark:bg-[#1C1C1C] text-[#6B7280] dark:text-[#9AA0A6] hover:text-[#111315] dark:hover:text-white'
                        }`}
                      >
                        Quick Export
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuickMode('reset')}
                        className={`px-5 py-2.5 rounded-t-[18px] text-xs font-semibold transition-colors whitespace-nowrap ${
                          quickMode === 'reset'
                            ? 'bg-white dark:bg-[#222222] text-[#111315] dark:text-white border-t border-x border-[#E8ECF2] dark:border-white/[0.08]'
                            : 'bg-[#EAEFF5] dark:bg-[#1C1C1C] text-[#6B7280] dark:text-[#9AA0A6] hover:text-[#111315] dark:hover:text-white'
                        }`}
                      >
                        Reset Member Password
                      </button>
                    </div>

                    <div className="rounded-[24px] rounded-tl-none bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-5 sm:p-6 shadow-[0_8px_30px_rgba(17,19,21,0.03)]">
                      {quickMode === 'export' ? (
                        <form
                          onSubmit={handleQuickExportSubmit}
                          className="grid grid-cols-1 md:grid-cols-[1fr_220px_auto] gap-3 items-end"
                        >
                          <div>
                            <label className="block text-xs font-medium text-[#6B7280] dark:text-[#9AA0A6] mb-1.5">
                              Cohort Scope
                            </label>
                            <SelectDropdown
                              value={quickExportGroup}
                              onChange={setQuickExportGroup}
                              ariaLabel="Cohort Scope"
                              options={[
                                {
                                  value: '',
                                  label: 'All Organization Members',
                                  meta: `${overview.members.length} members`,
                                },
                                ...overview.groups.map((g) => ({
                                  value: g.groupName,
                                  label: g.groupName,
                                  meta: `${g.memberCount} ${g.memberCount === 1 ? 'member' : 'members'}`,
                                })),
                              ]}
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-[#6B7280] dark:text-[#9AA0A6] mb-1.5">
                              File Format
                            </label>
                            <SelectDropdown
                              value={quickExportFormat}
                              onChange={(val) =>
                                setQuickExportFormat(val as 'csv' | 'json' | 'pdf')
                              }
                              ariaLabel="File Format"
                              options={[
                                { value: 'csv', label: 'Spreadsheet (CSV)', meta: '.csv' },
                                { value: 'json', label: 'Structured Data (JSON)', meta: '.json' },
                                { value: 'pdf', label: 'Executive Report (PDF)', meta: '.pdf' },
                              ]}
                            />
                          </div>

                          <button
                            type="submit"
                            disabled={exportBusy === 'quick-export'}
                            className="h-11 px-6 rounded-full bg-gradient-to-r from-[#10B981] to-[#22C55E] hover:brightness-105 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_10px_24px_rgba(16,185,129,0.30)] disabled:opacity-60 whitespace-nowrap"
                          >
                            {exportBusy === 'quick-export' ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Download className="w-4 h-4" />
                            )}
                            <span>Download Report</span>
                          </button>
                        </form>
                      ) : (
                        <form
                          onSubmit={handleQuickResetSubmit}
                          className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 items-end"
                        >
                          <div>
                            <label className="block text-xs font-medium text-[#6B7280] dark:text-[#9AA0A6] mb-1.5">
                              Select Organization Member
                            </label>
                            <SelectDropdown
                              value={quickResetMemberId}
                              onChange={setQuickResetMemberId}
                              disabled={resettableMembers.length === 0}
                              searchable
                              searchPlaceholder="Search member by name, email, or cohort..."
                              placeholder="No organization members provisioned yet"
                              ariaLabel="Select Organization Member"
                              options={resettableMembers.map((m) => ({
                                value: m.id,
                                label: m.name,
                                subtitle: m.email,
                                meta: m.groupName || 'Unassigned',
                              }))}
                            />
                          </div>

                          <button
                            type="submit"
                            disabled={quickResetBusy || resettableMembers.length === 0}
                            className="h-11 px-6 rounded-full bg-gradient-to-r from-[#10B981] to-[#22C55E] hover:brightness-105 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_10px_24px_rgba(16,185,129,0.30)] disabled:opacity-60 whitespace-nowrap"
                          >
                            {quickResetBusy ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <KeyRound className="w-4 h-4" />
                            )}
                            <span>Reset Password</span>
                          </button>
                        </form>
                      )}
                    </div>
                  </div>

                  {/* Organization Assessment Activity Curved Chart Surface */}
                  {(() => {
                    const selectedSlice =
                      activityCohort !== 'ALL'
                        ? overview.cohortActivity?.[activityCohort] ?? null
                        : null;
                    const displayRuns = selectedSlice
                      ? selectedSlice.totalRuns
                      : overview.metrics.totalRuns;
                    const displayDelta = selectedSlice
                      ? selectedSlice.runsLast7Days - selectedSlice.runsPrev7Days
                      : weeklyDelta;
                    const displayAvg = selectedSlice
                      ? selectedSlice.avgScore
                      : overview.metrics.avgScore;
                    const displayPeak = selectedSlice
                      ? selectedSlice.topScore
                      : overview.metrics.topScore;
                    const displayPart = selectedSlice
                      ? selectedSlice.participatingMembers
                      : overview.metrics.participatingMembers;
                    const displayMembers = selectedSlice
                      ? selectedSlice.totalMembers
                      : overview.metrics.totalMembers;
                    const displaySeries = selectedSlice
                      ? selectedSlice.activitySeries
                      : overview.activitySeries;

                    return (
                      <section className="rounded-[28px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-6 sm:p-7 shadow-[0_8px_30px_rgba(17,19,21,0.03)]">
                        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                          <div>
                            <div className="flex items-center gap-2 text-xs text-[#6B7280] dark:text-[#9AA0A6]">
                              <Activity className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                              <span>
                                Organization Assessment Activity
                                {activityCohort !== 'ALL' ? ` · ${activityCohort}` : ''}
                              </span>
                            </div>
                            <div className="mt-2 flex flex-wrap items-baseline gap-x-5 gap-y-1">
                              <span className="text-3xl sm:text-[34px] font-semibold tracking-tight font-mono tabular-nums text-[#111315] dark:text-white">
                                {displayRuns}
                              </span>
                              <span className="text-sm text-[#6B7280] dark:text-[#9AA0A6]">
                                {activityCohort === 'ALL'
                                  ? 'total runs completed'
                                  : `runs in ${activityCohort}`}
                              </span>
                              <span className="text-xs font-mono tabular-nums text-[#10B981] dark:text-[#34D399]">
                                {displayDelta >= 0 ? '+' : ''}
                                {displayDelta} vs prior 7d
                              </span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6B7280] dark:text-[#9AA0A6] font-mono tabular-nums">
                              <span>Avg score {displayAvg}/100</span>
                              <span aria-hidden="true">·</span>
                              <span>Peak {displayPeak}/100</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                Participating {displayPart}/{displayMembers}
                              </span>
                            </div>
                          </div>

                          {/* Right Controls: Timeframe Switch + Cohort Dropdown stacked cleanly */}
                          <div className="flex flex-col sm:items-end gap-2.5 self-start lg:self-auto">
                            <div className="inline-flex items-center p-1 rounded-full bg-[#F4F6F9] dark:bg-[#1A1A1A] border border-[#E8ECF2] dark:border-white/[0.08]">
                              {(['7d', '30d', '90d', 'all'] as ActivityRange[]).map((r) => (
                                <button
                                  key={r}
                                  type="button"
                                  onClick={() => setRange(r)}
                                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                                    range === r
                                      ? 'bg-gradient-to-r from-[#10B981] to-[#22C55E] text-white shadow-xs'
                                      : 'text-[#6B7280] dark:text-[#9AA0A6] hover:text-[#111315] dark:hover:text-white'
                                  }`}
                                >
                                  {r.toUpperCase()}
                                </button>
                              ))}
                            </div>

                            <SelectDropdown
                              value={activityCohort}
                              onChange={setActivityCohort}
                              size="sm"
                              align="right"
                              icon={<FolderKanban className="w-3.5 h-3.5" />}
                              className="w-full sm:w-60"
                              ariaLabel="Filter activity chart by cohort"
                              options={[
                                {
                                  value: 'ALL',
                                  label: 'All Cohorts',
                                  meta: `${overview.metrics.totalRuns} runs`,
                                },
                                ...overview.groups.map((g) => ({
                                  value: g.groupName,
                                  label: g.groupName,
                                  subtitle: `${g.activeParticipants}/${g.memberCount} active`,
                                  meta: `${g.totalRuns} runs`,
                                })),
                              ]}
                            />
                          </div>
                        </div>

                        <div className="mt-5">
                          <ActivityAreaChart points={displaySeries} theme={theme} />
                        </div>
                      </section>
                    );
                  })()}

                  {/* 5-Game Competency Strip */}
                  <section className="rounded-[26px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-5 sm:p-6">
                    <div className="flex items-center justify-between gap-4 mb-4">
                      <h2 className="text-base font-semibold text-[#111315] dark:text-white">
                        5-Game Competency Benchmarks
                      </h2>
                      <span className="text-xs text-[#6B7280] dark:text-[#9AA0A6]">
                        Organization-wide module averages
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                      {overview.gameBreakdown.map((item) => {
                        const meta = GAME_META[item.gameId];
                        return (
                          <div
                            key={item.gameId}
                            className="rounded-2xl bg-[#F7F9FC] dark:bg-[#1C1C1C] px-4 py-3.5 flex flex-col justify-between gap-2.5"
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-[#111315] dark:text-white">
                                {meta.title}
                              </span>
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: meta.accent }}
                                aria-hidden="true"
                              />
                            </div>
                            <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                              <span className="text-2xl font-semibold text-[#111315] dark:text-white">
                                {item.runsPlayed > 0 ? item.avgScore : '—'}
                              </span>
                              {item.runsPlayed > 0 && (
                                <span className="text-xs text-[#6B7280] dark:text-[#9AA0A6]">
                                  /100
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#6B7280] dark:text-[#9AA0A6] font-mono tabular-nums">
                              {item.runsPlayed} {item.runsPlayed === 1 ? 'run' : 'runs'} · Best{' '}
                              {item.runsPlayed > 0 ? item.bestScore : '—'}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* Horizontal Curved Cohort Summary Rows */}
                  <section className="space-y-3">
                    <div className="flex items-center justify-between gap-4 px-1">
                      <h2 className="text-base font-semibold text-[#111315] dark:text-white">
                        Cohort Performance Summary
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('groups')}
                        className="text-xs font-semibold text-[#10B981] hover:underline inline-flex items-center gap-1"
                      >
                        <span>View all cohorts</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {overview.groups.length === 0 ? (
                      <div className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-8 text-center text-sm text-[#6B7280] dark:text-[#9AA0A6]">
                        No members provisioned in this organization yet.
                      </div>
                    ) : (
                      overview.groups.map((group) => (
                        <div
                          key={group.groupName}
                          className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] px-5 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-[#10B981]/40 transition-colors"
                        >
                          <div className="min-w-[180px]">
                            <div className="text-sm font-semibold text-[#111315] dark:text-white">
                              {group.groupName}
                            </div>
                            <div className="mt-0.5 text-xs text-[#6B7280] dark:text-[#9AA0A6] font-mono tabular-nums">
                              {group.activeParticipants}/{group.memberCount} participating
                            </div>
                          </div>

                          <div className="grid grid-cols-3 sm:grid-cols-6 gap-4 flex-1 text-xs font-mono tabular-nums">
                            <div>
                              <div className="text-[#6B7280] dark:text-[#9AA0A6] font-sans">Runs</div>
                              <div className="mt-0.5 text-sm font-semibold text-[#111315] dark:text-white">
                                {group.totalRuns}
                              </div>
                            </div>
                            <div>
                              <div className="text-[#6B7280] dark:text-[#9AA0A6] font-sans">Avg</div>
                              <div className="mt-0.5 text-sm font-semibold text-[#10B981] dark:text-[#34D399]">
                                {group.totalRuns > 0 ? `${group.avgScore}/100` : '—'}
                              </div>
                            </div>
                            <div>
                              <div className="text-[#6B7280] dark:text-[#9AA0A6] font-sans">Peak</div>
                              <div className="mt-0.5 text-sm font-semibold text-[#111315] dark:text-white">
                                {group.totalRuns > 0 ? `${group.bestScore}/100` : '—'}
                              </div>
                            </div>
                            {(['motion', 'deductive', 'grid'] as GameId[]).map((gId) => (
                              <div key={gId} className="hidden sm:block">
                                <div className="text-[#6B7280] dark:text-[#9AA0A6] font-sans">
                                  {GAME_META[gId].title}
                                </div>
                                <div className="mt-0.5 text-sm font-semibold text-[#111315] dark:text-white">
                                  {group.gameAverages[gId] > 0 ? group.gameAverages[gId] : '—'}
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedGroupFilter(group.groupName);
                                setActiveTab('members');
                              }}
                              className="h-9 px-3.5 rounded-full border border-[#E5E8EE] dark:border-white/[0.12] bg-[#F7F9FC] dark:bg-[#2A2A2A] hover:bg-[#ECFDF5] dark:hover:bg-emerald-500/15 text-xs font-semibold text-[#111315] dark:text-white inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <span>Inspect</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleRunExport({
                                  format: 'csv',
                                  scope: 'summary',
                                  group: group.groupName,
                                  key: `row-csv-${group.groupName}`,
                                })
                              }
                              disabled={exportBusy === `row-csv-${group.groupName}`}
                              className="h-9 px-3.5 rounded-full border border-[#E5E8EE] dark:border-white/[0.12] bg-white dark:bg-[#282828] hover:bg-[#F4F6F9] dark:hover:bg-white/[0.08] text-xs font-medium text-[#3C4043] dark:text-[#E8EAED] inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>CSV</span>
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </section>
                </div>
              )}

              {/* ======================== TAB 2: MEMBERS ======================== */}
              {activeTab === 'members' && (
                <div className="space-y-5">
                  {/* Cohort Filter Strip + Sort Control */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      <button
                        type="button"
                        onClick={() => setSelectedGroupFilter('ALL')}
                        className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          selectedGroupFilter === 'ALL'
                            ? 'bg-gradient-to-r from-[#10B981] to-[#22C55E] text-white'
                            : 'bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#111315] dark:hover:text-white'
                        }`}
                      >
                        All ({overview.members.length})
                      </button>
                      {overview.groups.map((g) => (
                        <button
                          key={g.groupName}
                          type="button"
                          onClick={() => setSelectedGroupFilter(g.groupName)}
                          className={`px-4 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            selectedGroupFilter === g.groupName
                              ? 'bg-gradient-to-r from-[#10B981] to-[#22C55E] text-white'
                              : 'bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#111315] dark:hover:text-white'
                          }`}
                        >
                          {g.groupName} ({g.memberCount})
                        </button>
                      ))}
                    </div>

                    <div className="inline-flex items-center p-1 rounded-full bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] self-start shrink-0">
                      {(
                        [
                          { id: 'score', label: 'Top Score' },
                          { id: 'runs', label: 'Most Runs' },
                          { id: 'name', label: 'Name' },
                        ] as Array<{ id: MemberSort; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setMemberSort(opt.id)}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap ${
                            memberSort === opt.id
                              ? 'bg-[#111315] dark:bg-[#3A3A3A] text-white'
                              : 'text-[#6B7280] dark:text-[#9AA0A6] hover:text-[#111315] dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Curved Member Rows */}
                  {filteredMembers.length === 0 ? (
                    <div className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] p-10 text-center text-sm text-[#6B7280] dark:text-[#9AA0A6]">
                      No members match your current filter or search query.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredMembers.map((member) => {
                        const isEditingGroup = editingGroupMemberId === member.id;
                        return (
                          <div
                            key={member.id}
                            className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8ECF2] dark:border-white/[0.08] px-5 sm:px-6 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4 hover:border-[#10B981]/35 transition-colors"
                          >
                            {/* Identity & Inline Cohort Assignment */}
                            <div className="min-w-0 xl:w-[270px]">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold text-[#111315] dark:text-white truncate">
                                  {member.name}
                                </span>
                                <span className="text-[11px] text-[#6B7280] dark:text-[#9AA0A6] shrink-0">
                                  · {member.role === 'org_admin' ? 'Admin' : 'Member'}
                                  {!member.isActive ? ' · Disabled' : ''}
                                </span>
                              </div>
                              <div className="mt-0.5 text-xs font-mono text-[#6B7280] dark:text-[#9AA0A6] truncate">
                                {member.email}
                              </div>

                              <div className="mt-2 flex items-center gap-2">
                                {isEditingGroup ? (
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={editingGroupDraft}
                                      onChange={(e) => setEditingGroupDraft(e.target.value)}
                                      placeholder="e.g. Batch A"
                                      maxLength={60}
                                      className="h-8 w-36 rounded-full bg-[#F4F6F9] dark:bg-[#1A1A1A] border border-[#10B981] px-3 text-xs text-[#111315] dark:text-white focus:outline-none transition-[border-color,box-shadow] duration-150"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => void handleSaveGroup(member)}
                                      disabled={savingGroupId === member.id}
                                      className="h-8 px-3 rounded-full bg-[#10B981] text-white text-xs font-semibold"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingGroupMemberId(null)}
                                      className="h-8 px-2 text-xs text-[#6B7280]"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2 text-xs text-[#5F6368] dark:text-[#9AA0A6]">
                                    <span>Cohort: {member.groupName || 'Unassigned'}</span>
                                    {member.role === 'member' && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingGroupMemberId(member.id);
                                          setEditingGroupDraft(member.groupName);
                                        }}
                                        className="text-[#10B981] hover:underline inline-flex items-center gap-1 font-medium"
                                      >
                                        <Tag className="w-3 h-3" />
                                        <span>Edit</span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* 5-Game Compact Score Matrix */}
                            <div className="grid grid-cols-5 sm:grid-cols-7 gap-2.5 flex-1 text-xs font-mono tabular-nums">
                              <div>
                                <div className="text-[#6B7280] dark:text-[#9AA0A6] font-sans">Avg</div>
                                <div className="mt-0.5 text-sm font-semibold text-[#10B981] dark:text-[#34D399]">
                                  {member.runsPlayed > 0 ? member.avgScore : '—'}
                                </div>
                              </div>
                              <div>
                                <div className="text-[#6B7280] dark:text-[#9AA0A6] font-sans">Runs</div>
                                <div className="mt-0.5 text-sm font-semibold text-[#111315] dark:text-white">
                                  {member.runsPlayed}
                                </div>
                              </div>
                              {GAME_ORDER.map((gId) => {
                                const st = member.gameStats[gId];
                                return (
                                  <div key={gId}>
                                    <div className="text-[#6B7280] dark:text-[#9AA0A6] font-sans">
                                      {GAME_META[gId].short}
                                    </div>
                                    <div className="mt-0.5 text-sm font-semibold text-[#111315] dark:text-white">
                                      {st.runsPlayed > 0 ? st.bestScore : '—'}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>

                            {/* Member Actions */}
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => void openMemberInspector(member)}
                                className="h-9 px-3.5 rounded-full border border-[#E5E8EE] dark:border-white/[0.12] bg-[#F7F9FC] dark:bg-[#2A2A2A] hover:bg-[#ECFDF5] dark:hover:bg-emerald-500/15 text-xs font-semibold text-[#111315] dark:text-white inline-flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <span>Inspect</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>

                              {member.role === 'member' && (
                                <button
                                  type="button"
                                  onClick={() => void handleResetPassword(member)}
                                  disabled={resettingUserId === member.id}
                                  className="h-9 px-3.5 rounded-full border border-[#E5E8EE] dark:border-white/[0.12] bg-white dark:bg-[#282828] hover:bg-[#F4F6F9] dark:hover:bg-white/[0.08] text-xs font-medium text-[#3C4043] dark:text-[#E8EAED] inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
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
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* ======================== TAB 3: COHORT GROUPS ======================== */}
              {activeTab === 'groups' && (
                <CohortGroupsView
                  overview={overview}
                  filteredGroups={filteredGroups}
                  theme={theme}
                  exportBusy={exportBusy}
                  onViewMembers={(groupName) => {
                    setSelectedGroupFilter(groupName);
                    setActiveTab('members');
                  }}
                  onInspectMember={(member) => void openMemberInspector(member)}
                  onExportCohort={(format, groupName) =>
                    void handleRunExport({
                      format,
                      scope: 'summary',
                      group: groupName,
                      key: `grp-${format}-${groupName}`,
                    })
                  }
                />
              )}

              {/* ======================== TAB 4: EXPORT CENTER ======================== */}
              {activeTab === 'exports' && (
                <ExportStudioView
                  overview={overview}
                  exportScopeType={exportScopeType}
                  exportGroupName={exportGroupName}
                  exportMemberId={exportMemberId}
                  exportGranularity={exportGranularity}
                  exportBusy={exportBusy}
                  onChangeScopeType={setExportScopeType}
                  onChangeGroupName={setExportGroupName}
                  onChangeMemberId={setExportMemberId}
                  onChangeGranularity={setExportGranularity}
                  onRunExport={(opts) => void handleRunExport(opts)}
                />
              )}
            </>
          ) : null}
        </main>
      </div>

      {/* One-Time Credential Sheet Modal */}
      {credentialModal && (
        <CredentialSheetModal
          title={credentialModal.title}
          subtitle={credentialModal.subtitle}
          credentials={credentialModal.credentials}
          onClose={() => setCredentialModal(null)}
        />
      )}
    </div>
  );
};
