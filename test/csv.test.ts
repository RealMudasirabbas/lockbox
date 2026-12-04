import { expect, test } from 'vitest';
import { importPasswordCsv, parseCsv } from '../src/core/csv-import';

test('CSV parsing: quotes, escaped quotes, commas and newlines inside fields, BOM, CRLF', () => {
  const text = '﻿a,b,c\r\n"x, y","say ""hi""","line1\nline2"\r\n\r\n';
  expect(parseCsv(text)).toEqual([
    ['a', 'b', 'c'],
    ['x, y', 'say "hi"', 'line1\nline2'],
  ]);
});

test('Chrome / Edge export', () => {
  const csv = 'name,url,username,password,note\n' +
    'accounts.google.com,https://accounts.google.com/,ali@gmail.com,"p,ass""word",\n' +
    ',https://www.daraz.pk/login,ali,daraz pass  ,my shopping\n' +
    'empty,https://x.com,ali,,\n';
  const r = importPasswordCsv(csv, '2026-12-04T00:00:00.000Z');
  expect(r.format).toBe('Chrome / Edge');
  expect(r.skipped).toBe(1); // the row without a password
  expect(r.entries.map((e) => [e.title, e.username, e.password])).toEqual([
    ['accounts.google.com', 'ali@gmail.com', 'p,ass"word'],
    ['daraz.pk', 'ali', 'daraz pass  '], // title from the URL; passwords keep their spaces
  ]);
  expect(r.entries[1].notes).toBe('my shopping');
  expect(r.entries[0].tags).toEqual(['imported']);
  expect(new Set(r.entries.map((e) => e.id)).size).toBe(2);
});

test('Firefox export', () => {
  const csv = '"url","username","password","httpRealm","formActionOrigin","guid","timeCreated","timeLastUsed","timePasswordChanged"\n' +
    '"https://github.com","ali","gh-pass",,"https://github.com","{abc}","1","2","3"\n';
  const r = importPasswordCsv(csv);
  expect(r.format).toBe('Firefox');
  expect(r.entries[0]).toMatchObject({ title: 'github.com', username: 'ali', password: 'gh-pass', url: 'https://github.com' });
});

test('Bitwarden export keeps logins (with 2FA secrets) and skips other item types', () => {
  const csv = 'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n' +
    ',1,login,GitHub,,,0,https://github.com,ali,gh,otpauth://totp/GitHub:ali?secret=JBSWY3DPEHPK3PXP\n' +
    ',,note,My note,secret text,,0,,,,\n';
  const r = importPasswordCsv(csv);
  expect(r.format).toBe('Bitwarden');
  expect(r.skipped).toBe(1);
  expect(r.entries[0]).toMatchObject({ title: 'GitHub', password: 'gh', totp: 'otpauth://totp/GitHub:ali?secret=JBSWY3DPEHPK3PXP' });
});

test('helpful errors', () => {
  expect(() => importPasswordCsv('name,url\nx,y\n')).toThrow(/No "password" column/);
  expect(() => importPasswordCsv('name,url,username,password\n')).toThrow(/no password rows/);
});
