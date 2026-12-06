// middleware/botChallenge.js
// Provider-neutral bot-challenge gate for public sign-up (registration audit 2026-12-06, H1).
//
// OFF by default: no provider is configured in this project, so nothing changes until the owner activates it.
//   BOT_CHALLENGE_MODE=enforce            turn the gate on (anything else = off)
//   BOT_CHALLENGE_PROVIDER=turnstile      verifier to use (registry below; add providers by registering a verifier)
//   BOT_CHALLENGE_SECRET=<server secret>  provider secret key (never logged, never returned)
// The client sends the solved token as JSON body field `botChallengeToken` or header `x-bot-challenge-token`.
// Fail-closed: when enforcement is on but the provider is unknown/unconfigured or unreachable, sign-up answers 503
// BOT_CHALLENGE_UNAVAILABLE instead of silently letting traffic through. Automated tests inject a verifier with
// setBotChallengeVerifier(); no provider is called and no credential is needed.
import { logWarn } from "../utils/logger.js";

const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const verifiers = {
  turnstile: async ({ token, secret, ip }) => {
    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set("remoteip", ip);
    const response = await fetch(TURNSTILE_VERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`provider status ${response.status}`);
    const data = await response.json();
    return data?.success === true;
  },
};

let injectedVerifier = null;
/** Test hook: pass an async ({token, ip}) => boolean, or null to clear. */
export const setBotChallengeVerifier = (fn) => { injectedVerifier = fn; };

export const botChallengeEnabled = (env = process.env) => String(env.BOT_CHALLENGE_MODE || "").toLowerCase() === "enforce";

export const botChallenge = async (req, res, next) => {
  if (!botChallengeEnabled()) return next();
  const unavailable = () => res.status(503).json({ success: false, code: "BOT_CHALLENGE_UNAVAILABLE", message: "Sign-up verification is temporarily unavailable. Please try again shortly." });
  try {
    const verify = injectedVerifier || verifiers[String(process.env.BOT_CHALLENGE_PROVIDER || "").toLowerCase()];
    const secret = process.env.BOT_CHALLENGE_SECRET;
    if (!verify || (!injectedVerifier && !secret)) {
      logWarn("Bot challenge enforced but provider/secret is not configured", { event: "bot_challenge.misconfigured" });
      return unavailable();
    }
    const token = String(req.body?.botChallengeToken || req.get?.("x-bot-challenge-token") || "").trim();
    if (!token) return res.status(400).json({ success: false, code: "BOT_CHALLENGE_REQUIRED", message: "Please complete the verification check and try again." });
    const ok = await verify({ token, secret, ip: req.ip });
    if (!ok) return res.status(400).json({ success: false, code: "BOT_CHALLENGE_FAILED", message: "Verification check failed. Please try again." });
    return next();
  } catch (error) {
    logWarn("Bot challenge provider error", { event: "bot_challenge.provider_error", reason: String(error?.message || error).slice(0, 120) });
    return unavailable();
  }
};
