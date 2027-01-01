import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { checkListingPathReadiness, REQUIRED_COLUMNS, REQUIRED_FUNCTIONS } from "../../services/listingPathReadiness.service.js";
import { describeListingDbError } from "../../controllers/carController.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrations = path.resolve(here, "../../../supabase/migrations");

const fakeClient = ({ missingColumns = [], missingFunctions = [] } = {}) => ({
  from: (table) => ({ select: (column) => ({ limit: async () => (missingColumns.includes(`${table}.${column}`) ? { error: { code: "42703", message: `column ${table}.${column} does not exist` } } : { error: null }) }) }),
  rpc: async (fn, args) => (missingFunctions.includes(fn) ? { error: { code: "PGRST202", message: "Could not find the function" } } : fn === "gov__dealer_may_publish" ? { data: false, error: null } : (args.p_dealer_id === null && args.p_idempotency_key === "" && Object.hasOwn(args, "p_request_hash") ? { error: { code: "P0001", message: "Dealer listing identity is incomplete" } } : { error: { code: "PGRST202", message: "Could not find the function" } })),
});

describe("listing path readiness", () => {
  test("every required column/function is created by the migration it names", () => {
    for (const [, column, migration] of REQUIRED_COLUMNS) {
      if (migration.startsWith("(")) continue;
      const file = path.join(migrations, migration);
      expect(fs.existsSync(file)).toBe(true);
      expect(fs.readFileSync(file, "utf8")).toContain(column);
    }
    for (const [fn, , migration] of REQUIRED_FUNCTIONS) {
      const file = path.join(migrations, migration);
      expect(fs.existsSync(file)).toBe(true);
      // Read the original bytes, not the test setup's final-schema name projection.
      const creation = fs.readFileSync(file).toString("utf8");
      if (fn === "kayard_create_dealer_listing_atomic") {
        // Historical migrations are immutable: the function was introduced
        // under its original name and renamed by the later identifier migration.
        expect(creation).toContain("CREATE OR REPLACE FUNCTION public.kayad_create_dealer_listing_atomic(");
        const rename = "20261220120000_kayard_identifier_rename.sql";
        expect(rename > migration).toBe(true);
        const renameSQL = fs.readFileSync(path.join(migrations, rename), "utf8");
        expect(renameSQL).toContain("p.proname LIKE 'kayad%'");
        expect(renameSQL).toContain("v_new := 'kayard' || substr(r.proname, 6);");
        expect(renameSQL).toContain("EXECUTE format('ALTER FUNCTION public.%I(%s) RENAME TO %I', r.proname, r.args, v_new);");
      } else {
        expect(creation).toContain(fn);
      }
    }
  });

  test("a complete database is ready", async () => {
    const r = await checkListingPathReadiness(fakeClient());
    expect(r.ready).toBe(true);
    expect(r.missing).toEqual([]);
  });

  test("names the exact missing column and the migration that adds it", async () => {
    const r = await checkListingPathReadiness(fakeClient({ missingColumns: ["cars.creation_idempotency_key"] }));
    expect(r.ready).toBe(false);
    expect(r.missing).toEqual([{ id: "cars.creation_idempotency_key", migration: "20261122120000_listing_creation_idempotency.sql" }]);
    expect(r.migrationsToReview).toEqual(["20261122120000_listing_creation_idempotency.sql"]);
  });

  test("a missing function is reported, a rejected dummy argument is not", async () => {
    const r = await checkListingPathReadiness(fakeClient({ missingFunctions: ["gov__dealer_may_publish"] }));
    expect(r.missing.map((m) => m.id)).toEqual(["function gov__dealer_may_publish"]);
  });

  test.each([{ code: "42501", message: "permission denied" }, { code: "57014", message: "timeout" }, { code: "P0001", message: "unexpected failure" }])("unexpected RPC response is not ready (%p)", async (error) => {
    const client = fakeClient();
    client.rpc = async () => ({ error });
    expect((await checkListingPathReadiness(client)).ready).toBe(false);
  });

  test("an unreachable database is unknown, never reported as ready", async () => {
    const r = await checkListingPathReadiness({ from: () => { throw new Error("network"); }, rpc: async () => { throw new Error("network"); } });
    expect(r.ready).toBe(false);
  });

  test("schema drift is a 503 with a stable code, not an opaque 500", () => {
    for (const code of ["42703", "42P01", "42883", "PGRST204", "PGRST202"]) {
      expect(describeListingDbError({ code, message: "x" })).toMatchObject({ status: 503, code: "LISTING_SCHEMA_OUT_OF_DATE" });
    }
  });
});
