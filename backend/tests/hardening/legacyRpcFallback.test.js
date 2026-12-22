import http from "node:http";
import { createClient } from "@supabase/supabase-js";
import { installLegacyRpcFallback } from "../../utils/supabase.js";

let server; let base; const calls = [];
beforeAll(async () => {
  server = http.createServer((req, res) => {
    calls.push(req.url);
    res.setHeader("content-type", "application/json");
    if (req.url.includes("/rpc/kayad_old_only")) { res.end(JSON.stringify({ ok: true })); return; }
    if (req.url.includes("/rpc/kayard_new_ok")) { res.end(JSON.stringify({ ok: "new" })); return; }
    res.statusCode = 404; res.end(JSON.stringify({ code: "PGRST202", message: "Could not find the function", details: null, hint: null }));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((r) => server.close(r)));
const mk = () => { const c = createClient(base, "k", { auth: { persistSession: false, autoRefreshToken: false } }); installLegacyRpcFallback(c); calls.length = 0; return c; };

test("falls back to the old name when the renamed function does not exist yet", async () => {
  const { data, error } = await mk().rpc("kayard_old_only", { a: 1 });
  expect(error).toBeNull(); expect(data).toEqual({ ok: true });
  expect(calls.map((u) => u.split("?")[0])).toEqual(["/rest/v1/rpc/kayard_old_only", "/rest/v1/rpc/kayad_old_only"]);
});
test("keeps modifiers such as single() on the retried call", async () => {
  const { data, error } = await mk().rpc("kayard_old_only").single();
  expect(error).toBeNull(); expect(data).toEqual({ ok: true });
});
test("does nothing when the renamed function exists (one call only)", async () => {
  const { data } = await mk().rpc("kayard_new_ok"); expect(data).toEqual({ ok: "new" }); expect(calls).toHaveLength(1);
});
test("a function missing under both names returns the original error, not a crash", async () => {
  const { error } = await mk().rpc("kayard_nowhere"); expect(error.code).toBe("PGRST202"); expect(calls).toHaveLength(2);
});
test("non-renamed functions are never retried", async () => {
  const { error } = await mk().rpc("some_other_fn"); expect(error.code).toBe("PGRST202"); expect(calls).toHaveLength(1);
});
