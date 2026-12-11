import type { Row } from 'write-excel-file/browser';

export interface ParsedSheetMember {
  email: string;
  name: string;
  groupName: string;
  role?: 'member' | 'org_admin';
}

export interface SheetParseResult {
  members: ParsedSheetMember[];
  skippedRows: number;
  duplicateRows: number;
  fileName: string;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB guardrail
const MAX_IMPORT_ROWS = 500;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeCell(value: unknown, maxLen = 120): string {
  if (value === null || value === undefined) return '';
  const raw = String(value)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim();
  // Strip spreadsheet formula escape apostrophe if re-uploaded from a neutralized export
  const cleaned = raw.startsWith("'") && /^'[=+\-@]/.test(raw) ? raw.slice(1) : raw;
  return cleaned.slice(0, maxLen);
}

function safeSlug(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'organization'
  );
}

/**
 * RFC-4180 compliant CSV / TSV parser supporting quoted fields, embedded commas,
 * and escaped double-quotes without external dependencies.
 */
function parseDelimitedText(text: string, delimiter: ',' | '\t'): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const normalized = text.replace(/^\uFEFF/, ''); // strip UTF-8 BOM if present

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    const next = normalized[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(cell);
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
}

function normalizeRoleValue(raw: string): 'member' | 'org_admin' | undefined {
  const lowered = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!lowered) return undefined;
  if (lowered === 'org_admin' || lowered === 'admin' || lowered === 'organization_admin') {
    return 'org_admin';
  }
  if (lowered === 'member' || lowered === 'player' || lowered === 'student' || lowered === 'candidate') {
    return 'member';
  }
  return undefined;
}

function detectHeaderMapping(firstRow: string[]): {
  isHeader: boolean;
  emailIdx: number;
  nameIdx: number;
  groupIdx: number;
  roleIdx: number;
} {
  const lower = firstRow.map((c) => c.trim().toLowerCase());
  const emailIdx = lower.findIndex((c) => c.includes('email') || c === 'mail' || c === 'e-mail');
  const nameIdx = lower.findIndex(
    (c) =>
      c.includes('name') ||
      c === 'student' ||
      c === 'candidate' ||
      c === 'member'
  );
  const groupIdx = lower.findIndex(
    (c) =>
      c.includes('group') ||
      c.includes('cohort') ||
      c.includes('batch') ||
      c.includes('department') ||
      c.includes('dept') ||
      c.includes('team')
  );
  const roleIdx = lower.findIndex((c) => c.includes('role') || c.includes('access'));

  const hasEmailLikeInFirstRow = firstRow.some((c) => EMAIL_REGEX.test(c.trim()));
  const isHeader = !hasEmailLikeInFirstRow && (emailIdx !== -1 || nameIdx !== -1 || groupIdx !== -1);

  if (isHeader) {
    return {
      isHeader: true,
      emailIdx: emailIdx !== -1 ? emailIdx : 0,
      nameIdx: nameIdx !== -1 ? nameIdx : emailIdx === 0 ? 1 : 0,
      groupIdx: groupIdx !== -1 ? groupIdx : 2,
      roleIdx,
    };
  }

  return {
    isHeader: false,
    emailIdx: 0,
    nameIdx: 1,
    groupIdx: 2,
    roleIdx: 3,
  };
}

/**
 * Parses an uploaded .xlsx, .csv, or .tsv spreadsheet into validated organization member rows.
 */
export async function parseMemberSheetFile(file: File): Promise<SheetParseResult> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('Spreadsheet file is too large (maximum 5 MB).');
  }

  const lowerName = file.name.toLowerCase();
  const isXlsx = lowerName.endsWith('.xlsx');
  const isCsv = lowerName.endsWith('.csv');
  const isTsv = lowerName.endsWith('.tsv') || lowerName.endsWith('.txt');

  if (!isXlsx && !isCsv && !isTsv) {
    throw new Error('Please upload an Excel (.xlsx) or CSV (.csv) spreadsheet.');
  }

  let rawGrid: string[][] = [];

  if (isXlsx) {
    try {
      const { readSheet } = await import('read-excel-file/browser');
      const sheetData = await readSheet(file);
      rawGrid = sheetData.map((r) => r.map((cell) => sanitizeCell(cell)));
    } catch {
      throw new Error('Unable to read this .xlsx file. Please use the Member Template or save as CSV.');
    }
  } else {
    const text = await file.text();
    const delimiter: ',' | '\t' = isTsv || (!text.includes(',') && text.includes('\t')) ? '\t' : ',';
    rawGrid = parseDelimitedText(text, delimiter).map((r) => r.map((c) => sanitizeCell(c)));
  }

  const nonEmptyRows = rawGrid.filter((r) => r.some((cell) => cell.length > 0));
  if (nonEmptyRows.length === 0) {
    throw new Error('The uploaded sheet is empty.');
  }

  const mapping = detectHeaderMapping(nonEmptyRows[0]);
  const dataRows = (mapping.isHeader ? nonEmptyRows.slice(1) : nonEmptyRows).slice(
    0,
    MAX_IMPORT_ROWS
  );

  const seenEmails = new Set<string>();
  const members: ParsedSheetMember[] = [];
  let skippedRows = 0;
  let duplicateRows = 0;

  for (const row of dataRows) {
    // Prefer mapped email column, or scan the row for an email-shaped cell if columns were reordered
    let email = (row[mapping.emailIdx] ?? '').trim().toLowerCase();
    if (!EMAIL_REGEX.test(email)) {
      const found = row.find((cell) => EMAIL_REGEX.test(cell.trim()));
      email = found ? found.trim().toLowerCase() : '';
    }

    if (!EMAIL_REGEX.test(email)) {
      skippedRows += 1;
      continue;
    }

    if (seenEmails.has(email)) {
      duplicateRows += 1;
      continue;
    }
    seenEmails.add(email);

    const rawName = (row[mapping.nameIdx] ?? '').trim();
    const name =
      rawName && !EMAIL_REGEX.test(rawName)
        ? rawName.slice(0, 80)
        : (email.split('@')[0] ?? 'Member').slice(0, 80);

    const rawGroup = mapping.groupIdx >= 0 ? (row[mapping.groupIdx] ?? '').trim() : '';
    const groupName = rawGroup && !EMAIL_REGEX.test(rawGroup) ? rawGroup.slice(0, 60) : '';

    const rawRole = mapping.roleIdx >= 0 ? (row[mapping.roleIdx] ?? '').trim() : '';
    const role = normalizeRoleValue(rawRole);

    members.push({ email, name, groupName, role });
  }

  if (members.length === 0) {
    throw new Error(
      'No valid member emails were found in the uploaded sheet. Make sure the Email column contains valid addresses.'
    );
  }

  return {
    members,
    skippedRows,
    duplicateRows,
    fileName: file.name,
  };
}

/**
 * Formats parsed sheet members into clean editable lines for the bulk provisioning box.
 */
export function formatMembersAsBulkLines(members: ParsedSheetMember[]): string {
  return members
    .map((m) => {
      const cols = [m.email, m.name];
      if (m.groupName || m.role) {
        cols.push(m.groupName);
      }
      if (m.role) {
        cols.push(m.role);
      }
      return cols.join(', ');
    })
    .join('\n');
}

/**
 * Generates and downloads a pre-formatted Excel (.xlsx) member onboarding template
 * with sample rows and a quick Instructions sheet, available in both Owner and Org Admin consoles.
 */
export async function downloadMemberTemplateSheet(orgName?: string): Promise<void> {
  const membersSheetData: Row[] = [
    [
      { value: 'Email', fontWeight: 'bold', backgroundColor: '#10B981', textColor: '#FFFFFF' },
      { value: 'Full Name', fontWeight: 'bold', backgroundColor: '#10B981', textColor: '#FFFFFF' },
      { value: 'Group / Cohort', fontWeight: 'bold', backgroundColor: '#10B981', textColor: '#FFFFFF' },
      { value: 'Role', fontWeight: 'bold', backgroundColor: '#10B981', textColor: '#FFFFFF' },
    ],
    [
      { value: 'aarav.sharma@organization.edu', type: String },
      { value: 'Aarav Sharma', type: String },
      { value: 'CSE Final Year', type: String },
      { value: 'member', type: String },
    ],
    [
      { value: 'meera.nair@organization.edu', type: String },
      { value: 'Meera Nair', type: String },
      { value: 'IT Placement Batch', type: String },
      { value: 'member', type: String },
    ],
    [
      { value: 'rohan.iyer@organization.edu', type: String },
      { value: 'Rohan Iyer', type: String },
      { value: 'ECE Honors', type: String },
      { value: 'member', type: String },
    ],
  ];

  const guideSheetData: Row[] = [
    [
      { value: 'Column', fontWeight: 'bold', backgroundColor: '#111315', textColor: '#FFFFFF' },
      { value: 'Required', fontWeight: 'bold', backgroundColor: '#111315', textColor: '#FFFFFF' },
      { value: 'Details & Examples', fontWeight: 'bold', backgroundColor: '#111315', textColor: '#FFFFFF' },
    ],
    [
      { value: 'Email', fontWeight: 'bold' },
      { value: 'Yes' },
      { value: 'Unique login email for each student/member (e.g. aarav@college.edu).' },
    ],
    [
      { value: 'Full Name', fontWeight: 'bold' },
      { value: 'Yes' },
      { value: 'Candidate display name shown in leaderboards and PDF reports.' },
    ],
    [
      { value: 'Group / Cohort', fontWeight: 'bold' },
      { value: 'Optional' },
      { value: 'Department or placement batch label (e.g. CSE Final Year, Batch 2026).' },
    ],
    [
      { value: 'Role', fontWeight: 'bold' },
      { value: 'Optional' },
      { value: 'Use "member" (default) or "org_admin". Leave blank to use the batch role selected on upload.' },
    ],
    [
      { value: 'Upload Tip', fontWeight: 'bold' },
      { value: 'Note' },
      { value: 'Replace the 3 sample rows in the Members tab, save as .xlsx or .csv, and upload in Owner Console.' },
    ],
  ];

  const fileName = orgName
    ? `${safeSlug(orgName)}-members-template.xlsx`
    : 'cognitive-arena-members-template.xlsx';

  const { default: writeXlsxFile } = await import('write-excel-file/browser');

  await writeXlsxFile([
    {
      data: membersSheetData,
      sheet: 'Members',
      stickyRowsCount: 1,
      columns: [{ width: 34 }, { width: 26 }, { width: 24 }, { width: 16 }],
    },
    {
      data: guideSheetData,
      sheet: 'Instructions',
      stickyRowsCount: 1,
      columns: [{ width: 20 }, { width: 14 }, { width: 72 }],
    },
  ]).toFile(fileName);
}
