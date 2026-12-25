import { qualified as q, sqlId as id, sqlText as lit } from './backup-format.mjs';
const key = x => q(x.schema, x.table);
const colKey = x => key(x) + '.' + id(x.column);
const objectKey = x => key(x) + '.' + id(x.name);
const enumKey = x => q(x.schema, x.name);
const managed = x => x.schema === 'auth' || x.schema === 'storage';
const labels = e => Array.isArray(e.labels) ? e.labels : e.labels.slice(1,-1).split(','); // snapshot labels are simple identifiers

function columnDefinition(c) {
  if (c.identity || (c.generated && c.generated !== 's')) throw Error('Unsupported managed identity/generated definition: ' + colKey(c));
  return id(c.column) + ' ' + c.type +
    (c.custom_collation ? ' COLLATE ' + c.custom_collation : '') +
    (c.generated ? ' GENERATED ALWAYS AS (' + c.default + ') STORED' : c.default != null ? ' DEFAULT ' + c.default : '') +
    (c.not_null ? ' NOT NULL' : '');
}

export function planManagedCompatibility(snapshot, local, copies) {
  const wanted = new Set(copies.filter(managed).map(key));
  const sourceTables = new Map(snapshot.tables.map(x => [key(x),x]));
  const sourceColumns = new Map(snapshot.columns.map(x => [colKey(x),x]));
  const localTables = new Set(local.tables.map(key));
  const localCols = new Map(local.columns.map(x => [colKey(x),x]));
  const localConstraints = new Set(local.constraints.map(objectKey));
  const localIndexes = new Set(local.indexes.map(objectKey));
  const localEnums = new Map(local.enums.map(e => [enumKey(e),e]));
  const issues = [], enumAdditions = [], ddl = [], changed = new Set();
  for (const b of copies.filter(managed)) {
    if (!sourceTables.has(key(b))) issues.push('Managed table absent from source catalog: ' + key(b));
    for (const name of b.columns) if (!sourceColumns.has(colKey({...b,column:name}))) issues.push('Managed COPY column absent from source catalog: ' + key(b) + '.' + id(name));
  }
  const wantedColumns = snapshot.columns.filter(c => wanted.has(key(c)));
  for (const c of wantedColumns) {
    const existing = localCols.get(colKey(c));
    if (existing && (existing.type !== c.type || existing.generated !== c.generated || existing.identity !== c.identity)) {
      issues.push('Existing managed column needs provider-version reconciliation: ' + colKey(c) + ' (' + existing.type + ' vs ' + c.type + ')');
    }
  }
  // Only source-backed enum additions; do not drop or reorder existing labels.
  for (const e of snapshot.enums) {
    const name = enumKey(e);
    const usesEnum = wantedColumns.some(c => c.type === e.schema + '.' + e.name || c.type === e.schema + '.' + e.name + '[]');
    if (!usesEnum) continue;
    const source = labels(e), existing = localEnums.get(name);
    if (!existing) { ddl.push('CREATE TYPE ' + name + ' AS ENUM (' + source.map(lit).join(',') + ');'); continue; }
    const present = labels(existing);
    if (source.filter(x => present.includes(x)).join('\0') !== present.filter(x => source.includes(x)).join('\0')) {
      issues.push('Existing managed enum ordering differs: ' + name); continue;
    }
    for (let i=source.length-1;i>=0;i--) {
      const label = source[i];
      if (present.includes(label)) continue;
      const next = source[i+1];
      enumAdditions.push('ALTER TYPE ' + name + ' ADD VALUE IF NOT EXISTS ' + lit(label) + (next ? ' BEFORE ' + lit(next) : '') + ';');
    }
  }
  for (const t of snapshot.tables.filter(t => wanted.has(key(t)))) {
    const name = key(t), cols = wantedColumns.filter(c => key(c) === name);
    if (!localTables.has(name)) {
      ddl.push('CREATE TABLE ' + name + ' (' + cols.map(columnDefinition).join(',\n') + ');');
      ddl.push('ALTER TABLE ' + name + ' OWNER TO ' + id(t.owner) + ';');
      if (t.rls) ddl.push('ALTER TABLE ' + name + ' ENABLE ROW LEVEL SECURITY;');
      if (t.force_rls) ddl.push('ALTER TABLE ' + name + ' FORCE ROW LEVEL SECURITY;');
      changed.add(name);
    } else {
      for (const c of cols.filter(c => !localCols.has(colKey(c)))) {
        ddl.push('ALTER TABLE ' + name + ' ADD COLUMN ' + columnDefinition(c) + ';');
        changed.add(name);
      }
    }
  }
  // Add source-defined constraints/indexes only where the managed structure was incomplete.
  // All tables/columns are created before any FK, so cross-table dependencies resolve.
  for (const c of [...snapshot.constraints].sort((a,b) => Number(a.type==='f')-Number(b.type==='f'))) {
    if (changed.has(key(c)) && !localConstraints.has(objectKey(c))) ddl.push('ALTER TABLE ' + key(c) + ' ADD CONSTRAINT ' + id(c.name) + ' ' + c.definition + ';');
  }
  for (const i of snapshot.indexes) if (changed.has(key(i)) && !localIndexes.has(objectKey(i))) ddl.push(i.definition + ';');
  if (issues.length) throw Error('Managed compatibility preflight failed:\n' + issues.join('\n'));
  return {enumAdditions, sql: ddl.join('\n'), changed:[...changed]};
}

export function copyChecks(copies) {
  const rows = copies.flatMap(b => b.columns.map(c => '(' + [b.schema,b.table,c].map(lit).join(',') + ')')).join(',\n');
  const counts = copies.map(b => '(' + [lit(b.schema),lit(b.table),b.rows].join(',') + ')').join(',\n');
  const preflight = `
CREATE TEMP TABLE recovery_columns(schema_name text, table_name text, column_name text);
INSERT INTO recovery_columns VALUES ${rows};
CREATE TEMP TABLE recovery_counts(schema_name text, table_name text, expected_count bigint);
INSERT INTO recovery_counts VALUES ${counts};
DO $check$
DECLARE problems text; t record; n bigint;
BEGIN
  SELECT string_agg(format('%I.%I.%I', e.schema_name,e.table_name,e.column_name), E'\\n' ORDER BY e.schema_name,e.table_name,e.column_name) INTO problems
  FROM recovery_columns e
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_namespace ns JOIN pg_catalog.pg_class c ON c.relnamespace=ns.oid
    JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid
    WHERE ns.nspname=e.schema_name AND c.relname=e.table_name AND a.attname=e.column_name
    AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped AND a.attgenerated=''
  );
  IF problems IS NOT NULL THEN RAISE EXCEPTION 'Missing/non-writable COPY targets:%', E'\\n'||problems; END IF;
  problems := NULL;
  FOR t IN SELECT * FROM recovery_counts LOOP
    EXECUTE format('SELECT count(*) FROM %I.%I',t.schema_name,t.table_name) INTO n;
    IF n<>0 THEN problems := concat_ws(E'\\n',problems,format('%I.%I already contains %s rows',t.schema_name,t.table_name,n)); END IF;
  END LOOP;
  IF problems IS NOT NULL THEN RAISE EXCEPTION 'Recovery requires empty COPY targets:%',E'\\n'||problems; END IF;
END $check$;
`;
  const verify = `
DO $check$
DECLARE problems text; t record; n bigint; f record; pairs text; nonnull text; anynonnull text;
BEGIN
  FOR t IN SELECT * FROM recovery_counts LOOP
    EXECUTE format('SELECT count(*) FROM %I.%I',t.schema_name,t.table_name) INTO n;
    IF n<>t.expected_count THEN problems := concat_ws(E'\\n',problems,format('%I.%I expected %s got %s',t.schema_name,t.table_name,t.expected_count,n)); END IF;
  END LOOP;
  IF problems IS NOT NULL THEN RAISE EXCEPTION 'COPY row-count verification failed:%',E'\\n'||problems; END IF;
  -- FK triggers were disabled temporarily to permit circular dependency loading.
  -- Check all actual FK constraints touching a restored table, including composite and self references.
  FOR f IN SELECT c.* FROM pg_catalog.pg_constraint c WHERE c.contype='f' AND
    (c.conrelid IN (SELECT to_regclass(format('%I.%I',schema_name,table_name)) FROM recovery_counts) OR
     c.confrelid IN (SELECT to_regclass(format('%I.%I',schema_name,table_name)) FROM recovery_counts))
  LOOP
    SELECT string_agg(format('p.%I = ch.%I',pa.attname,ca.attname),' AND ' ORDER BY k.ord),
           string_agg(format('ch.%I IS NOT NULL',ca.attname),' AND ' ORDER BY k.ord),
           string_agg(format('ch.%I IS NOT NULL',ca.attname),' OR ' ORDER BY k.ord)
    INTO pairs,nonnull,anynonnull
    FROM unnest(f.conkey,f.confkey) WITH ORDINALITY k(child,parent,ord)
    JOIN pg_catalog.pg_attribute ca ON ca.attrelid=f.conrelid AND ca.attnum=k.child
    JOIN pg_catalog.pg_attribute pa ON pa.attrelid=f.confrelid AND pa.attnum=k.parent;
    EXECUTE format('SELECT count(*) FROM %s ch WHERE ((%s) AND NOT EXISTS (SELECT 1 FROM %s p WHERE %s))%s',
      f.conrelid::regclass, nonnull, f.confrelid::regclass, pairs,
      CASE WHEN f.confmatchtype='f' THEN format(' OR ((%s) AND NOT (%s))',anynonnull,nonnull) ELSE '' END) INTO n;
    IF n<>0 THEN problems := concat_ws(E'\\n',problems,format('%s %I: %s orphan/partial keys',f.conrelid::regclass,f.conname,n)); END IF;
  END LOOP;
  IF problems IS NOT NULL THEN RAISE EXCEPTION 'Foreign-key verification failed:%',E'\\n'||problems; END IF;
  RAISE NOTICE 'All COPY row counts and restored-table foreign keys passed.';
END $check$;
`;
  return {preflight,verify};
}
