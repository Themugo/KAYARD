# PERFORMANCE-AND-RELIABILITY-REPORT — NOT RUN
No load/concurrency tests executed (need staging). Known reliability items: Render free plan sleeps (keep-warm workflow mitigates); Redis free; hourly detectors now JS-scan bids in scan window (bounded by window); escrow cron phases isolated. Frontend build OK; large-chunk warning (>500 kB) noted, `validate:code-splitting` passes.
