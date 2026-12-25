-- Read-only metadata query. Run privately against the KAYARD source database.
-- Keep the single managed_catalog result beside the private backup, never in Git.
WITH settings AS MATERIALIZED (
  SELECT pg_catalog.set_config('search_path','pg_catalog',true)
),
managed_tables AS MATERIALIZED (
  SELECT n.nspname AS schema,c.relname AS table,pg_catalog.pg_get_userbyid(c.relowner) AS owner,
         c.relrowsecurity AS rls,c.relforcerowsecurity AS force_rls,c.relkind AS kind,c.oid
  FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
  CROSS JOIN settings
  WHERE n.nspname IN ('auth','storage') AND c.relkind IN ('r','p')
),
columns AS (
  SELECT t.schema,t.table,a.attname AS column,pg_catalog.format_type(a.atttypid,a.atttypmod) AS type,
         a.attnotnull AS not_null,pg_catalog.pg_get_expr(d.adbin,d.adrelid) AS default,
         a.attidentity AS identity,a.attgenerated AS generated,
         CASE WHEN a.attcollation<>typ.typcollation AND a.attcollation<>0
              THEN CASE WHEN cn.nspname='pg_catalog' THEN pg_catalog.quote_ident(coll.collname)
                   ELSE pg_catalog.format('%I.%I',cn.nspname,coll.collname) END END AS custom_collation,
         a.attnum
  FROM managed_tables t JOIN pg_catalog.pg_attribute a ON a.attrelid=t.oid
  JOIN pg_catalog.pg_type typ ON typ.oid=a.atttypid
  LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid=t.oid AND d.adnum=a.attnum
  LEFT JOIN pg_catalog.pg_collation coll ON coll.oid=a.attcollation
  LEFT JOIN pg_catalog.pg_namespace cn ON cn.oid=coll.collnamespace
  WHERE a.attnum>0 AND NOT a.attisdropped
),
constraints AS (
  SELECT t.schema,t.table,k.conname AS name,k.contype AS type,pg_catalog.pg_get_constraintdef(k.oid) AS definition
  FROM managed_tables t JOIN pg_catalog.pg_constraint k ON k.conrelid=t.oid
),
enums AS (
  SELECT n.nspname AS schema,typ.typname AS name,array_agg(e.enumlabel ORDER BY e.enumsortorder) AS labels
  FROM pg_catalog.pg_enum e JOIN pg_catalog.pg_type typ ON typ.oid=e.enumtypid
  JOIN pg_catalog.pg_namespace n ON n.oid=typ.typnamespace
  WHERE n.nspname IN ('auth','storage') GROUP BY n.nspname,typ.typname
),
indexes AS (
  SELECT t.schema,t.table,idx.relname AS name,pg_catalog.pg_get_indexdef(i.indexrelid) AS definition
  FROM managed_tables t JOIN pg_catalog.pg_index i ON i.indrelid=t.oid
  JOIN pg_catalog.pg_class idx ON idx.oid=i.indexrelid
  WHERE NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint k WHERE k.conindid=i.indexrelid AND k.conrelid=t.oid)
)
SELECT pg_catalog.jsonb_build_object(
  'version',1,'captured_at',pg_catalog.clock_timestamp(),
  'server_version',pg_catalog.current_setting('server_version_num'),
  'schemas',jsonb_build_array('auth','storage'),
  'tables',COALESCE((SELECT jsonb_agg(to_jsonb(t)-'oid' ORDER BY t.schema,t.table) FROM managed_tables t),'[]'::jsonb),
  'columns',COALESCE((SELECT jsonb_agg(to_jsonb(c)-'attnum' ORDER BY c.schema,c.table,c.attnum) FROM columns c),'[]'::jsonb),
  'constraints',COALESCE((SELECT jsonb_agg(to_jsonb(k) ORDER BY k.schema,k.table,k.name) FROM constraints k),'[]'::jsonb),
  'enums',COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.schema,e.name) FROM enums e),'[]'::jsonb),
  'indexes',COALESCE((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.schema,i.table,i.name) FROM indexes i),'[]'::jsonb)
) AS managed_catalog;
