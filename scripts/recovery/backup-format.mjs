import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const sqlId = value => '"' + value.replaceAll('"', '""') + '"';
export const sqlText = value => "'" + value.replaceAll("'", "''") + "'";
export const qualified = (schema, table) => sqlId(schema) + '.' + sqlId(table);
export const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const ident = '"(?:[^"]|"")*"|[a-zA-Z_][a-zA-Z_0-9$]*';
const copy = new RegExp('^COPY (' + ident + ')\\.(' + ident + ') \\((.*)\\) FROM stdin;$');
const columnList = new RegExp('^(' + ident + ')(?:,\\s*|$)');
const unquote = value => value.startsWith('"') ? value.slice(1, -1).replaceAll('""', '"') : value.toLowerCase();

export function parseCopyHeaders(data) {
  const blocks = [], seen = new Set();
  let current = null;
  for (const line of data.split(/\r?\n/)) {
    if (current) {
      if (line === '\\.') { blocks.push(current); current = null; }
      else current.rows++;
      continue;
    }
    if (/^INSERT\s+INTO\b/i.test(line)) throw Error('INSERT data dump unsupported; use --data-only --use-copy.');
    if (!/^COPY\s/i.test(line)) continue;
    const match = copy.exec(line);
    if (!match) throw Error('Unsupported COPY header; no records imported.');
    const schema = unquote(match[1]), table = unquote(match[2]);
    let rest = match[3], columns = [];
    while (rest) {
      const m = columnList.exec(rest);
      if (!m) throw Error('Malformed COPY column list.');
      columns.push(unquote(m[1]));
      rest = rest.slice(m[0].length);
    }
    const key = qualified(schema, table);
    if (!columns.length || seen.has(key) || new Set(columns).size !== columns.length) throw Error('Duplicate or invalid COPY target: ' + key);
    seen.add(key);
    current = {schema, table, columns, rows: 0};
  }
  if (current || !blocks.length) throw Error('Data dump incomplete or no COPY blocks.');
  return blocks;
}

export function readBackup(directory) {
  const files = ['roles.sql', 'schema.sql', 'data.sql'];
  const manifest = path.join(directory, 'MANIFEST.json');
  const expected = new Map();
  if (fs.existsSync(manifest)) {
    const parsed = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    for (const item of parsed.files ?? []) expected.set(item.name, item.sha256);
  } else {
    // PowerShell Export-Csv Get-FileHash format; only the leaf names matter.
    const csv = fs.readFileSync(path.join(directory, 'CHECKSUMS.csv'), 'utf8').replace(/^\uFEFF/, '');
    for (const line of csv.split(/\r?\n/).slice(1).filter(Boolean)) {
      const m = /^"SHA256","([a-fA-F0-9]{64})","((?:[^"]|"")*)"$/.exec(line);
      if (!m) throw Error('Unrecognised CHECKSUMS.csv format.');
      expected.set(m[2].replaceAll('""', '"').split(/[\\/]/).at(-1), m[1]);
    }
  }
  const result = {};
  for (const file of files) {
    const bytes = fs.readFileSync(path.join(directory, file));
    if (!bytes.length || !expected.has(file) || hash(bytes) !== String(expected.get(file)).toLowerCase()) {
      throw Error('Backup missing, empty or checksum mismatch: ' + file);
    }
    result[file] = bytes.toString('utf8').replace(/^\uFEFF/, '');
  }
  return result;
}
