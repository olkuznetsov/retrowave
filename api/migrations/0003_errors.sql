-- Emulator error reports (R8.2): type = 'error'
ALTER TABLE events ADD COLUMN kind TEXT;     -- start-failed | timeout | js-error | save-failed
ALTER TABLE events ADD COLUMN message TEXT;  -- sanitised: no URLs' queries, no file names of the player's own ROMs
ALTER TABLE events ADD COLUMN core TEXT;     -- EmulatorJS core
ALTER TABLE events ADD COLUMN browser TEXT;  -- coarse: "Safari iOS", "Chrome Android", "Firefox Windows"…
