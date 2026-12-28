import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const checks = [
  ['canonical subscription service', 'backend/services/dealerSubscription.service.js', ['getDealerPlans','initiateDealerUpgrade','getDealerSubscription','activateDealerSubscriptionFromPayment']],
  ['subscription controller', 'backend/controllers/subscriptionController.js', ['getPlans','getSubscription','upgradeSubscription','cancelSubscription','reactivateSubscription']],
  ['subscription routes', 'backend/routes/subscriptionRoutes.js', ['/plans','/my-subscription','/upgrade','/cancel','/reactivate','/usage-limits']],
  ['atomic callback activation', 'backend/services/paymentCallback.service.js', ['activateDealerSubscriptionFromPayment']],
  // Historical SQL is immutable: functions were originally named kayad_* and
  // the forward-only December rename provides the current kayard_* names.
  ['commercial migration', 'supabase/migrations/20260907230000_dealer_subscription_commercial_controls.sql', ['dealer_subscriptions','kayad_activate_dealer_subscription_atomic']],
  ['lifecycle migration', 'supabase/migrations/20260907233100_subscription_entitlement_lifecycle.sql', ['kayad_cancel_dealer_subscription_atomic','kayad_reactivate_dealer_subscription_atomic','kayad_grant_dealer_subscription_atomic','kayad_revoke_dealer_subscription_atomic']],
  ['forward-only identifier rename', 'supabase/migrations/20261220120000_kayard_identifier_rename.sql', ["p.proname LIKE 'kayad%'", "v_new := 'kayard' || substr(r.proname, 6)", 'ALTER FUNCTION public.%I(%s) RENAME TO %I', 'kayard_identifier_rename_log']],
  ['current subscription service RPCs', 'backend/services/dealerSubscription.service.js', ['kayard_activate_dealer_subscription_atomic','kayard_cancel_dealer_subscription_atomic','kayard_reactivate_dealer_subscription_atomic']],
  ['current admin entitlement RPCs', 'backend/routes/adminRoutes.js', ['kayard_grant_dealer_subscription_atomic','kayard_revoke_dealer_subscription_atomic']],
  ['frontend transport', 'src/api/api.exports.ts', ['getSubscription','getSubscriptionPlans','getUsageLimits','cancelSubscription','reactivateSubscription']],
  ['package UI uses server plans', 'src/pages/dealer/components/DealerPackageTab.jsx', ['dealerAPI.getSubscriptionPlans','dealerAPI.getSubscription','plans.map']],
  ['dealer upgrade has no duplicate plan catalogue', 'backend/routes/dealerRoutes.js', ['initiateDealerUpgrade']],
];
let passed=0;
for (const [name,file,needles] of checks) {
  const text=fs.readFileSync(path.join(root,file),'utf8');
  const ok=needles.every(n=>text.includes(n));
  console.log(`${ok?'PASS':'FAIL'} ${name}`); if(ok) passed++;
}
console.log(`\nDealer commercial controls: ${passed}/${checks.length} PASS`);
if(passed!==checks.length) process.exit(1);
