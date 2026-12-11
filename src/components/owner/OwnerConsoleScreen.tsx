import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Archive,
  Building2,
  Check,
  Clock,
  FileSpreadsheet,
  Gamepad2,
  Inbox,
  KeyRound,
  LayoutGrid,
  Loader2,
  LogOut,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  AuthSessionUser,
  InquiryStatus,
  OneTimeCredential,
  OwnerInquiryRecord,
  OwnerManagedUser,
  OwnerOrganizationRow,
  OwnerOverviewResponse,
  ThemeMode,
} from '../../types/platform';
import {
  ApiError,
  createOwnerOrganization,
  fetchOwnerOrgUsers,
  fetchOwnerOverview,
  issueOwnerDemoAccount,
  provisionOwnerOrgUsers,
  resetOwnerUserPassword,
  updateOwnerInquiryStatus,
  updateOwnerManagedUser,
  updateOwnerOrganization,
} from '../../utils/api';
import {
  downloadMemberTemplateSheet,
  formatMembersAsBulkLines,
  parseMemberSheetFile,
} from '../../utils/memberSheet';
import { BrandLogo, SelectDropdown, ThemeToggleButton } from '../primitives';
import { ActivityAreaChart } from './ActivityAreaChart';
import { CredentialSheetModal } from './CredentialSheetModal';

interface OwnerConsoleScreenProps {
  authUser: AuthSessionUser;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenGamesHub: () => void;
  onBackToLanding: () => void;
  onSignOut: () => void;
}

type ConsoleTab = 'overview' | 'organizations' | 'inquiries' | 'demos';
type QuickBarMode = 'provision' | 'demo' | 'new_org';
type ActivityRange = '7d' | '30d' | '90d' | 'all';

function formatShortDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function getOrgInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'OR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export const OwnerConsoleScreen: React.FC<OwnerConsoleScreenProps> = ({
  authUser,
  theme,
  onToggleTheme,
  onOpenGamesHub,
  onBackToLanding,
  onSignOut,
}) => {
  const [activeTab, setActiveTab] = useState<ConsoleTab>('overview');
  const [quickMode, setQuickMode] = useState<QuickBarMode>('provision');
  const [range, setRange] = useState<ActivityRange>('30d');
  const [searchQuery, setSearchQuery] = useState('');

  const [overview, setOverview] = useState<OwnerOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // One-time credential sheet modal state
  const [credModal, setCredModal] = useState<{
    title: string;
    subtitle?: string;
    credentials: OneTimeCredential[];
  } | null>(null);

  // Quick Bar — Provision single seat state
  const [provOrgId, setProvOrgId] = useState('');
  const [provName, setProvName] = useState('');
  const [provEmail, setProvEmail] = useState('');
  const [provRole, setProvRole] = useState<'member' | 'org_admin'>('member');
  const [provGroup, setProvGroup] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);

  // Quick Bar — Issue Demo state
  const [demoName, setDemoName] = useState('');
  const [demoEmail, setDemoEmail] = useState('');
  const [demoHours, setDemoHours] = useState<24 | 48 | 72 | 168>(48);

  // Quick Bar — New Organization state
  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgSeats, setNewOrgSeats] = useState('25');

  // Selected Organization management state
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [orgMembers, setOrgMembers] = useState<OwnerManagedUser[]>([]);
  const [orgMembersLoading, setOrgMembersLoading] = useState(false);
  const [editSeatLimit, setEditSeatLimit] = useState('');
  const [bulkLines, setBulkLines] = useState('');
  const [bulkRole, setBulkRole] = useState<'member' | 'org_admin'>('member');
  const [bulkGroup, setBulkGroup] = useState('');
  const [orgActionBusy, setOrgActionBusy] = useState(false);
  const [sheetUploadBusy, setSheetUploadBusy] = useState(false);
  const [sheetUploadNotice, setSheetUploadNotice] = useState<string | null>(null);
  const [templateBusy, setTemplateBusy] = useState(false);
  const sheetInputRef = useRef<HTMLInputElement | null>(null);

  // Inquiry filter & per-inquiry duration
  const [inquiryFilter, setInquiryFilter] = useState<'all' | InquiryStatus>('all');
  const [inquiryDemoHours, setInquiryDemoHours] = useState<24 | 48 | 72 | 168>(48);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const loadOverview = useCallback(
    async (selectedRange: ActivityRange, silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setBannerError(null);
      try {
        const data = await fetchOwnerOverview(selectedRange);
        setOverview(data);
        setProvOrgId((prev) => {
          if (prev && data.organizations.some((o) => o.id === prev)) return prev;
          return data.organizations[0]?.id ?? '';
        });
      } catch (err) {
        setBannerError(err instanceof ApiError ? err.message : 'Unable to load Owner Console.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadOverview(range);
  }, [range, loadOverview]);

  const loadSelectedOrgUsers = useCallback(async (orgId: string) => {
    setOrgMembersLoading(true);
    try {
      const data = await fetchOwnerOrgUsers(orgId);
      setOrgMembers(data.users);
      setEditSeatLimit(String(data.organization.seatLimit));
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Unable to load organization members.');
    } finally {
      setOrgMembersLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedOrgId) {
      void loadSelectedOrgUsers(selectedOrgId);
    } else {
      setOrgMembers([]);
    }
  }, [selectedOrgId, loadSelectedOrgUsers]);

  const selectedOrg = useMemo(
    () => overview?.organizations.find((o) => o.id === selectedOrgId) ?? null,
    [overview, selectedOrgId]
  );

  const q = searchQuery.trim().toLowerCase();

  const filteredOrgs = useMemo(() => {
    const list = overview?.organizations ?? [];
    if (!q) return list;
    return list.filter((o) => o.name.toLowerCase().includes(q) || o.status.includes(q));
  }, [overview, q]);

  const filteredInquiries = useMemo(() => {
    let list = overview?.inquiries ?? [];
    if (inquiryFilter !== 'all') {
      list = list.filter((i) => i.status === inquiryFilter);
    }
    if (q) {
      list = list.filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.email.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q)
      );
    }
    return list;
  }, [overview, inquiryFilter, q]);

  const filteredDemos = useMemo(() => {
    const list = overview?.demos ?? [];
    if (!q) return list;
    return list.filter(
      (d) => d.name.toLowerCase().includes(q) || d.email.toLowerCase().includes(q)
    );
  }, [overview, q]);

  /* ---------- Handlers ---------- */

  const handleQuickProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!provOrgId) {
      setBannerError('Create an organization first before adding seats.');
      return;
    }
    if (!provEmail.trim()) {
      setBannerError('Enter a member or admin email address.');
      return;
    }
    setBannerError(null);
    setQuickBusy(true);
    try {
      const res = await provisionOwnerOrgUsers(provOrgId, [
        {
          email: provEmail.trim(),
          name: provName.trim() || provEmail.trim().split('@')[0] || 'Member',
          role: provRole,
          groupName: provGroup.trim(),
        },
      ]);
      setProvName('');
      setProvEmail('');
      setProvGroup('');
      setCredModal({
        title: 'Seat Provisioned',
        subtitle: 'Share this one-time credential securely with the organization.',
        credentials: res.credentials,
      });
      await loadOverview(range, true);
      if (selectedOrgId === provOrgId) {
        await loadSelectedOrgUsers(provOrgId);
      }
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Unable to provision seat.');
    } finally {
      setQuickBusy(false);
    }
  };

  const handleQuickIssueDemo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!demoEmail.trim()) {
      setBannerError('Enter the visitor email address for demo credentials.');
      return;
    }
    setBannerError(null);
    setQuickBusy(true);
    try {
      const res = await issueOwnerDemoAccount({
        email: demoEmail.trim(),
        name: demoName.trim() || 'Demo Visitor',
        durationHours: demoHours,
      });
      setDemoName('');
      setDemoEmail('');
      setCredModal({
        title: 'Temporary Demo Issued',
        subtitle: `Active for ${demoHours} hours across all 5 adaptive games.`,
        credentials: [res.credential],
      });
      await loadOverview(range, true);
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Unable to issue demo account.');
    } finally {
      setQuickBusy(false);
    }
  };

  const handleQuickCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    const seats = Number(newOrgSeats);
    if (newOrgName.trim().length < 2) {
      setBannerError('Organization name must be at least 2 characters.');
      return;
    }
    if (!Number.isFinite(seats) || seats < 1) {
      setBannerError('Enter a valid paid seat limit (at least 1).');
      return;
    }
    setBannerError(null);
    setQuickBusy(true);
    try {
      const res = await createOwnerOrganization({
        name: newOrgName.trim(),
        seatLimit: Math.floor(seats),
      });
      setNewOrgName('');
      setNewOrgSeats('25');
      setProvOrgId(res.organization.id);
      showToast(`Created ${res.organization.name} (${res.organization.seatLimit} seats).`);
      await loadOverview(range, true);
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Unable to create organization.');
    } finally {
      setQuickBusy(false);
    }
  };

  const handleToggleOrgStatus = async (org: OwnerOrganizationRow) => {
    const nextStatus = org.status === 'active' ? 'paused' : 'active';
    setBannerError(null);
    try {
      await updateOwnerOrganization(org.id, { status: nextStatus });
      showToast(
        nextStatus === 'paused'
          ? `${org.name} paused — active member sessions revoked.`
          : `${org.name} resumed.`
      );
      await loadOverview(range, true);
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Unable to update organization status.');
    }
  };

  const handleUpdateSeatLimit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrg) return;
    const nextLimit = Number(editSeatLimit);
    if (!Number.isFinite(nextLimit) || nextLimit < 0) {
      setBannerError('Enter a valid seat limit.');
      return;
    }
    setBannerError(null);
    setOrgActionBusy(true);
    try {
      await updateOwnerOrganization(selectedOrg.id, { seatLimit: Math.floor(nextLimit) });
      showToast(`Seat limit updated to ${Math.floor(nextLimit)}.`);
      await loadOverview(range, true);
      await loadSelectedOrgUsers(selectedOrg.id);
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Unable to update seat limit.');
    } finally {
      setOrgActionBusy(false);
    }
  };

  const handleDownloadMemberTemplate = async () => {
    setBannerError(null);
    setTemplateBusy(true);
    try {
      await downloadMemberTemplateSheet(selectedOrg?.name);
      showToast('Member onboarding template (.xlsx) downloaded.');
    } catch {
      setBannerError('Unable to generate the member template spreadsheet.');
    } finally {
      setTemplateBusy(false);
    }
  };

  const handleSheetFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBannerError(null);
    setSheetUploadBusy(true);
    try {
      const parsed = await parseMemberSheetFile(file);
      const formatted = formatMembersAsBulkLines(parsed.members);
      setBulkLines((prev) => (prev.trim() ? `${prev.trim()}\n${formatted}` : formatted));
      const notes: string[] = [];
      if (parsed.duplicateRows > 0) notes.push(`${parsed.duplicateRows} duplicate skipped`);
      if (parsed.skippedRows > 0) notes.push(`${parsed.skippedRows} invalid skipped`);
      const summary = `Loaded ${parsed.members.length} ${
        parsed.members.length === 1 ? 'member' : 'members'
      } from ${parsed.fileName}${notes.length > 0 ? ` (${notes.join(', ')})` : ''}`;
      setSheetUploadNotice(summary);
      showToast(summary);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to parse uploaded spreadsheet.');
    } finally {
      setSheetUploadBusy(false);
    }
  };

  const handleBulkProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrg) return;
    const rawRows = bulkLines
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (rawRows.length === 0) {
      setBannerError('Paste at least one email or upload a member sheet (.xlsx / .csv).');
      return;
    }

    const parsedUsers = rawRows.map((line) => {
      const parts = line.split(',').map((p) => p.trim());
      const email = parts[0] ?? '';
      const name = parts[1] || email.split('@')[0] || 'Member';
      const groupName = parts[2] || bulkGroup.trim();
      const rawRole = (parts[3] ?? '').toLowerCase();
      const rowRole: 'member' | 'org_admin' =
        rawRole === 'org_admin' || rawRole === 'admin'
          ? 'org_admin'
          : rawRole === 'member'
          ? 'member'
          : bulkRole;
      return {
        email,
        name,
        role: rowRole,
        groupName,
      };
    });

    setBannerError(null);
    setOrgActionBusy(true);
    try {
      const res = await provisionOwnerOrgUsers(selectedOrg.id, parsedUsers);
      setBulkLines('');
      setSheetUploadNotice(null);
      setCredModal({
        title: `${res.credentials.length} ${res.credentials.length === 1 ? 'Seat' : 'Seats'} Provisioned`,
        subtitle: `One-time credential sheet for ${selectedOrg.name}.`,
        credentials: res.credentials,
      });
      await loadOverview(range, true);
      await loadSelectedOrgUsers(selectedOrg.id);
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Bulk provisioning failed.');
    } finally {
      setOrgActionBusy(false);
    }
  };

  const handleResetPassword = async (user: OwnerManagedUser) => {
    setBannerError(null);
    try {
      const res = await resetOwnerUserPassword(user.id);
      setCredModal({
        title: 'Password Reset Complete',
        subtitle: 'Previous sessions have been revoked immediately.',
        credentials: [res.credential],
      });
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Unable to reset password.');
    }
  };

  const handleToggleUserActive = async (user: OwnerManagedUser) => {
    setBannerError(null);
    try {
      await updateOwnerManagedUser(user.id, { isActive: !user.isActive });
      showToast(user.isActive ? `${user.name} deactivated.` : `${user.name} reactivated.`);
      await loadOverview(range, true);
      if (selectedOrgId) await loadSelectedOrgUsers(selectedOrgId);
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Unable to update user status.');
    }
  };

  const handleExtendDemo = async (demo: OwnerManagedUser, hours: 48 | 168) => {
    setBannerError(null);
    try {
      const res = await updateOwnerManagedUser(demo.id, { extendHours: hours });
      const nextExp = res.user?.expiresAt ? ` · Now expires ${formatDateTime(res.user.expiresAt)}` : '';
      showToast(`Extended ${demo.email} by ${hours === 48 ? '+48h' : '+7d'}${nextExp}.`);
      await loadOverview(range, true);
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Unable to extend demo.');
    }
  };

  const handleIssueDemoFromInquiry = async (inquiry: OwnerInquiryRecord) => {
    setBannerError(null);
    try {
      const res = await issueOwnerDemoAccount({
        email: inquiry.email,
        name: inquiry.name,
        durationHours: inquiryDemoHours,
        inquiryId: inquiry.id,
      });
      setCredModal({
        title: `Demo Issued for ${inquiry.name}`,
        subtitle: `Marked inquiry as Demo Issued · Valid for ${inquiryDemoHours} hours.`,
        credentials: [res.credential],
      });
      await loadOverview(range, true);
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Unable to issue demo for inquiry.');
    }
  };

  const handleUpdateInquiry = async (inquiry: OwnerInquiryRecord, status: InquiryStatus) => {
    setBannerError(null);
    try {
      await updateOwnerInquiryStatus(inquiry.id, status);
      showToast(`Inquiry marked as ${status.replace('_', ' ')}.`);
      await loadOverview(range, true);
    } catch (err) {
      setBannerError(err instanceof ApiError ? err.message : 'Unable to update inquiry.');
    }
  };

  const metrics = overview?.metrics;
  const pendingInquiriesCount = metrics?.pendingInquiries ?? 0;

  const runsDeltaText = useMemo(() => {
    if (!metrics) return '';
    const diff = metrics.runsLast7Days - metrics.runsPrev7Days;
    if (metrics.runsPrev7Days === 0) {
      return `${metrics.runsLast7Days} runs in past 7 days`;
    }
    const pct = Math.round((diff / metrics.runsPrev7Days) * 100);
    return `${diff >= 0 ? '+' : ''}${diff} (${pct >= 0 ? '+' : ''}${pct}%) past 7 days`;
  }, [metrics]);

  const inputCls =
    'w-full h-11 px-3.5 rounded-2xl bg-[#F4F6F9] dark:bg-white/[0.06] border border-transparent focus:border-[#10B981] focus:bg-white dark:focus:bg-[#262626] text-sm text-[#111315] dark:text-white placeholder:text-[#8E95A0] dark:placeholder:text-[#7E8590] focus:outline-none focus:ring-3 focus:ring-[#10B981]/18 transition-[border-color,box-shadow] duration-150';

  const navItemCls = (active: boolean) =>
    `relative w-11 h-11 rounded-2xl flex items-center justify-center transition-all shrink-0 ${
      active
        ? 'bg-gradient-to-br from-[#10B981] to-[#34D399] text-white shadow-[0_8px_20px_rgba(16,185,129,0.34)]'
        : 'text-[#6B7280] dark:text-[#9AA0A6] hover:bg-[#F1F4F8] dark:hover:bg-white/[0.08] hover:text-[#111315] dark:hover:text-white'
    }`;

  return (
    <div className="min-h-screen w-full bg-[#F5F7FA] dark:bg-[#161616] text-[#111315] dark:text-[#F1F3F4] flex">
      {/* SLIM CURVED LEFT ICON RAIL (Desktop) */}
      <aside className="hidden md:flex flex-col items-center justify-between w-[76px] shrink-0 py-5 px-3 bg-white dark:bg-[#1E1E1E] border-r border-[#E8EAED] dark:border-white/[0.08] sticky top-0 h-screen">
        <div className="flex flex-col items-center gap-6 w-full">
          <button
            type="button"
            onClick={onBackToLanding}
            title="Cognitive Arena Home"
            className="w-11 h-11 rounded-2xl bg-[#F5F7FA] dark:bg-white/[0.06] border border-[#E8EAED] dark:border-white/10 flex items-center justify-center hover:scale-105 transition-transform"
          >
            <BrandLogo size="sm" />
          </button>

          {/* CONSOLE Group */}
          <div className="flex flex-col items-center gap-2 w-full">
            <span className="text-[9px] font-semibold tracking-[0.12em] uppercase text-[#9AA0A6] dark:text-[#6E737B]">
              Console
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveTab('overview');
                setSelectedOrgId(null);
              }}
              title="Overview"
              aria-label="Overview"
              className={navItemCls(activeTab === 'overview')}
            >
              <LayoutGrid className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('organizations')}
              title="Organizations & Seats"
              aria-label="Organizations & Seats"
              className={navItemCls(activeTab === 'organizations')}
            >
              <Building2 className="w-[18px] h-[18px]" />
            </button>
          </div>

          {/* ACCESS Group */}
          <div className="flex flex-col items-center gap-2 w-full">
            <span className="text-[9px] font-semibold tracking-[0.12em] uppercase text-[#9AA0A6] dark:text-[#6E737B]">
              Access
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('inquiries')}
              title="Direct Inquiries"
              aria-label="Direct Inquiries"
              className={navItemCls(activeTab === 'inquiries')}
            >
              <Inbox className="w-[18px] h-[18px]" />
              {pendingInquiriesCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#1A73E8] text-white text-[10px] font-mono font-bold flex items-center justify-center">
                  {pendingInquiriesCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('demos')}
              title="Demo Trials"
              aria-label="Demo Trials"
              className={navItemCls(activeTab === 'demos')}
            >
              <Clock className="w-[18px] h-[18px]" />
            </button>
          </div>

          {/* ARENA Group */}
          <div className="flex flex-col items-center gap-2 w-full">
            <span className="text-[9px] font-semibold tracking-[0.12em] uppercase text-[#9AA0A6] dark:text-[#6E737B]">
              Arena
            </span>
            <button
              type="button"
              onClick={onOpenGamesHub}
              title="Open 5-Game Hub"
              aria-label="Open 5-Game Hub"
              className={navItemCls(false)}
            >
              <Gamepad2 className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          title="Sign Out"
          aria-label="Sign Out"
          className="w-11 h-11 rounded-2xl text-[#6B7280] dark:text-[#9AA0A6] hover:bg-[#FEE2E2] dark:hover:bg-[#EF4444]/15 hover:text-[#DC2626] dark:hover:text-[#F87171] flex items-center justify-center transition-colors"
        >
          <LogOut className="w-[18px] h-[18px]" />
        </button>
      </aside>

      {/* MAIN FLUID WORKSPACE */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* TOP UTILITY BAR */}
        <header className="sticky top-0 z-30 h-16 bg-white/90 dark:bg-[#1E1E1E]/90 backdrop-blur-md border-b border-[#E8EAED] dark:border-white/[0.08] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-[480px]">
            <button
              type="button"
              onClick={onBackToLanding}
              className="md:hidden w-9 h-9 rounded-xl bg-[#F5F7FA] dark:bg-white/[0.06] flex items-center justify-center shrink-0"
            >
              <BrandLogo size="sm" />
            </button>

            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-[#8E95A0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search organizations, members, or inquiries..."
                aria-label="Search Owner Console"
                className="w-full h-10 pl-10 pr-4 rounded-full bg-[#F4F6F9] dark:bg-white/[0.06] border border-transparent focus:border-[#10B981] focus:bg-white dark:focus:bg-[#262626] text-xs sm:text-sm text-[#111315] dark:text-white placeholder:text-[#8E95A0] focus:outline-none transition-[border-color,box-shadow] duration-150"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void loadOverview(range, true)}
              disabled={refreshing}
              title="Refresh data"
              aria-label="Refresh data"
              className="w-9 h-9 rounded-full hover:bg-[#F1F4F8] dark:hover:bg-white/[0.08] flex items-center justify-center text-[#5F6368] dark:text-[#9AA0A6] transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={onOpenGamesHub}
              className="hidden sm:inline-flex h-9 px-4 rounded-full border border-[#DADCE0] dark:border-white/14 bg-white dark:bg-white/[0.05] hover:bg-[#F8F9FA] dark:hover:bg-white/[0.10] text-xs font-semibold text-[#111315] dark:text-white items-center gap-1.5 whitespace-nowrap"
            >
              <Gamepad2 className="w-3.5 h-3.5 text-[#1A73E8] dark:text-[#8AB4F8]" />
              <span>Games Hub</span>
            </button>

            <ThemeToggleButton theme={theme} onToggleTheme={onToggleTheme} />

            <div className="hidden lg:flex items-center gap-2.5 pl-2 border-l border-[#E8EAED] dark:border-white/10">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#10B981] to-[#1A73E8] text-white text-xs font-bold flex items-center justify-center">
                {getOrgInitials(authUser.name)}
              </div>
              <div className="leading-tight">
                <div className="text-xs font-semibold text-[#111315] dark:text-white">
                  {authUser.name}
                </div>
                <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6]">Platform Owner</div>
              </div>
            </div>
          </div>
        </header>

        {/* MOBILE SECTION SWITCHER */}
        <div className="md:hidden px-4 pt-3 flex items-center gap-2 overflow-x-auto">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'organizations', label: 'Organizations' },
              { id: 'inquiries', label: `Inquiries${pendingInquiriesCount ? ` (${pendingInquiriesCount})` : ''}` },
              { id: 'demos', label: 'Demos' },
            ] as { id: ConsoleTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap ${
                activeTab === t.id
                  ? 'bg-[#10B981] text-white'
                  : 'bg-white dark:bg-[#222222] text-[#5F6368] dark:text-[#9AA0A6] border border-[#E8EAED] dark:border-white/10'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* PAGE BODY */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-7 space-y-6">
          {/* Page Title & Live Notifications */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-[28px] font-semibold tracking-[-0.03em] text-[#111315] dark:text-white">
                {activeTab === 'overview' && 'Owner Console'}
                {activeTab === 'organizations' && 'Organizations & Paid Seats'}
                {activeTab === 'inquiries' && 'Direct Inquiries Inbox'}
                {activeTab === 'demos' && 'Temporary Demo Trials'}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#5F6368] dark:text-[#9AA0A6] font-mono tabular-nums">
                <span>{metrics?.activeOrgs ?? 0}/{metrics?.totalOrgs ?? 0} orgs active</span>
                <span aria-hidden="true">·</span>
                <span>
                  {metrics?.totalSeatsUsed ?? 0}/{metrics?.totalSeatLimit ?? 0} paid seats
                </span>
                <span aria-hidden="true">·</span>
                <span>{metrics?.activeDemos ?? 0} active demos</span>
                <span aria-hidden="true">·</span>
                <span>{pendingInquiriesCount} pending inquiries</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {toastMessage && (
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#ECFDF5] dark:bg-[#10B981]/15 border border-[#A7F3D0] dark:border-[#10B981]/30 text-xs font-medium text-[#065F46] dark:text-[#6EE7B7]">
                  <Check className="w-3.5 h-3.5" />
                  <span>{toastMessage}</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleDownloadMemberTemplate()}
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
            </div>
          </div>

          {bannerError && (
            <div
              role="alert"
              className="rounded-2xl bg-[#FEF2F2] dark:bg-[#EF4444]/12 border border-[#FECACA] dark:border-[#EF4444]/25 px-4 py-3 text-xs sm:text-sm text-[#B91C1C] dark:text-[#FCA5A5] flex items-center justify-between gap-3"
            >
              <span>{bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError(null)}
                className="text-xs font-semibold underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {loading && !overview ? (
            <div className="rounded-[28px] bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/[0.08] py-24 flex items-center justify-center gap-3 text-sm text-[#5F6368] dark:text-[#9AA0A6]">
              <Loader2 className="w-4 h-4 animate-spin text-[#10B981]" />
              <span>Loading God View Console...</span>
            </div>
          ) : (
            <>
              {/* ============ OVERVIEW TAB (Sleek Reference Layout with Curved Surfaces) ============ */}
              {activeTab === 'overview' && (
                <>
                  {/* CURVED FOLDER-TABBED QUICK ACTION BAR */}
                  <section>
                    <div className="inline-flex items-end gap-1.5 pl-4">
                      {(
                        [
                          { id: 'provision', label: 'Quick Provision' },
                          { id: 'demo', label: 'Issue Demo' },
                          { id: 'new_org', label: 'New Organization' },
                        ] as { id: QuickBarMode; label: string }[]
                      ).map((tab) => {
                        const active = quickMode === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                              setQuickMode(tab.id);
                              setBannerError(null);
                            }}
                            className={`px-4 py-2 rounded-t-2xl text-xs font-semibold transition-colors whitespace-nowrap ${
                              active
                                ? 'bg-white dark:bg-[#222222] text-[#111315] dark:text-white border-t border-x border-[#E8EAED] dark:border-white/[0.08] -mb-px relative z-10'
                                : 'bg-[#EAEFF5] dark:bg-white/[0.05] text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#111315] dark:hover:text-white'
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/[0.08] p-5 sm:p-6 shadow-[0_6px_24px_rgba(17,19,21,0.03)]">
                      {quickMode === 'provision' && (
                        <form
                          onSubmit={handleQuickProvision}
                          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
                        >
                          <div className="lg:col-span-3">
                            <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] mb-1.5 pl-1">
                              Organization
                            </label>
                            <SelectDropdown
                              value={provOrgId}
                              onChange={setProvOrgId}
                              shape="rounded"
                              searchable={(overview?.organizations.length ?? 0) > 5}
                              disabled={(overview?.organizations.length ?? 0) === 0}
                              placeholder="Create an org first…"
                              ariaLabel="Organization"
                              options={(overview?.organizations ?? []).map((o) => ({
                                value: o.id,
                                label: o.name,
                                meta: `${o.activeSeatsUsed}/${o.seatLimit}`,
                              }))}
                            />
                          </div>

                          <div className="lg:col-span-3">
                            <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] mb-1.5 pl-1">
                              Member Email
                            </label>
                            <input
                              type="email"
                              required
                              value={provEmail}
                              onChange={(e) => setProvEmail(e.target.value)}
                              placeholder="alex@clientorg.com"
                              className={inputCls}
                            />
                          </div>

                          <div className="lg:col-span-2">
                            <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] mb-1.5 pl-1">
                              Full Name
                            </label>
                            <input
                              type="text"
                              value={provName}
                              onChange={(e) => setProvName(e.target.value)}
                              placeholder="Alex Morgan"
                              className={inputCls}
                            />
                          </div>

                          <div className="lg:col-span-2">
                            <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] mb-1.5 pl-1">
                              Role &amp; Cohort
                            </label>
                            <SelectDropdown
                              value={provRole}
                              onChange={(val) => setProvRole(val as 'member' | 'org_admin')}
                              shape="rounded"
                              ariaLabel="Role"
                              options={[
                                { value: 'member', label: 'Member' },
                                { value: 'org_admin', label: 'Org Admin' },
                              ]}
                            />
                          </div>

                          <div className="lg:col-span-2">
                            <button
                              type="submit"
                              disabled={quickBusy || !provOrgId}
                              className="w-full h-11 px-5 rounded-2xl bg-gradient-to-r from-[#10B981] to-[#22C55E] hover:brightness-105 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_10px_22px_rgba(16,185,129,0.28)] transition-all disabled:opacity-50 whitespace-nowrap"
                            >
                              {quickBusy ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <UserPlus className="w-4 h-4" />
                              )}
                              <span>Add Seat</span>
                            </button>
                          </div>
                        </form>
                      )}

                      {quickMode === 'demo' && (
                        <form
                          onSubmit={handleQuickIssueDemo}
                          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
                        >
                          <div className="lg:col-span-3">
                            <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] mb-1.5 pl-1">
                              Visitor Name
                            </label>
                            <input
                              type="text"
                              value={demoName}
                              onChange={(e) => setDemoName(e.target.value)}
                              placeholder="Jordan Lee"
                              className={inputCls}
                            />
                          </div>

                          <div className="lg:col-span-4">
                            <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] mb-1.5 pl-1">
                              Visitor Email
                            </label>
                            <input
                              type="email"
                              required
                              value={demoEmail}
                              onChange={(e) => setDemoEmail(e.target.value)}
                              placeholder="jordan@prospect.com"
                              className={inputCls}
                            />
                          </div>

                          <div className="lg:col-span-3">
                            <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] mb-1.5 pl-1">
                              Trial Expiry
                            </label>
                            <SelectDropdown
                              value={String(demoHours)}
                              onChange={(val) =>
                                setDemoHours(Number(val) as 24 | 48 | 72 | 168)
                              }
                              shape="rounded"
                              ariaLabel="Trial Expiry"
                              options={[
                                { value: '24', label: '24 Hours' },
                                { value: '48', label: '48 Hours', meta: 'Recommended' },
                                { value: '72', label: '72 Hours' },
                                { value: '168', label: '7 Days' },
                              ]}
                            />
                          </div>

                          <div className="lg:col-span-2">
                            <button
                              type="submit"
                              disabled={quickBusy}
                              className="w-full h-11 px-5 rounded-2xl bg-gradient-to-r from-[#10B981] to-[#22C55E] hover:brightness-105 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_10px_22px_rgba(16,185,129,0.28)] transition-all disabled:opacity-50 whitespace-nowrap"
                            >
                              {quickBusy ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <Clock className="w-4 h-4" />
                              )}
                              <span>Issue Demo</span>
                            </button>
                          </div>
                        </form>
                      )}

                      {quickMode === 'new_org' && (
                        <form
                          onSubmit={handleQuickCreateOrg}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
                        >
                          <div className="sm:col-span-6">
                            <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] mb-1.5 pl-1">
                              Organization Name
                            </label>
                            <input
                              type="text"
                              required
                              value={newOrgName}
                              onChange={(e) => setNewOrgName(e.target.value)}
                              placeholder="Acme Talent Group"
                              className={inputCls}
                            />
                          </div>

                          <div className="sm:col-span-3">
                            <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] mb-1.5 pl-1">
                              Paid Seat Limit
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={5000}
                              required
                              value={newOrgSeats}
                              onChange={(e) => setNewOrgSeats(e.target.value)}
                              className={inputCls}
                            />
                          </div>

                          <div className="sm:col-span-3">
                            <button
                              type="submit"
                              disabled={quickBusy}
                              className="w-full h-11 px-5 rounded-2xl bg-gradient-to-r from-[#10B981] to-[#22C55E] hover:brightness-105 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-[0_10px_22px_rgba(16,185,129,0.28)] transition-all disabled:opacity-50 whitespace-nowrap"
                            >
                              {quickBusy ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <Plus className="w-4 h-4" />
                              )}
                              <span>Create Organization</span>
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  </section>

                  {/* CURVED CENTERPIECE: PLATFORM ACTIVITY AREA CHART */}
                  <section className="rounded-[28px] bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/[0.08] p-6 sm:p-7 shadow-[0_6px_24px_rgba(17,19,21,0.03)]">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-5">
                      <div>
                        <div className="flex flex-wrap items-center gap-3">
                          <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-[#111315] dark:text-white">
                            Platform Assessment Activity
                          </h2>
                          <span className="text-xs font-mono text-[#10B981] dark:text-[#34D399]">
                            Live SQLite
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-baseline gap-3">
                          <span className="text-2xl sm:text-3xl font-semibold font-mono tabular-nums text-[#111315] dark:text-white">
                            {(metrics?.totalRuns ?? 0).toLocaleString()} Runs
                          </span>
                          <span className="text-xs font-medium text-[#10B981] dark:text-[#34D399]">
                            {runsDeltaText}
                          </span>
                          <span className="text-xs text-[#5F6368] dark:text-[#9AA0A6] font-mono tabular-nums">
                            · Avg {metrics?.avgPlatformScore ?? 0}/100
                          </span>
                        </div>
                      </div>

                      {/* Clean timeframe selector */}
                      <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[#F4F6F9] dark:bg-white/[0.06] self-start">
                        {(['7d', '30d', '90d', 'all'] as ActivityRange[]).map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setRange(r)}
                            className={`px-3 py-1.5 rounded-full text-xs font-semibold uppercase transition-colors ${
                              range === r
                                ? 'bg-[#10B981] text-white shadow-xs'
                                : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#111315] dark:hover:text-white'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>

                    <ActivityAreaChart points={overview?.activitySeries ?? []} theme={theme} />
                  </section>

                  {/* CURVED BOTTOM SUMMARY ROWS (Organizations & Inquiries) */}
                  <section className="rounded-[28px] bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/[0.08] overflow-hidden shadow-[0_6px_24px_rgba(17,19,21,0.03)]">
                    <div className="px-6 py-4 border-b border-[#F1F3F4] dark:border-white/[0.08] flex items-center justify-between gap-4">
                      <h2 className="text-sm font-semibold text-[#111315] dark:text-white">
                        Organizations &amp; Paid Seats
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('organizations')}
                        className="text-xs font-semibold text-[#1A73E8] dark:text-[#8AB4F8] hover:underline"
                      >
                        Manage all ({overview?.organizations.length ?? 0})
                      </button>
                    </div>

                    {filteredOrgs.length === 0 ? (
                      <div className="px-6 py-12 text-center">
                        <p className="text-sm text-[#5F6368] dark:text-[#9AA0A6]">
                          No organizations created yet. Use the{' '}
                          <button
                            type="button"
                            onClick={() => setQuickMode('new_org')}
                            className="font-semibold text-[#10B981] hover:underline"
                          >
                            New Organization
                          </button>{' '}
                          tab above to add your first client workspace.
                        </p>
                      </div>
                    ) : (
                      <div className="divide-y divide-[#F1F3F4] dark:divide-white/[0.06]">
                        {filteredOrgs.slice(0, 6).map((org) => (
                          <div
                            key={org.id}
                            className="px-6 py-4 grid grid-cols-1 sm:grid-cols-12 gap-4 items-center hover:bg-[#FAFBFD] dark:hover:bg-white/[0.02] transition-colors"
                          >
                            <div className="sm:col-span-4 flex items-center gap-3.5 min-w-0">
                              <div className="w-11 h-11 rounded-2xl bg-[#ECFDF5] dark:bg-[#10B981]/15 text-[#059669] dark:text-[#34D399] font-mono font-bold text-xs flex items-center justify-center shrink-0">
                                {getOrgInitials(org.name)}
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-[#111315] dark:text-white truncate">
                                  {org.name}
                                </div>
                                <div className="text-xs font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
                                  {org.activeSeatsUsed} / {org.seatLimit} seats · {org.adminCount}{' '}
                                  {org.adminCount === 1 ? 'admin' : 'admins'}
                                </div>
                              </div>
                            </div>

                            <div className="sm:col-span-2">
                              <div className="text-[11px] text-[#8E95A0]">Status</div>
                              <div
                                className={`text-xs font-semibold capitalize ${
                                  org.status === 'active'
                                    ? 'text-[#10B981] dark:text-[#34D399]'
                                    : 'text-[#D97706] dark:text-[#FBBF24]'
                                }`}
                              >
                                {org.status}
                              </div>
                            </div>

                            <div className="sm:col-span-2">
                              <div className="text-[11px] text-[#8E95A0]">Total Runs</div>
                              <div className="text-sm font-mono font-semibold tabular-nums text-[#111315] dark:text-white">
                                {org.totalRuns.toLocaleString()}
                              </div>
                            </div>

                            <div className="sm:col-span-2">
                              <div className="text-[11px] text-[#8E95A0]">Avg Score</div>
                              <div className="text-sm font-mono font-semibold tabular-nums text-[#111315] dark:text-white">
                                {org.totalRuns > 0 ? `${org.avgScore}/100` : '—'}
                              </div>
                            </div>

                            <div className="sm:col-span-2 flex items-center sm:justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedOrgId(org.id);
                                  setActiveTab('organizations');
                                }}
                                className="h-8 px-3.5 rounded-full bg-[#F4F6F9] dark:bg-white/[0.08] hover:bg-[#E8ECF2] dark:hover:bg-white/[0.14] text-xs font-semibold text-[#111315] dark:text-white whitespace-nowrap"
                              >
                                Manage
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleOrgStatus(org)}
                                title={org.status === 'active' ? 'Pause organization' : 'Resume organization'}
                                className="w-8 h-8 rounded-full hover:bg-[#F1F4F8] dark:hover:bg-white/[0.08] flex items-center justify-center text-[#5F6368] dark:text-[#9AA0A6]"
                              >
                                {org.status === 'active' ? (
                                  <PauseCircle className="w-4 h-4" />
                                ) : (
                                  <PlayCircle className="w-4 h-4 text-[#10B981]" />
                                )}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Direct Inquiries quick strip at bottom of summary card */}
                    {pendingInquiriesCount > 0 && (
                      <div className="px-6 py-4 bg-[#F7FAFF] dark:bg-[#1A73E8]/[0.08] border-t border-[#E8EAED] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-2xl bg-[#1A73E8]/12 text-[#1A73E8] dark:text-[#8AB4F8] flex items-center justify-center">
                            <Inbox className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="text-sm font-semibold text-[#111315] dark:text-white">
                              {pendingInquiriesCount} pending direct{' '}
                              {pendingInquiriesCount === 1 ? 'inquiry' : 'inquiries'}
                            </div>
                            <div className="text-xs text-[#5F6368] dark:text-[#9AA0A6]">
                              Submitted from your landing-page footer · ready for temporary demo access
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setActiveTab('inquiries')}
                          className="h-9 px-4 rounded-full bg-[#1A73E8] hover:bg-[#1565D8] text-white text-xs font-semibold whitespace-nowrap"
                        >
                          Review Inbox
                        </button>
                      </div>
                    )}
                  </section>
                </>
              )}

              {/* ============ ORGANIZATIONS TAB ============ */}
              {activeTab === 'organizations' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Left list of orgs + Create Org card */}
                  <div className="lg:col-span-5 space-y-5">
                    <form
                      onSubmit={handleQuickCreateOrg}
                      className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/[0.08] p-5 space-y-3"
                    >
                      <div className="text-sm font-semibold text-[#111315] dark:text-white">
                        Create Organization
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <input
                          type="text"
                          required
                          value={newOrgName}
                          onChange={(e) => setNewOrgName(e.target.value)}
                          placeholder="Organization name"
                          className={`sm:col-span-2 ${inputCls}`}
                        />
                        <input
                          type="number"
                          min={1}
                          max={5000}
                          required
                          value={newOrgSeats}
                          onChange={(e) => setNewOrgSeats(e.target.value)}
                          placeholder="Seats"
                          className={inputCls}
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={quickBusy}
                        className="h-10 px-5 rounded-full bg-gradient-to-r from-[#10B981] to-[#22C55E] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-[0_8px_18px_rgba(16,185,129,0.25)]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Organization</span>
                      </button>
                    </form>

                    <div className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/[0.08] overflow-hidden">
                      <div className="px-5 py-3.5 border-b border-[#F1F3F4] dark:border-white/[0.08] text-xs font-semibold text-[#5F6368] dark:text-[#9AA0A6]">
                        {filteredOrgs.length} {filteredOrgs.length === 1 ? 'Organization' : 'Organizations'}
                      </div>
                      {filteredOrgs.length === 0 ? (
                        <div className="p-8 text-center text-xs text-[#5F6368] dark:text-[#9AA0A6]">
                          No organizations match your search.
                        </div>
                      ) : (
                        <div className="divide-y divide-[#F1F3F4] dark:divide-white/[0.06]">
                          {filteredOrgs.map((org) => {
                            const isSelected = org.id === selectedOrgId;
                            const pct =
                              org.seatLimit > 0
                                ? Math.min(100, Math.round((org.activeSeatsUsed / org.seatLimit) * 100))
                                : 0;
                            return (
                              <button
                                key={org.id}
                                type="button"
                                onClick={() => setSelectedOrgId(org.id)}
                                className={`w-full text-left px-5 py-4 transition-colors ${
                                  isSelected
                                    ? 'bg-[#ECFDF5]/70 dark:bg-[#10B981]/12'
                                    : 'hover:bg-[#FAFBFD] dark:hover:bg-white/[0.03]'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-sm font-semibold text-[#111315] dark:text-white truncate">
                                    {org.name}
                                  </span>
                                  <span
                                    className={`text-[11px] font-semibold capitalize ${
                                      org.status === 'active'
                                        ? 'text-[#10B981]'
                                        : 'text-[#D97706]'
                                    }`}
                                  >
                                    {org.status}
                                  </span>
                                </div>
                                <div className="mt-2 flex items-center justify-between text-xs font-mono tabular-nums text-[#5F6368] dark:text-[#9AA0A6]">
                                  <span>
                                    {org.activeSeatsUsed}/{org.seatLimit} seats
                                  </span>
                                  <span>{org.totalRuns} runs</span>
                                </div>
                                <div className="mt-2 h-1.5 rounded-full bg-[#ECEFF3] dark:bg-white/10 overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-[#10B981]"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right panel: Selected Org Seat Management & Bulk Provisioning */}
                  <div className="lg:col-span-7">
                    {!selectedOrg ? (
                      <div className="rounded-[28px] bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/[0.08] p-12 text-center">
                        <Users className="w-8 h-8 text-[#9AA0A6] mx-auto" />
                        <h3 className="mt-3 text-base font-semibold text-[#111315] dark:text-white">
                          Select an organization
                        </h3>
                        <p className="mt-1 text-xs text-[#5F6368] dark:text-[#9AA0A6]">
                          Choose any organization on the left to manage paid seat caps, bulk
                          provision members or admins, pause access, or reset passwords.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-5">
                        {/* Org Header + Seat Limit + Pause */}
                        <div className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/[0.08] p-6">
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div>
                              <h2 className="text-xl font-semibold text-[#111315] dark:text-white">
                                {selectedOrg.name}
                              </h2>
                              <p className="mt-1 text-xs font-mono text-[#5F6368] dark:text-[#9AA0A6]">
                                Created {formatShortDate(selectedOrg.createdAt)} ·{' '}
                                {selectedOrg.activeSeatsUsed}/{selectedOrg.seatLimit} active seats ·{' '}
                                {selectedOrg.totalRuns} total runs
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => void handleToggleOrgStatus(selectedOrg)}
                              className={`h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 ${
                                selectedOrg.status === 'active'
                                  ? 'bg-[#FEF3C7] dark:bg-[#F59E0B]/15 text-[#B45309] dark:text-[#FCD34D]'
                                  : 'bg-[#ECFDF5] dark:bg-[#10B981]/15 text-[#047857] dark:text-[#6EE7B7]'
                              }`}
                            >
                              {selectedOrg.status === 'active' ? (
                                <>
                                  <PauseCircle className="w-3.5 h-3.5" />
                                  <span>Pause Org</span>
                                </>
                              ) : (
                                <>
                                  <PlayCircle className="w-3.5 h-3.5" />
                                  <span>Resume Org</span>
                                </>
                              )}
                            </button>
                          </div>

                          <form
                            onSubmit={handleUpdateSeatLimit}
                            className="mt-5 pt-4 border-t border-[#F1F3F4] dark:border-white/[0.08] flex flex-wrap items-end gap-3"
                          >
                            <div className="w-36">
                              <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] mb-1">
                                Paid Seat Limit
                              </label>
                              <input
                                type="number"
                                min={selectedOrg.activeSeatsUsed}
                                max={5000}
                                value={editSeatLimit}
                                onChange={(e) => setEditSeatLimit(e.target.value)}
                                className={inputCls}
                              />
                            </div>
                            <button
                              type="submit"
                              disabled={orgActionBusy}
                              className="h-11 px-4 rounded-2xl border border-[#DADCE0] dark:border-white/15 bg-white dark:bg-[#2B2B2B] hover:bg-[#F8F9FA] dark:hover:bg-white/10 text-xs font-semibold text-[#111315] dark:text-white"
                            >
                              Save Limit
                            </button>
                          </form>
                        </div>

                        {/* Single / Bulk Seat Provisioning */}
                        <form
                          onSubmit={handleBulkProvision}
                          className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/[0.08] p-6 space-y-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h3 className="text-sm font-semibold text-[#111315] dark:text-white">
                                Provision Seats (Single or Bulk)
                              </h3>
                              <p className="text-xs text-[#5F6368] dark:text-[#9AA0A6]">
                                One per line: <span className="font-mono">email, Full Name, Group (optional)</span>
                              </p>
                            </div>
                            <span className="text-xs font-mono text-[#10B981]">
                              {Math.max(0, selectedOrg.seatLimit - selectedOrg.activeSeatsUsed)} seats available
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] mb-1">
                                Role for batch
                              </label>
                              <SelectDropdown
                                value={bulkRole}
                                onChange={(val) => setBulkRole(val as 'member' | 'org_admin')}
                                shape="rounded"
                                ariaLabel="Role for batch"
                                options={[
                                  { value: 'member', label: 'Member (Player)' },
                                  { value: 'org_admin', label: 'Organization Admin' },
                                ]}
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] mb-1">
                                Default Group / Cohort (optional)
                              </label>
                              <input
                                type="text"
                                value={bulkGroup}
                                onChange={(e) => setBulkGroup(e.target.value)}
                                placeholder="e.g. Batch 2026"
                                className={inputCls}
                              />
                            </div>
                          </div>

                          <textarea
                            rows={3}
                            value={bulkLines}
                            onChange={(e) => {
                              setBulkLines(e.target.value);
                              if (!e.target.value.trim()) setSheetUploadNotice(null);
                            }}
                            placeholder={'maya@client.com, Maya Patel, Engineering\nsam@client.com, Sam Chen, Design'}
                            className="w-full p-3.5 rounded-2xl bg-[#F4F6F9] dark:bg-white/[0.06] border border-transparent focus:border-[#10B981] focus:bg-white dark:focus:bg-[#262626] text-xs sm:text-sm font-mono text-[#111315] dark:text-white placeholder:text-[#8E95A0] focus:outline-none transition-[border-color,box-shadow] duration-150 resize-y"
                          />

                          {sheetUploadNotice && (
                            <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#ECFDF5] dark:bg-[#10B981]/12 border border-[#A7F3D0] dark:border-[#10B981]/25 px-3.5 py-2 text-xs text-[#065F46] dark:text-[#6EE7B7]">
                              <span className="truncate">{sheetUploadNotice}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setBulkLines('');
                                  setSheetUploadNotice(null);
                                }}
                                className="text-[11px] font-semibold underline shrink-0"
                              >
                                Clear
                              </button>
                            </div>
                          )}

                          <input
                            ref={sheetInputRef}
                            type="file"
                            accept=".xlsx,.csv,.tsv,.txt"
                            onChange={(e) => void handleSheetFileChange(e)}
                            className="hidden"
                          />

                          <div className="flex flex-wrap items-center gap-2.5">
                            <button
                              type="submit"
                              disabled={orgActionBusy}
                              className="h-10 px-5 rounded-full bg-gradient-to-r from-[#10B981] to-[#22C55E] hover:brightness-105 text-white text-xs font-semibold inline-flex items-center gap-2 shadow-[0_8px_18px_rgba(16,185,129,0.25)] disabled:opacity-50 whitespace-nowrap"
                            >
                              {orgActionBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <UserPlus className="w-3.5 h-3.5" />
                              )}
                              <span>Provision &amp; Generate Credential Sheet</span>
                            </button>

                            <button
                              type="button"
                              disabled={sheetUploadBusy || orgActionBusy}
                              onClick={() => sheetInputRef.current?.click()}
                              className="h-10 px-4 rounded-full border border-[#E5E8EE] dark:border-white/[0.14] bg-white dark:bg-[#282828] hover:bg-[#F4F6F9] dark:hover:bg-white/[0.08] text-xs font-semibold text-[#111315] dark:text-white inline-flex items-center gap-2 disabled:opacity-50 whitespace-nowrap"
                            >
                              {sheetUploadBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#10B981]" />
                              ) : (
                                <Upload className="w-3.5 h-3.5 text-[#10B981]" />
                              )}
                              <span>Upload Sheet (.xlsx / .csv)</span>
                            </button>
                          </div>
                        </form>

                        {/* Member Roster */}
                        <div className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/[0.08] overflow-hidden">
                          <div className="px-6 py-4 border-b border-[#F1F3F4] dark:border-white/[0.08] flex items-center justify-between">
                            <h3 className="text-sm font-semibold text-[#111315] dark:text-white">
                              Provisioned Accounts ({orgMembers.length})
                            </h3>
                          </div>

                          {orgMembersLoading ? (
                            <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#5F6368]">
                              <Loader2 className="w-4 h-4 animate-spin text-[#10B981]" />
                              <span>Loading members…</span>
                            </div>
                          ) : orgMembers.length === 0 ? (
                            <div className="py-10 text-center text-xs text-[#5F6368] dark:text-[#9AA0A6]">
                              No accounts provisioned for this organization yet.
                            </div>
                          ) : (
                            <div className="divide-y divide-[#F1F3F4] dark:divide-white/[0.06]">
                              {orgMembers.map((u) => (
                                <div
                                  key={u.id}
                                  className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                >
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#111315] dark:text-white">
                                      <span className="truncate">{u.name}</span>
                                      <span className="text-xs font-normal text-[#1A73E8] dark:text-[#8AB4F8]">
                                        {u.role === 'org_admin' ? 'Org Admin' : 'Member'}
                                      </span>
                                      {u.groupName && (
                                        <span className="text-xs font-normal text-[#5F6368] dark:text-[#9AA0A6]">
                                          · {u.groupName}
                                        </span>
                                      )}
                                      {!u.isActive && (
                                        <span className="text-xs font-semibold text-[#D93025]">
                                          · Inactive
                                        </span>
                                      )}
                                    </div>
                                    <div className="mt-0.5 text-xs font-mono text-[#5F6368] dark:text-[#9AA0A6]">
                                      {u.email} · {u.runsPlayed} runs
                                      {u.runsPlayed > 0 ? ` · Avg ${u.avgScore}/100` : ''}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => void handleResetPassword(u)}
                                      className="h-8 px-3 rounded-full border border-[#DADCE0] dark:border-white/15 text-xs font-medium text-[#111315] dark:text-white hover:bg-[#F4F6F9] dark:hover:bg-white/10 inline-flex items-center gap-1.5 whitespace-nowrap"
                                    >
                                      <KeyRound className="w-3 h-3" />
                                      <span>Reset PW</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleToggleUserActive(u)}
                                      className="h-8 px-3 rounded-full border border-[#DADCE0] dark:border-white/15 text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#111315] dark:hover:text-white whitespace-nowrap"
                                    >
                                      {u.isActive ? 'Deactivate' : 'Activate'}
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ============ DIRECT INQUIRIES TAB ============ */}
              {activeTab === 'inquiries' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex items-center gap-1 p-1 rounded-full bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/[0.08]">
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'new', label: 'New' },
                          { id: 'demo_issued', label: 'Demo Issued' },
                          { id: 'archived', label: 'Archived' },
                        ] as { id: 'all' | InquiryStatus; label: string }[]
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setInquiryFilter(f.id)}
                          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                            inquiryFilter === f.id
                              ? 'bg-[#10B981] text-white'
                              : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#111315] dark:hover:text-white'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 text-xs text-[#5F6368] dark:text-[#9AA0A6]">
                      <span>Default demo expiry:</span>
                      <SelectDropdown
                        value={String(inquiryDemoHours)}
                        onChange={(val) =>
                          setInquiryDemoHours(Number(val) as 24 | 48 | 72 | 168)
                        }
                        size="sm"
                        align="right"
                        className="w-36"
                        ariaLabel="Default demo expiry"
                        options={[
                          { value: '24', label: '24 Hours' },
                          { value: '48', label: '48 Hours' },
                          { value: '72', label: '72 Hours' },
                          { value: '168', label: '7 Days' },
                        ]}
                      />
                    </div>
                  </div>

                  <div className="rounded-[28px] bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/[0.08] overflow-hidden">
                    {filteredInquiries.length === 0 ? (
                      <div className="py-16 text-center text-sm text-[#5F6368] dark:text-[#9AA0A6]">
                        No direct inquiries in this view yet. Submissions from your landing-page
                        footer will appear here automatically.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#F1F3F4] dark:divide-white/[0.06]">
                        {filteredInquiries.map((inq) => (
                          <div
                            key={inq.id}
                            className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#111315] dark:text-white">
                                <span>{inq.name}</span>
                                <span className="font-mono text-xs font-normal text-[#5F6368] dark:text-[#9AA0A6]">
                                  {inq.email}
                                </span>
                                {inq.phone && (
                                  <span className="font-mono text-xs font-normal text-[#5F6368] dark:text-[#9AA0A6]">
                                    · {inq.phone}
                                  </span>
                                )}
                                <span
                                  className={`text-xs font-semibold capitalize ${
                                    inq.status === 'new'
                                      ? 'text-[#1A73E8] dark:text-[#8AB4F8]'
                                      : inq.status === 'demo_issued'
                                        ? 'text-[#10B981]'
                                        : 'text-[#8E95A0]'
                                  }`}
                                >
                                  · {inq.status.replace('_', ' ')}
                                </span>
                              </div>
                              <p className="text-sm text-[#3C4043] dark:text-[#D1D5DB] leading-relaxed">
                                {inq.description}
                              </p>
                              <div className="text-[11px] font-mono text-[#8E95A0]">
                                Received {formatDateTime(inq.createdAt)}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleIssueDemoFromInquiry(inq)}
                                className="h-9 px-4 rounded-full bg-gradient-to-r from-[#10B981] to-[#22C55E] text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-[0_6px_16px_rgba(16,185,129,0.25)] whitespace-nowrap"
                              >
                                <Clock className="w-3.5 h-3.5" />
                                <span>
                                  {inq.status === 'demo_issued' ? 'Reissue Demo' : 'Issue Demo'}
                                </span>
                              </button>

                              {inq.status !== 'archived' ? (
                                <button
                                  type="button"
                                  onClick={() => void handleUpdateInquiry(inq, 'archived')}
                                  className="h-9 px-3.5 rounded-full border border-[#DADCE0] dark:border-white/15 text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#111315] dark:hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap"
                                >
                                  <Archive className="w-3.5 h-3.5" />
                                  <span>Archive</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void handleUpdateInquiry(inq, 'new')}
                                  className="h-9 px-3.5 rounded-full border border-[#DADCE0] dark:border-white/15 text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#111315] dark:hover:text-white whitespace-nowrap"
                                >
                                  Restore
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ============ DEMO TRIALS TAB ============ */}
              {activeTab === 'demos' && (
                <div className="space-y-5">
                  <form
                    onSubmit={handleQuickIssueDemo}
                    className="rounded-[24px] bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/[0.08] p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
                  >
                    <div className="lg:col-span-3">
                      <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] mb-1">
                        Visitor Name
                      </label>
                      <input
                        type="text"
                        value={demoName}
                        onChange={(e) => setDemoName(e.target.value)}
                        placeholder="Prospect name"
                        className={inputCls}
                      />
                    </div>
                    <div className="lg:col-span-4">
                      <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] mb-1">
                        Email
                      </label>
                      <input
                        type="email"
                        required
                        value={demoEmail}
                        onChange={(e) => setDemoEmail(e.target.value)}
                        placeholder="prospect@company.com"
                        className={inputCls}
                      />
                    </div>
                    <div className="lg:col-span-3">
                      <label className="block text-[11px] font-medium text-[#5F6368] dark:text-[#9AA0A6] mb-1">
                        Duration
                      </label>
                      <SelectDropdown
                        value={String(demoHours)}
                        onChange={(val) =>
                          setDemoHours(Number(val) as 24 | 48 | 72 | 168)
                        }
                        shape="rounded"
                        ariaLabel="Demo trial duration"
                        options={[
                          { value: '24', label: '24 Hours' },
                          { value: '48', label: '48 Hours' },
                          { value: '72', label: '72 Hours' },
                          { value: '168', label: '7 Days' },
                        ]}
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <button
                        type="submit"
                        disabled={quickBusy}
                        className="w-full h-11 px-4 rounded-2xl bg-gradient-to-r from-[#10B981] to-[#22C55E] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-[0_8px_18px_rgba(16,185,129,0.25)] whitespace-nowrap"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>Issue Demo</span>
                      </button>
                    </div>
                  </form>

                  <div className="rounded-[28px] bg-white dark:bg-[#222222] border border-[#E8EAED] dark:border-white/[0.08] overflow-hidden">
                    <div className="px-6 py-4 border-b border-[#F1F3F4] dark:border-white/[0.08] flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-[#111315] dark:text-white">
                        Temporary Trial Accounts ({filteredDemos.length})
                      </h2>
                    </div>

                    {filteredDemos.length === 0 ? (
                      <div className="py-14 text-center text-sm text-[#5F6368] dark:text-[#9AA0A6]">
                        No demo accounts issued yet. Issue one above or directly from your Direct
                        Inquiries inbox.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#F1F3F4] dark:divide-white/[0.06]">
                        {filteredDemos.map((demo) => {
                          const isExpired =
                            Boolean(demo.expiresAt) && demo.expiresAt! <= new Date().toISOString();
                          const live = demo.isActive && !isExpired;
                          return (
                            <div
                              key={demo.id}
                              className="px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#111315] dark:text-white">
                                  <span>{demo.name}</span>
                                  <span className="font-mono text-xs font-normal text-[#5F6368] dark:text-[#9AA0A6]">
                                    {demo.email}
                                  </span>
                                  <span
                                    className={`text-xs font-semibold ${
                                      live ? 'text-[#10B981]' : 'text-[#D93025]'
                                    }`}
                                  >
                                    · {!demo.isActive ? 'Revoked' : isExpired ? 'Expired' : 'Active'}
                                  </span>
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-[#5F6368] dark:text-[#9AA0A6]">
                                  <span>Expires {formatDateTime(demo.expiresAt)}</span>
                                  <span>· {demo.runsPlayed} runs</span>
                                  {demo.runsPlayed > 0 && <span>· Avg {demo.avgScore}/100</span>}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => void handleExtendDemo(demo, 48)}
                                  className="h-8 px-3 rounded-full bg-[#ECFDF5] dark:bg-[#10B981]/15 text-[#047857] dark:text-[#6EE7B7] text-xs font-semibold whitespace-nowrap"
                                >
                                  +48h
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleExtendDemo(demo, 168)}
                                  className="h-8 px-3 rounded-full bg-[#ECFDF5] dark:bg-[#10B981]/15 text-[#047857] dark:text-[#6EE7B7] text-xs font-semibold whitespace-nowrap"
                                >
                                  +7d
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleResetPassword(demo)}
                                  className="h-8 px-3 rounded-full border border-[#DADCE0] dark:border-white/15 text-xs font-medium text-[#111315] dark:text-white inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <KeyRound className="w-3 h-3" />
                                  <span>Reset PW</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleToggleUserActive(demo)}
                                  className="h-8 px-3 rounded-full border border-[#DADCE0] dark:border-white/15 text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#D93025] whitespace-nowrap"
                                >
                                  {demo.isActive ? 'Revoke' : 'Restore'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* Subtle Security Footer Note */}
          <div className="pt-2 flex items-center justify-between text-[11px] text-[#8E95A0] dark:text-[#6E737B]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" />
              <span>Owner-exclusive access · Paid seat limits enforced in SQLite</span>
            </span>
            <span className="hidden sm:inline-flex items-center gap-1.5 font-mono">
              <Activity className="w-3.5 h-3.5" />
              <span>Cognitive Arena</span>
            </span>
          </div>
        </main>
      </div>

      {/* ONE-TIME CREDENTIAL SHEET MODAL */}
      {credModal && (
        <CredentialSheetModal
          title={credModal.title}
          subtitle={credModal.subtitle}
          credentials={credModal.credentials}
          onClose={() => setCredModal(null)}
        />
      )}
    </div>
  );
};
