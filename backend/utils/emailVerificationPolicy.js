// utils/emailVerificationPolicy.js
// Single source of truth for "is a verified email required before sign-in / protected access?".
//
// Production (NODE_ENV=production): ALWAYS required, independent of whether a transactional-email provider key is present.
//   The only way to relax it is the explicit, loudly named ALLOW_UNVERIFIED_EMAIL_IN_PRODUCTION=true override
//   (utils/env.js::validateEnv also warns about it). A missing BREVO_API_KEY never weakens the gate; production startup
//   refuses to boot without it (utils/env.js).
// Non-production: explicit REQUIRE_EMAIL_VERIFICATION=true|false wins; when unset it follows provider availability
//   (so local development without Brevo is not locked out), exactly as before.
export const isEmailVerificationRequired = (env = process.env) => {
  if (env.NODE_ENV === "production") {
    return env.ALLOW_UNVERIFIED_EMAIL_IN_PRODUCTION === "true" && env.REQUIRE_EMAIL_VERIFICATION === "false" ? false : true;
  }
  if (env.REQUIRE_EMAIL_VERIFICATION === "true") return true;
  if (env.REQUIRE_EMAIL_VERIFICATION === "false") return false;
  return Boolean(env.BREVO_API_KEY);
};
