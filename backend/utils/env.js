// utils/env.js

// =============================
// 🧠 CORE GETTER
// =============================
export const getEnv = (key, { required = true, defaultValue = null, type = "string" } = {}) => {
  let value = process.env[key];

  if (!value) {
    if (required && defaultValue === null) {
      throw new Error(`❌ Missing env variable: ${key}`);
    }
    value = defaultValue;
  }

  if (type === "number") {
    const num = Number(value);
    if (isNaN(num)) {
      throw new Error(`❌ Env ${key} must be a number`);
    }
    return num;
  }

  if (type === "boolean") {
    return value === "true" || value === true || value === "TRUE" || value === "1" || value === "yes";
  }

  return value;
};

// =============================
// ✅ ENV VALIDATION
// =============================

// These are always required - server cannot function without them
const ALWAYS_REQUIRED_VARS = [
  { key: "PORT", desc: "Server port" },
];

// Required only in production — local development may rely on
// documented fallbacks, but a production deploy that silently falls
// back to localhost (FRONTEND_URL → http://localhost:3000 in server.js)
// produces wrong CORS/callback/email-link behavior with no loud error.
const PRODUCTION_REQUIRED_VARS = [
  { key: "FRONTEND_URL", desc: "Public frontend origin (CORS, email links)" },
  { key: "BACKEND_URL", desc: "Public backend origin (payment callbacks)" },
  { key: "SUPABASE_URL", desc: "Supabase project URL" },
  { key: "SUPABASE_SERVICE_ROLE_KEY", desc: "Supabase service-role key (SUPABASE_SERVICE_KEY is accepted as a legacy alias)" },
  { key: "JWT_SECRET", desc: "JWT signing secret" },
  { key: "REFRESH_TOKEN_SECRET", desc: "Refresh-token signing secret" },
  { key: "SESSION_SECRET", desc: "Express session secret" },
];

const FEATURE_GROUPS = [
  {
    label: "M-Pesa (Safaricom Daraja)",
    vars: ["MPESA_CONSUMER_KEY", "MPESA_CONSUMER_SECRET", "MPESA_SHORTCODE", "MPESA_PASSKEY"],
  },
  {
    label: "Cloudinary (image hosting)",
    vars: ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"],
  },
  {
    label: "Africa's Talking (SMS/OTP)",
    vars: ["AT_API_KEY", "AT_USERNAME"],
  },
  {
    label: "Twilio (WhatsApp)",
    vars: ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN"],
  },
  {
    label: "Brevo (transactional email)",
    vars: ["BREVO_API_KEY", "BREVO_FROM_EMAIL"],
  },
  {
    label: "Redis (caching)",
    vars: ["REDIS_URL"],
  },
  {
    label: "PostHog (error tracking)",
    vars: ["POSTHOG_API_KEY", "POSTHOG_HOST"],
  },
];

// Warn about missing secrets (but never fail - server can run with fallbacks)
const warnMissingSecrets = () => {
  const secrets = [
    { key: "JWT_SECRET", desc: "JWT signing secret" },
    { key: "SUPABASE_URL", desc: "Supabase project URL" },
    { key: "SUPABASE_SERVICE_ROLE_KEY", desc: "Supabase service_role key (not anon)" },
    { key: "SESSION_SECRET", desc: "Express session secret for secure cookies" },
    { key: "REFRESH_TOKEN_SECRET", desc: "Refresh token secret" },
    { key: "FRONTEND_URL", desc: "Frontend URL for CORS" },
    { key: "BACKEND_URL", desc: "Backend URL for callbacks" },
  ];

  for (const { key, desc } of secrets) {
    const configured = key === "SUPABASE_SERVICE_ROLE_KEY"
      ? (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY)
      : process.env[key];
    if (!configured) {
      console.warn(`  ⚠️  ${key} not set — using fallback for ${desc}`);
    }
  }
};

export const validateEnv = (opts = { silent: false }) => {
  let hasError = false;

  // ─── ALWAYS REQUIRED ─────────────────────────────────────────
  for (const { key, desc } of ALWAYS_REQUIRED_VARS) {
    try {
      getEnv(key, { required: true });
    } catch {
      console.error(`  ❌ Missing required env: ${key} (${desc})`);
      hasError = true;
    }
  }

  // ─── PRODUCTION SECRET/URL QUALITY CHECKS ───────────────────
  if (process.env.NODE_ENV === "production") {
    const secretKeys = ["JWT_SECRET", "REFRESH_TOKEN_SECRET", "SESSION_SECRET"];
    for (const key of secretKeys) {
      const value = process.env[key];
      if (value && value.length < 32) {
        console.error(`  ❌ ${key} must be at least 32 characters in production`);
        hasError = true;
      }
    }

    // Registration audit H3/L3: weak or placeholder signing secrets and a relaxed verification policy must not reach production.
    const PLACEHOLDER_SECRETS = /^(?:changeme|change[-_]me|your[-_ ]?secret|replace[-_ ]?me|example|placeholder|test[-_]?secret|dev[-_]?secret|development[-_]?secret)/i;
    for (const key of secretKeys) {
      const value = process.env[key];
      if (value && (PLACEHOLDER_SECRETS.test(value.trim()) || new Set(value).size < 8)) {
        console.error(`  ❌ ${key} looks like a placeholder or low-entropy value; set a random secret`);
        hasError = true;
      }
    }
    if (process.env.REQUIRE_EMAIL_VERIFICATION === "false" && process.env.ALLOW_UNVERIFIED_EMAIL_IN_PRODUCTION !== "true") {
      console.error("  ❌ REQUIRE_EMAIL_VERIFICATION=false is not allowed in production (email verification is mandatory)");
      hasError = true;
    }
    if (String(process.env.BOT_CHALLENGE_MODE || "").toLowerCase() === "enforce" && (!process.env.BOT_CHALLENGE_PROVIDER || !process.env.BOT_CHALLENGE_SECRET)) {
      console.error("  ❌ BOT_CHALLENGE_MODE=enforce requires BOT_CHALLENGE_PROVIDER and BOT_CHALLENGE_SECRET");
      hasError = true;
    }

    for (const key of ["FRONTEND_URL", "BACKEND_URL"]) {
      const value = process.env[key];
      if (value) {
        try {
          const url = new URL(value);
          if (url.protocol !== "https:") {
            console.error(`  ❌ ${key} must use HTTPS in production`);
            hasError = true;
          }
        } catch {
          console.error(`  ❌ ${key} must be a valid absolute URL`);
          hasError = true;
        }
      }
    }
  }

  // ─── PRODUCTION-ONLY REQUIRED ────────────────────────────────
  if (process.env.NODE_ENV === "production") {
    const hasServiceRoleKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY);
    for (const { key, desc } of PRODUCTION_REQUIRED_VARS) {
      if (key === "SUPABASE_SERVICE_ROLE_KEY" && hasServiceRoleKey) continue;
      if (!process.env[key]) {
        console.error(`  ❌ Missing production-required env: ${key} (${desc})`);
        hasError = true;
      }
    }

    // Core production integrations required for the current marketplace launch.
    // These are hard requirements because the current first-dealer journey needs
    // durable data, media uploads, transactional email and managed queue/rate-limit
    // infrastructure.
    const coreRequired = [
      ["CLOUDINARY_CLOUD_NAME", "Cloudinary cloud name"],
      ["CLOUDINARY_API_KEY", "Cloudinary API key"],
      ["CLOUDINARY_API_SECRET", "Cloudinary API secret"],
      ["BREVO_API_KEY", "Brevo API key"],
      ["BREVO_FROM_EMAIL", "Brevo sender email"],
      ["REDIS_URL", "Managed Redis connection"],
    ];
    for (const [key, desc] of coreRequired) {
      if (!process.env[key]) {
        console.error(`  ❌ Missing core production env: ${key} (${desc})`);
        hasError = true;
      }
    }

    // Payment/SMS/WhatsApp are real integrations, but they are not prerequisites
    // for registration, email verification or the first non-payment marketplace
    // listing. Their absence must therefore not prevent the API from starting.
    // When a deployment explicitly marks one of these capabilities as required,
    // fail closed until the complete provider credential set is present.
    const optionalFeatureGroups = [
      {
        flag: "REQUIRE_MPESA",
        label: "M-Pesa",
        vars: [
          ["MPESA_CONSUMER_KEY", "M-Pesa consumer key"],
          ["MPESA_CONSUMER_SECRET", "M-Pesa consumer secret"],
          ["MPESA_SHORTCODE", "M-Pesa shortcode"],
          ["MPESA_PASSKEY", "M-Pesa passkey"],
        ],
      },
      {
        flag: "REQUIRE_SMS",
        label: "Africa's Talking SMS",
        vars: [
          ["AT_API_KEY", "Africa's Talking API key"],
          ["AT_USERNAME", "Africa's Talking username"],
        ],
      },
      {
        flag: "REQUIRE_WHATSAPP",
        label: "Twilio WhatsApp",
        vars: [
          ["TWILIO_ACCOUNT_SID", "Twilio account SID"],
          ["TWILIO_AUTH_TOKEN", "Twilio auth token"],
          ["TWILIO_WHATSAPP_NUMBER", "Twilio WhatsApp sender"],
        ],
      },
    ];

    for (const group of optionalFeatureGroups) {
      if (process.env[group.flag] !== "true") continue;
      for (const [key, desc] of group.vars) {
        if (!process.env[key]) {
          console.error(`  ❌ ${group.flag}=true but ${key} is missing (${desc})`);
          hasError = true;
        }
      }
    }

    const optionalProviderState = [
      ["M-Pesa", ["MPESA_CONSUMER_KEY", "MPESA_CONSUMER_SECRET", "MPESA_SHORTCODE", "MPESA_PASSKEY"]],
      ["Africa's Talking", ["AT_API_KEY", "AT_USERNAME"]],
      ["Twilio WhatsApp", ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_WHATSAPP_NUMBER"]],
    ];
    for (const [label, vars] of optionalProviderState) {
      const configured = vars.every((key) => Boolean(process.env[key]));
      if (!configured) console.warn(`  ℹ️  ${label} unavailable — optional integration is not configured`);
    }
    if (process.env.DISABLE_REDIS === "true") {
      console.error("  ❌ DISABLE_REDIS=true is forbidden in production");
      hasError = true;
    }

  }

  // ─── WARN ABOUT MISSING SECRETS ─────────────────────────────
  // In production, the core secrets above are hard requirements and are
  // validated before the HTTP server starts. Development/test may continue
  // with explicit warnings so local setup remains practical.
  warnMissingSecrets();

  // ─── FEATURE GROUPS (warn if one var is set but others missing) ──
  if (!opts.silent) {
    for (const group of FEATURE_GROUPS) {
      const defined = group.vars.filter((k) => process.env[k]);
      const missing = group.vars.filter((k) => !process.env[k]);
      if (defined.length > 0 && defined.length < group.vars.length) {
        console.warn(`  ⚠️  ${group.label}: partial config — missing: ${missing.join(", ")}`);
      }
    }

    // ─── OPTIONAL RECOMMENDED (single vars) ──────────────────
    if (!process.env.REFERRAL_BONUS_KES) {
      console.warn("  ⚠️  REFERRAL_BONUS_KES not set — defaulting to 500");
    }
    if (!process.env.ESCROW_ACCOUNT_NUMBER) {
      console.warn("  ⚠️  ESCROW_ACCOUNT_NUMBER not set — escrow features limited");
    }
    if (!process.env.WEBHOIST_EMAIL) {
      console.warn("  ⚠️  WEBHOIST_EMAIL not set — superadmin bypass unavailable");
    }
  }

  if (hasError) {
    throw new Error("Environment validation failed — fix missing vars above");
  }

  console.log("  ✅ Env validated");
};
