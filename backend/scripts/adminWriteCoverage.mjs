// Baseline report: admin WRITE routes in adminRoutes.js and which guard tokens appear in their declaration.
// Report only (exit 0). Used as the E1 starting measurement for the route-coverage test planned for later slices.
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../routes/adminRoutes.js", import.meta.url), "utf8");
const re = /router\.(post|put|patch|delete)\(\s*\n?\s*(["'`][^"'`]+["'`])([^;]{0,400}?)asyncHandler/g;
const rows = [];
for (let m; (m = re.exec(src)); ) {
  const guards = (m[3].match(/requireAdminPermission\([^)]*\)|requirePermission\([^)]*\)|authorize\([^)]*\)|adminOrSuper|ownerOnly|systemOwnerOnly|adminOnly|protectAccount/g) || []);
  rows.push({ verb: m[1].toUpperCase(), path: m[2].slice(1, -1), line: src.slice(0, m.index).split("\n").length, guards });
}
const noExplicit = rows.filter((r) => !r.guards.some((g) => /requireAdminPermission|requirePermission|authorize|adminOrSuper|ownerOnly|systemOwnerOnly/.test(g)));
const governance = rows.filter((r) => /users\/:id|staff/.test(r.path));
console.log(JSON.stringify({ totalWriteRoutes: rows.length, withoutExplicitRouteGuard: noExplicit.length, usingRegistry: rows.filter((r) => r.guards.some((g) => g.startsWith("requireAdminPermission"))).length, governanceRelated: governance.length, unguarded: noExplicit.map((r) => `${r.verb} ${r.path} (adminRoutes.js:${r.line})`) }, null, 1));
