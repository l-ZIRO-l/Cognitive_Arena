import type {
  GameId,
  OrgAdminOverviewResponse,
  OrgMemberAnalyticsRow,
  OrgMemberRunDetail,
} from '../types/platform';

const GAME_LABELS: Record<GameId, string> = {
  motion: 'Motion',
  deductive: 'Deductive',
  inductive: 'Inductive',
  switch: 'Switch',
  grid: 'Grid',
};

const GAME_ORDER: GameId[] = ['motion', 'deductive', 'inductive', 'switch', 'grid'];

/**
 * Escapes printable ASCII text for PDF literal strings `( ... )`.
 * Strips non-Latin1/control characters to ensure clean, standards-compliant PDF 1.4 output.
 */
function pdfText(raw: string | number | null | undefined, maxLen = 96): string {
  const clean = String(raw ?? '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return clean.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function safeSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'report';
}

interface PageBuilder {
  ops: string[];
  cursorY: number;
}

/**
 * Pure TypeScript PDF 1.4 builder — zero external dependencies, zero window.open/popups,
 * zero HTML/XSS surface, instant Blob download inside sandboxed iframes.
 */
class SimplePdfDocument {
  private pages: PageBuilder[] = [];
  private readonly pageWidth = 595; // A4 portrait width (pt)
  private readonly pageHeight = 842; // A4 portrait height (pt)
  private readonly marginX = 42;
  private readonly bottomMargin = 54;

  constructor() {
    this.addPage();
  }

  private get current(): PageBuilder {
    return this.pages[this.pages.length - 1];
  }

  addPage(): void {
    this.pages.push({
      ops: [],
      cursorY: this.pageHeight - 48,
    });
  }

  ensureSpace(requiredHeight: number): void {
    if (this.current.cursorY - requiredHeight < this.bottomMargin) {
      this.addPage();
    }
  }

  drawHeaderBanner(title: string, subtitle: string, metaLine: string): void {
    const top = this.pageHeight - 36;
    const height = 74;
    const x = this.marginX;
    const w = this.pageWidth - this.marginX * 2;
    const y = top - height;

    // Soft emerald-tinted header band
    this.current.ops.push(`0.06 0.62 0.35 rg ${x} ${y} ${w} ${height} re f`);
    this.current.ops.push(`1 1 1 rg BT /F2 17 Tf ${x + 18} ${top - 28} Td (${pdfText(title, 64)}) Tj ET`);
    this.current.ops.push(`0.90 0.99 0.94 rg BT /F1 10 Tf ${x + 18} ${top - 46} Td (${pdfText(subtitle, 88)}) Tj ET`);
    this.current.ops.push(`0.82 0.97 0.89 rg BT /F1 8.5 Tf ${x + 18} ${top - 61} Td (${pdfText(metaLine, 96)}) Tj ET`);

    this.current.cursorY = y - 22;
  }

  drawSectionTitle(title: string): void {
    this.ensureSpace(34);
    const x = this.marginX;
    const y = this.current.cursorY;
    this.current.ops.push(`0.07 0.08 0.09 rg BT /F2 12 Tf ${x} ${y} Td (${pdfText(title, 80)}) Tj ET`);
    this.current.ops.push(
      `0.88 0.90 0.92 RG 0.8 w ${x} ${y - 6} m ${this.pageWidth - this.marginX} ${y - 6} l S`
    );
    this.current.cursorY = y - 22;
  }

  drawKpiRow(items: Array<{ label: string; value: string }>): void {
    this.ensureSpace(58);
    const x0 = this.marginX;
    const totalW = this.pageWidth - this.marginX * 2;
    const gap = 10;
    const cardW = (totalW - gap * (items.length - 1)) / items.length;
    const cardH = 46;
    const y = this.current.cursorY - cardH;

    items.forEach((item, idx) => {
      const cx = x0 + idx * (cardW + gap);
      this.current.ops.push(`0.97 0.98 0.99 rg ${cx.toFixed(1)} ${y.toFixed(1)} ${cardW.toFixed(1)} ${cardH} re f`);
      this.current.ops.push(`0.88 0.90 0.92 RG 0.6 w ${cx.toFixed(1)} ${y.toFixed(1)} ${cardW.toFixed(1)} ${cardH} re S`);
      this.current.ops.push(
        `0.38 0.41 0.45 rg BT /F1 8 Tf ${(cx + 10).toFixed(1)} ${(y + 31).toFixed(1)} Td (${pdfText(item.label, 28)}) Tj ET`
      );
      this.current.ops.push(
        `0.07 0.08 0.09 rg BT /F2 13 Tf ${(cx + 10).toFixed(1)} ${(y + 12).toFixed(1)} Td (${pdfText(item.value, 24)}) Tj ET`
      );
    });

    this.current.cursorY = y - 20;
  }

  drawTable(columns: Array<{ label: string; width: number }>, rows: string[][]): void {
    const x0 = this.marginX;
    const totalW = this.pageWidth - this.marginX * 2;
    const headerH = 22;
    const rowH = 19;

    const renderHeader = () => {
      const y = this.current.cursorY - headerH;
      this.current.ops.push(`0.94 0.96 0.98 rg ${x0} ${y} ${totalW} ${headerH} re f`);
      let cx = x0 + 6;
      for (const col of columns) {
        this.current.ops.push(
          `0.24 0.27 0.31 rg BT /F2 8 Tf ${cx.toFixed(1)} ${(y + 7).toFixed(1)} Td (${pdfText(col.label, 28)}) Tj ET`
        );
        cx += col.width;
      }
      this.current.cursorY = y;
    };

    this.ensureSpace(headerH + rowH + 8);
    renderHeader();

    if (rows.length === 0) {
      const y = this.current.cursorY - rowH;
      this.current.ops.push(
        `0.45 0.48 0.52 rg BT /F1 8.5 Tf ${x0 + 6} ${(y + 6).toFixed(1)} Td (No records recorded for this selection yet.) Tj ET`
      );
      this.current.cursorY = y - 14;
      return;
    }

    rows.forEach((row, idx) => {
      if (this.current.cursorY - rowH < this.bottomMargin) {
        this.addPage();
        renderHeader();
      }
      const y = this.current.cursorY - rowH;
      if (idx % 2 === 1) {
        this.current.ops.push(`0.985 0.99 0.995 rg ${x0} ${y} ${totalW} ${rowH} re f`);
      }
      this.current.ops.push(`0.92 0.93 0.95 RG 0.4 w ${x0} ${y} m ${x0 + totalW} ${y} l S`);

      let cx = x0 + 6;
      columns.forEach((col, cIdx) => {
        const maxChars = Math.max(8, Math.floor((col.width - 8) / 4.8));
        this.current.ops.push(
          `0.12 0.14 0.17 rg BT /F1 8.2 Tf ${cx.toFixed(1)} ${(y + 6).toFixed(1)} Td (${pdfText(row[cIdx] ?? '', maxChars)}) Tj ET`
        );
        cx += col.width;
      });
      this.current.cursorY = y;
    });

    this.current.cursorY -= 18;
  }

  buildBlob(): Blob {
    // Add subtle page footers
    const totalPages = this.pages.length;
    this.pages.forEach((page, index) => {
      const footerText = `Cognitive Arena Organization Report  |  Page ${index + 1} of ${totalPages}`;
      page.ops.push(
        `0.52 0.55 0.59 rg BT /F1 8 Tf ${this.marginX} 26 Td (${pdfText(footerText, 96)}) Tj ET`
      );
    });

    const objects: string[] = [];
    // Object 1: Catalog, Object 2: Pages, Object 3: Font Helvetica, Object 4: Font Helvetica-Bold
    objects.push('<< /Type /Catalog /Pages 2 0 R >>');

    const pageObjStart = 5;
    const pageRefs: string[] = [];
    for (let i = 0; i < this.pages.length; i++) {
      pageRefs.push(`${pageObjStart + i * 2} 0 R`);
    }
    objects.push(`<< /Type /Pages /Kids [${pageRefs.join(' ')}] /Count ${this.pages.length} >>`);
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

    for (let i = 0; i < this.pages.length; i++) {
      const contentObjNum = pageObjStart + i * 2 + 1;
      const stream = this.pages[i].ops.join('\n');
      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.pageWidth} ${this.pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>`
      );
      objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    }

    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [0];

    objects.forEach((body, idx) => {
      offsets.push(pdf.length);
      pdf += `${idx + 1} 0 obj\n${body}\nendobj\n`;
    });

    const xrefOffset = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += '0000000000 65535 f \n';
    for (let i = 1; i <= objects.length; i++) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

    return new Blob([pdf], { type: 'application/pdf' });
  }
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/**
 * Generates and downloads an executive Organization or Cohort PDF assessment report.
 */
export function downloadOrgSummaryPdf(
  overview: OrgAdminOverviewResponse,
  groupFilter?: string
): void {
  const doc = new SimplePdfDocument();
  const scopeLabel = groupFilter ? `Cohort: ${groupFilter}` : 'All Organization Cohorts';
  const generatedDate = new Date().toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const filteredMembers = groupFilter
    ? overview.members.filter((m) => (m.groupName || 'Unassigned') === groupFilter)
    : overview.members;

  const totalRuns = filteredMembers.reduce((sum, m) => sum + m.runsPlayed, 0);
  const participating = filteredMembers.filter((m) => m.runsPlayed > 0).length;
  const weightedScoreSum = filteredMembers.reduce((sum, m) => sum + m.avgScore * m.runsPlayed, 0);
  const avgScore = totalRuns > 0 ? Math.round(weightedScoreSum / totalRuns) : 0;
  const peakScore = filteredMembers.reduce((mx, m) => Math.max(mx, m.bestScore), 0);

  doc.drawHeaderBanner(
    `${overview.organization.name} - Assessment Report`,
    `Cognitive Arena Multi-Game Performance Summary (${scopeLabel})`,
    `Generated ${generatedDate}  |  Seats Used: ${overview.organization.activeSeatsUsed}/${overview.organization.seatLimit}  |  Members Included: ${filteredMembers.length}`
  );

  doc.drawKpiRow([
    { label: 'Members Included', value: String(filteredMembers.length) },
    { label: 'Active Participants', value: `${participating}/${filteredMembers.length}` },
    { label: 'Total Runs Completed', value: String(totalRuns) },
    { label: 'Avg / Peak Score', value: `${avgScore} / ${peakScore}` },
  ]);

  if (!groupFilter && overview.groups.length > 0) {
    doc.drawSectionTitle('Cohort Group Benchmarks');
    doc.drawTable(
      [
        { label: 'Cohort Group', width: 155 },
        { label: 'Members', width: 65 },
        { label: 'Active', width: 60 },
        { label: 'Runs', width: 60 },
        { label: 'Avg Score', width: 85 },
        { label: 'Peak Score', width: 86 },
      ],
      overview.groups.map((g) => [
        g.groupName,
        String(g.memberCount),
        `${g.activeParticipants}/${g.memberCount}`,
        String(g.totalRuns),
        g.totalRuns > 0 ? `${g.avgScore}/100` : '-',
        g.totalRuns > 0 ? `${g.bestScore}/100` : '-',
      ])
    );
  }

  doc.drawSectionTitle('5-Game Competency Breakdown');
  doc.drawTable(
    [
      { label: 'Assessment Module', width: 175 },
      { label: 'Total Runs', width: 95 },
      { label: 'Players', width: 80 },
      { label: 'Average Score', width: 80 },
      { label: 'Best Score', width: 81 },
    ],
    GAME_ORDER.map((gameId) => {
      const playedMembers = filteredMembers.filter((m) => m.gameStats[gameId].runsPlayed > 0);
      const runs = filteredMembers.reduce((s, m) => s + m.gameStats[gameId].runsPlayed, 0);
      const wSum = filteredMembers.reduce(
        (s, m) => s + m.gameStats[gameId].avgScore * m.gameStats[gameId].runsPlayed,
        0
      );
      const best = filteredMembers.reduce((mx, m) => Math.max(mx, m.gameStats[gameId].bestScore), 0);
      return [
        `${GAME_LABELS[gameId]} Challenge`,
        String(runs),
        String(playedMembers.length),
        runs > 0 ? `${Math.round(wSum / runs)}/100` : '-',
        runs > 0 ? `${best}/100` : '-',
      ];
    })
  );

  doc.drawSectionTitle('Member Performance Roster');
  doc.drawTable(
    [
      { label: 'Name', width: 112 },
      { label: 'Cohort', width: 78 },
      { label: 'Runs', width: 38 },
      { label: 'Avg', width: 42 },
      { label: 'Mot', width: 48 },
      { label: 'Ded', width: 48 },
      { label: 'Ind', width: 48 },
      { label: 'Swi', width: 48 },
      { label: 'Grd', width: 49 },
    ],
    filteredMembers.map((m) => [
      m.name,
      m.groupName || 'Unassigned',
      String(m.runsPlayed),
      m.runsPlayed > 0 ? String(m.avgScore) : '-',
      m.gameStats.motion.runsPlayed > 0 ? String(m.gameStats.motion.bestScore) : '-',
      m.gameStats.deductive.runsPlayed > 0 ? String(m.gameStats.deductive.bestScore) : '-',
      m.gameStats.inductive.runsPlayed > 0 ? String(m.gameStats.inductive.bestScore) : '-',
      m.gameStats.switch.runsPlayed > 0 ? String(m.gameStats.switch.bestScore) : '-',
      m.gameStats.grid.runsPlayed > 0 ? String(m.gameStats.grid.bestScore) : '-',
    ])
  );

  const slug = safeSlug(overview.organization.name);
  const scopeSlug = groupFilter ? safeSlug(groupFilter) : 'all';
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(doc.buildBlob(), `${slug}-report-${scopeSlug}-${dateStamp}.pdf`);
}

/**
 * Generates and downloads an individual member PDF report with per-game bests & recent runs.
 */
export function downloadMemberPdf(
  orgName: string,
  member: OrgMemberAnalyticsRow,
  runs: OrgMemberRunDetail[],
  benchmarkByGame?: Record<GameId, number>,
  benchmarkLabel = 'Cohort Avg'
): void {
  const doc = new SimplePdfDocument();
  const generatedDate = new Date().toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  doc.drawHeaderBanner(
    `${member.name} - Individual Cognitive Report`,
    `${orgName}  |  Cohort: ${member.groupName || 'Unassigned'}  |  ${member.email}`,
    `Generated ${generatedDate}  |  Total Completed Runs: ${member.runsPlayed}  |  Modules Completed: ${member.gamesCompleted}/5`
  );

  doc.drawKpiRow([
    { label: 'Total Runs', value: String(member.runsPlayed) },
    { label: 'Overall Avg Score', value: member.runsPlayed > 0 ? `${member.avgScore}/100` : '-' },
    { label: 'Peak Score', value: member.runsPlayed > 0 ? `${member.bestScore}/100` : '-' },
    { label: 'Modules Played', value: `${member.gamesCompleted}/5` },
  ]);

  doc.drawSectionTitle(`Module-by-Module Mastery (vs ${benchmarkLabel})`);
  doc.drawTable(
    [
      { label: 'Assessment Module', width: 138 },
      { label: 'Runs', width: 44 },
      { label: 'Avg', width: 58 },
      { label: 'Best', width: 58 },
      { label: 'vs Benchmark', width: 95 },
      { label: 'Highest Milestone', width: 118 },
    ],
    GAME_ORDER.map((gameId) => {
      const st = member.gameStats[gameId];
      const bench = benchmarkByGame?.[gameId] ?? 0;
      const deltaStr =
        st.runsPlayed > 0 && bench > 0
          ? `${st.avgScore - bench >= 0 ? '+' : ''}${st.avgScore - bench} (avg ${bench})`
          : bench > 0
          ? `avg ${bench}`
          : '-';
      return [
        `${GAME_LABELS[gameId]} Challenge`,
        String(st.runsPlayed),
        st.runsPlayed > 0 ? `${st.avgScore}/100` : '-',
        st.runsPlayed > 0 ? `${st.bestScore}/100` : '-',
        deltaStr,
        st.highestMilestone || '-',
      ];
    })
  );

  doc.drawSectionTitle('Recent Assessment Runs');
  doc.drawTable(
    [
      { label: 'Date', width: 92 },
      { label: 'Module', width: 88 },
      { label: 'Score', width: 55 },
      { label: 'Milestone', width: 96 },
      { label: 'Primary Metric', width: 180 },
    ],
    runs.slice(0, 40).map((r) => [
      r.completedAt.slice(0, 10),
      GAME_LABELS[r.gameId] ?? r.gameId,
      `${r.score}/100`,
      r.milestone || '-',
      `${r.primaryMetricLabel}: ${r.primaryMetricValue}`,
    ])
  );

  const slug = safeSlug(member.name);
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(doc.buildBlob(), `${slug}-cognitive-report-${dateStamp}.pdf`);
}
