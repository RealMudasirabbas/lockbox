// Import passwords exported from Chrome, Edge, Firefox or Bitwarden (CSV files).
import { blankEntry, type LoginEntry } from './entries';

/** RFC 4180 CSV: quoted fields, "" escapes, commas and line breaks inside quotes, optional BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

// Column names used by the common exporters, in order of preference.
const COLUMNS = {
  title: ['name', 'title'],
  url: ['url', 'login_uri', 'website', 'uri'],
  username: ['username', 'login_username', 'login', 'email'],
  password: ['password', 'login_password'],
  notes: ['note', 'notes', 'extra'],
  totp: ['login_totp', 'totp', 'otpauth'],
};

export interface CsvImportResult {
  entries: LoginEntry[];
  skipped: number;
  format: string;
}

export function importPasswordCsv(text: string, now = new Date().toISOString()): CsvImportResult {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error('The file has no password rows');
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (names: string[]) => names.map((n) => header.indexOf(n)).find((i) => i >= 0) ?? -1;
  const idx = Object.fromEntries(Object.entries(COLUMNS).map(([k, names]) => [k, col(names)])) as Record<keyof typeof COLUMNS, number>;
  if (idx.password < 0) throw new Error('No "password" column found. Export the CSV from your browser’s password manager.');
  const format = header.includes('login_uri') ? 'Bitwarden' : header.includes('httprealm') ? 'Firefox' : header.includes('name') ? 'Chrome / Edge' : 'CSV';
  const typeCol = header.indexOf('type'); // Bitwarden also exports notes and cards; keep logins only

  const entries: LoginEntry[] = [];
  let skipped = 0;
  for (const r of rows.slice(1)) {
    const get = (i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
    if ((typeCol >= 0 && get(typeCol) && get(typeCol) !== 'login') || !get(idx.password)) {
      skipped++;
      continue;
    }
    const url = get(idx.url);
    const e = blankEntry('login', now) as LoginEntry;
    e.url = url;
    e.title = get(idx.title) || hostLabel(url) || get(idx.username) || 'Imported login';
    e.username = get(idx.username);
    e.password = r[idx.password] ?? ''; // passwords keep their spaces
    e.notes = get(idx.notes);
    e.totp = get(idx.totp);
    e.tags = ['imported'];
    entries.push(e);
  }
  return { entries, skipped, format };
}

function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}
