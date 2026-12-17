import fs from "node:fs";

// The canonical admin dashboard is features/AdminView (the legacy pages/admin/AdminDashboard.jsx was retired on 2026-12-17).
const dashboard = fs.readFileSync("src/features/AdminView.tsx", "utf8");
const api = fs.readFileSync("src/api/api.exports.ts", "utf8");
const sidebar = fs.readFileSync("src/components/admin/AdminSidebar.tsx", "utf8") + "\n" + fs.readFileSync("src/components/admin/adminNavigation.ts", "utf8");
const enterprise = fs.readFileSync("src/components/enterprise/EnterpriseDashboard.jsx", "utf8");
const checks = [];
const add = (label, passed) => checks.push({ label, passed: Boolean(passed) });

add("Dashboard uses the existing admin stats API", dashboard.includes("adminAPI.stats") && api.includes("stats:") && api.includes("'/admin/stats'"));
add("Unavailable metrics are not silently converted to zero", dashboard.includes('Unavailable') && !/totalUsers:\s*s\.totalUsers\s*\|\|\s*0/.test(dashboard));
add("Hardcoded dashboard revenue and activity samples have been removed", !dashboard.includes("MONTHLY_REVENUE") && !dashboard.includes("RECENT_ACTIVITY") && !dashboard.includes("TOP_DEALERS") && !dashboard.includes("KES 456.8M"));
add("Existing admin control room destination is retained", dashboard.includes('/admin/control-room') && sidebar.includes("'/admin/control-room'"));

for (const check of checks) console.log(`${check.passed ? "PASS" : "FAIL"} ${check.label}`);
console.log(`\n${checks.filter((c) => c.passed).length}/${checks.length} checks passed.`);
if (checks.some((c) => !c.passed)) process.exitCode = 1;
