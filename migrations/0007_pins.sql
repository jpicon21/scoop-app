-- Sign-in PINs (worker/pin.ts): a player can set a 6-digit PIN, then sign in as their byline on another device.
-- pin_hash is HMAC-SHA256 keyed with the PIN_PEPPER secret, never the PIN. pin_fails counts wrong tries since the
-- last right one; every 5th locks the PIN until pin_locked_until (15 minutes, doubling, at most a day).
ALTER TABLE players ADD COLUMN pin_hash TEXT;
ALTER TABLE players ADD COLUMN pin_fails INTEGER NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN pin_locked_until TEXT;
