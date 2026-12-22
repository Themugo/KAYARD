-- Rollback for 20261220100000: intentionally a no-op. These objects exist on hosted independently of this migration (it only captures them
-- so a rebuilt database matches hosted); dropping them here would break the live payment and dispute flows.
SELECT 1;
