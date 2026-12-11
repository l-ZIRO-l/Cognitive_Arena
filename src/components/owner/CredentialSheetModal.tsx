import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Mail, ShieldAlert, X } from 'lucide-react';
import type { OneTimeCredential } from '../../types/platform';

interface CredentialSheetModalProps {
  title: string;
  subtitle?: string;
  credentials: OneTimeCredential[];
  onClose: () => void;
}

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel cells starting with =, +, -, @, tab, CR).
 */
function safeCsvCell(value: string): string {
  const trimmed = value.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function formatExpiry(iso?: string | null): string {
  if (!iso) return 'No expiry';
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

export const CredentialSheetModal: React.FC<CredentialSheetModalProps> = ({
  title,
  subtitle,
  credentials,
  onClose,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const siteUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Ignore clipboard permission errors cleanly
    }
  };

  const handleCopyAll = () => {
    const lines = credentials.map((c) => {
      const expiryNote = c.expiresAt ? ` | Expires: ${formatExpiry(c.expiresAt)}` : '';
      const orgNote = c.orgName ? ` | Org: ${c.orgName}` : '';
      return `${c.name} (${c.role}) — Email: ${c.email} | Password: ${c.password}${orgNote}${expiryNote}`;
    });
    void copyText('all', `Cognitive Arena Login Credentials (${siteUrl})\n\n${lines.join('\n')}`);
  };

  const handleDownloadCsv = () => {
    const headers = ['Name', 'Email', 'Password', 'Role', 'Organization', 'Group', 'Expires At', 'Login URL'];
    const rows = credentials.map((c) => [
      safeCsvCell(c.name),
      safeCsvCell(c.email),
      safeCsvCell(c.password),
      safeCsvCell(c.role),
      safeCsvCell(c.orgName ?? ''),
      safeCsvCell(c.groupName ?? ''),
      safeCsvCell(c.expiresAt ?? ''),
      safeCsvCell(siteUrl),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cognitive-arena-credentials-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const singleDemo = credentials.length === 1 && credentials[0].role === 'demo' ? credentials[0] : null;
  const demoMailtoHref = singleDemo
    ? `mailto:${encodeURIComponent(singleDemo.email)}?subject=${encodeURIComponent(
        'Your Temporary Cognitive Arena Demo Credentials'
      )}&body=${encodeURIComponent(
        `Hi ${singleDemo.name},\n\nHere are your temporary credentials to explore all 5 adaptive games in Cognitive Arena:\n\nPortal: ${siteUrl}\nEmail: ${singleDemo.email}\nPassword: ${singleDemo.password}\nValid until: ${formatExpiry(
          singleDemo.expiresAt
        )}\n\nLet me know once you've explored the arena and we can set up seats for your team.\n\nBest regards,\nCognitive Arena`
      )}`
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cred-sheet-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[700px] rounded-[28px] bg-white dark:bg-[#242424] border border-[#E8EAED] dark:border-white/[0.12] shadow-[0_28px_70px_rgba(17,19,21,0.22)] overflow-hidden">
        {/* Header */}
        <div className="px-6 sm:px-7 pt-6 pb-4 flex items-start justify-between gap-4 border-b border-[#F1F3F4] dark:border-white/[0.08]">
          <div>
            <h2
              id="cred-sheet-title"
              className="text-xl font-semibold tracking-tight text-[#111315] dark:text-white"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="mt-1 text-xs sm:text-sm text-[#5F6368] dark:text-[#9AA0A6]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close credential sheet"
            className="w-9 h-9 rounded-full hover:bg-[#F1F3F4] dark:hover:bg-white/[0.08] flex items-center justify-center text-[#5F6368] dark:text-[#9AA0A6] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* One-time security notice */}
        <div className="mx-6 sm:mx-7 mt-5 rounded-2xl bg-[#FEF7E0] dark:bg-[#F9AB00]/12 border border-[#FDE293] dark:border-[#F9AB00]/25 px-4 py-3 flex items-start gap-2.5 text-xs text-[#7C4A03] dark:text-[#FCD34D]">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Save or copy these passwords now. They are stored strictly as one-way hashes in SQLite
            and cannot be viewed again after you close this sheet.
          </span>
        </div>

        {/* Credentials list */}
        <div className="px-6 sm:px-7 py-5 max-h-[340px] overflow-y-auto space-y-2.5">
          {credentials.map((cred) => {
            const singleLine = `Email: ${cred.email}\nPassword: ${cred.password}${
              cred.expiresAt ? `\nExpires: ${formatExpiry(cred.expiresAt)}` : ''
            }`;
            return (
              <div
                key={cred.id}
                className="rounded-2xl bg-[#F7F9FC] dark:bg-white/[0.04] border border-[#E8EAED] dark:border-white/[0.08] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#111315] dark:text-white">
                    <span className="truncate">{cred.name}</span>
                    <span className="text-xs font-normal text-[#5F6368] dark:text-[#9AA0A6]">
                      · {cred.role.replace('_', ' ')}
                      {cred.groupName ? ` · ${cred.groupName}` : ''}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-[#3C4043] dark:text-[#D1D5DB]">
                    <span>{cred.email}</span>
                    <span className="text-[#10B981] dark:text-[#34D399] font-semibold select-all">
                      {cred.password}
                    </span>
                    {cred.expiresAt && (
                      <span className="text-[#5F6368] dark:text-[#9AA0A6]">
                        Expires {formatExpiry(cred.expiresAt)}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void copyText(cred.id, singleLine)}
                  className="h-8 px-3.5 rounded-full border border-[#DADCE0] dark:border-white/15 bg-white dark:bg-[#2C2C2C] hover:bg-[#F8F9FA] dark:hover:bg-white/10 text-xs font-medium text-[#202124] dark:text-white inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                >
                  {copiedId === cred.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#10B981]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>

        {/* Footer actions */}
        <div className="px-6 sm:px-7 py-4 bg-[#FAFAFB] dark:bg-[#1E1E1E] border-t border-[#F1F3F4] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyAll}
              className="h-10 px-4 rounded-full bg-gradient-to-r from-[#10B981] to-[#22C55E] hover:brightness-105 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-[0_8px_20px_rgba(16,185,129,0.28)] whitespace-nowrap"
            >
              {copiedId === 'all' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedId === 'all' ? 'Copied All' : 'Copy All'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadCsv}
              className="h-10 px-4 rounded-full border border-[#DADCE0] dark:border-white/15 bg-white dark:bg-[#282828] hover:bg-[#F1F3F4] dark:hover:bg-white/10 text-xs font-semibold text-[#111315] dark:text-white inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download CSV</span>
            </button>

            {demoMailtoHref && (
              <a
                href={demoMailtoHref}
                className="h-10 px-4 rounded-full bg-[#1A73E8] hover:bg-[#1565D8] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Open Email Draft</span>
              </a>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-full text-xs font-semibold text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#111315] dark:hover:text-white whitespace-nowrap"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
