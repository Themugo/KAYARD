-- READ-ONLY. Exports the SQL that hosted itself recorded for the 40 hosted-only migration versions (the provenance of the 25 hosted-only functions and 7 hosted-only tables).
-- Run by the owner (or an approved read-only session), e.g.:
--   psql "$READONLY_DB_URL" -At -f supabase/preflight/EXPORT_HOSTED_MIGRATION_SQL_READONLY.sql
-- or per file:  \copy (select statements[1] from supabase_migrations.schema_migrations where version='20260920082107') to 'hosted-20260920082107.sql'
-- Nothing here writes. Commit the exported files under supabase/hosted-provenance/ ONLY after review; they are history, not migrations to re-run.
select version, name, length(statements[1]) as sql_chars
from supabase_migrations.schema_migrations
where version in ('20260919080655','20260919102410','20260919102636','20260919123200','20260919130150','20260919130936','20260919132826',
 '20260920070130','20260920070155','20260920071338','20260920071901','20260920072529','20260920082107','20260920082140','20260920082224','20260920082513',
 '20260920082805','20260920083055','20260920083755','20260920083803','20260920083823','20260920085258','20260920085330','20260920092129','20260920092138',
 '20260920094425','20260920094451','20260920094543','20260920094609','20260920094632','20260920095845','20260920095922','20260920100032','20260920100157',
 '20260922060249','20260922060356','20260922060428','20260922060457','20261211114235','20261212044325')
order by version;
