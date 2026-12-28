// Independent global control, stored in the existing platform settings registry.
// Never cache for authorization: a grant alone cannot enable selling.
import { findOne } from "../db/index.js";
import * as supabase from "../utils/supabase.js";
import { validateGrantInput } from "../utils/personalAuctionRules.js";

export const PERSONAL_AUCTION_POLICY_KEY = "personal_auction_selling_policy";
const unavailable = (cause) => Object.assign(new Error("Personal auction policy could not be verified. Please try again shortly."), { status: 503, code: "PERSONAL_AUCTION_GRANT_UNAVAILABLE", cause });

export async function getPersonalAuctionSellingPolicy() {
  let row;
  try { row = await findOne("system_settings", { key: PERSONAL_AUCTION_POLICY_KEY }); }
  catch (cause) { throw unavailable(cause); }
  return { enabled: row?.value?.enabled === true };
}

export async function setPersonalAuctionSellingPolicy({ actorId, enabled, reason }) {
  const checked = validateGrantInput({ enabled, reason });
  if (!checked.ok || reason.length > 1000) throw Object.assign(new Error("A valid switch and reason of 5–1000 characters are required."), { status: 400 });
  try {
    const { data, error } = await supabase.getSupabase().rpc("kayard_set_personal_auction_selling_policy", {
      p_enabled: enabled, p_actor: actorId, p_reason: checked.value.reason,
    });
    if (error || !data || typeof data.after !== "boolean") throw error || new Error("Invalid policy response");
    return data;
  } catch (cause) { throw unavailable(cause); }
}
