import { claimVisitorEvent, __resetVisitorDedupeForTests } from "./visitorDedupe.js";

// Kept as the ad-specific entry point; the implementation is shared in visitorDedupe.js.
export const claimAdEvent = (req, adId, type) => claimVisitorEvent(req, "ad", adId, type);
export const __resetAdEventDedupeForTests = __resetVisitorDedupeForTests;
