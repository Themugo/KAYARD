#!/usr/bin/env node
// Brand and legal identity gate. KAYARD.KE = marketplace brand; Kayard Motor Hub = registered business.
// Only customer-facing surfaces are checked; technical identifiers (kayard_* DB objects, CSS classes, header names, env vars) are exempt and documented.
import fs from "node:fs";
import path from "node:path";
const root = process.cwd();
const SKIP = /(^|\/)(node_modules|dist|docs|supabase|\.git|tests?|__tests__|e2e|ci)(\/|$)|\.test\.|\.spec\./;
const EXT = /\.(tsx?|jsx?|html|json|md|txt)$/;
const ALLOW = new Set(["src/context/BrandingContext.tsx", "src/config/brand.ts", "src/utils/brandName.ts"]); // repair legacy stored spellings by design
const targets = ["src", "public", "index.html", "backend/services", "backend/controllers", "backend/utils", "backend/routes", "backend/middleware", "backend/communications", "backend/config"];
const rules = [
  { id: "misspelled-brand", re: /\bKAYAD\b(?![_-])(?!\.(?:space))/g, msg: "KAYAD is a misspelling of the brand (use KAYARD.KE; legal contexts use Kayard Motor Hub)" },
  { id: "misspelled-brand-ke", re: /\bKAYAD\.KE\b/gi, msg: "KAYAD.KE is a misspelling" },
  { id: "spaced-brand", re: /\bKAYARD KE\b/g, msg: "Brand is written KAYARD.KE" },
  { id: "legal-entity-case", re: /KAYARD MOTOR HUB/g, msg: "Registered business name is written Kayard Motor Hub" },
  { id: "invented-suffix", re: /KAYARD(?:\.KE)? (?:Ltd|Limited)\b/g, msg: "Do not invent a legal-entity suffix; the registered name is Kayard Motor Hub" },
];
const out = [];
const walk = (p) => {
  const rel = path.relative(root, p).split(path.sep).join("/");
  if (!fs.existsSync(p) || SKIP.test(rel) || ALLOW.has(rel)) return;
  const st = fs.statSync(p);
  if (st.isDirectory()) return fs.readdirSync(p).forEach((n) => walk(path.join(p, n)));
  if (!EXT.test(p)) return;
  const text = fs.readFileSync(p, "utf8");
  text.split("\n").forEach((line, i) => {
    for (const r of rules) { r.re.lastIndex = 0; if (r.re.test(line)) out.push(`${rel}:${i + 1} [${r.id}] ${r.msg}`); }
  });
};
targets.forEach((t) => walk(path.join(root, t)));
// the legal pages must name the registered business
const legal = fs.readFileSync(path.join(root, "src/pages/LegalPage.tsx"), "utf8");
if (!/Kayard Motor Hub/.test(legal)) out.push("src/pages/LegalPage.tsx [legal-entity-missing] Terms/Privacy must name Kayard Motor Hub");
if (!fs.existsSync(path.join(root, "src/config/brand.ts"))) out.push("src/config/brand.ts missing");
if (out.length) { console.error(`brand-identity: ${out.length} violation(s)\n` + out.slice(0, 80).join("\n")); process.exit(1); }
console.log("brand-identity: OK");
