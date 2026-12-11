import fs from "node:fs";
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const api = read("../src/services/vehicleApi.ts");
const client = read("../src/api/httpClient.ts");
const controller = read("../backend/controllers/carController.js");
const routes = read("../backend/routes/carRoutes.js");
const checks = [
<<<<<<< HEAD
  ["no FormData call hand-writes a multipart boundary", !/boundary\s*=/.test(api) && !/boundary\s*=/.test(client)],
  ["shared transport replaces the JSON default with multipart for FormData bodies", client.includes("config.headers.set('Content-Type', 'multipart/form-data')") && client.includes("config.data instanceof FormData")],
=======
  ["no browser FormData call manually sets multipart Content-Type", !api.includes("'Content-Type': 'multipart/form-data'")],
  ["shared transport removes inherited JSON Content-Type for FormData", client.includes("config.headers.delete('Content-Type')")],
>>>>>>> origin/main
  ["controller defines post-commit effects after listing persistence", controller.indexOf("const postCommitEffects") > controller.indexOf("car = await Car.create(body)")],
  ["post-commit effects use allSettled", controller.includes("Promise.allSettled(")],
  ["post-commit failures are logged with listing ID", controller.includes("Post-commit ${postCommitEffects[index][0]} failed")],
  ["idempotency key remains supported", api.includes("Idempotency-Key")],
  ["server still requires uploaded images", controller.includes("if (!req.files || req.files.length === 0)")],
  ["dealer verification and seller authorization remain on create route", routes.includes('sellerListingAccess({ write: true })') && routes.includes('requireDealerVerification') && routes.includes('upload.array("images"')],
];
let failed = 0;
for (const [name, ok] of checks) { console.log(`${ok ? "PASS" : "FAIL"} ${name}`); if (!ok) failed++; }
console.log(`Listing submission transport and commit-boundary checks: ${checks.length-failed}/${checks.length} PASS`);
process.exitCode = failed ? 1 : 0;
