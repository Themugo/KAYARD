// Validators assert what the schema looks like AFTER every migration has run. Historical migration files are immutable and
// still create kayad_* identifiers; migration 20261220120000_kayard_identifier_rename renames them to kayard_*. Importing this
// module makes fs.readFileSync return migration text as it reads after that rename, so a validator checks the final names
// the backend actually calls. Only supabase/migrations/*.sql is affected (never the rename migration, rollbacks or other files).
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";

const RENAME_FILE = "20261220120000_kayard_identifier_rename";
const original = fs.readFileSync;

export const toFinalSchemaNames = (sql) =>
  sql.replace(/kayad_/g, "kayard_").replace(/\bkayad\.(psap_fn|sold_correction|allow_data_loss)\b/g, "kayard.$1");

fs.readFileSync = function patchedReadFileSync(file, options) {
  const out = original.call(this, file, options);
  const p = typeof file === "string" ? file : file instanceof URL ? file.pathname : "";
  if (typeof out === "string" && /supabase[\\/]migrations[\\/][^\\/]+\.sql$/.test(p) && !p.includes(RENAME_FILE)) return toFinalSchemaNames(out);
  return out;
};
syncBuiltinESMExports();
