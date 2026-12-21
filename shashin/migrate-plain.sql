-- Run once on the database made before encryption was dropped (adds the plain columns).
ALTER TABLE clients ADD COLUMN name TEXT;
ALTER TABLE photos ADD COLUMN date TEXT;
ALTER TABLE photos ADD COLUMN memo TEXT;
ALTER TABLE photos ADD COLUMN w INTEGER;
ALTER TABLE photos ADD COLUMN h INTEGER;
ALTER TABLE photos ADD COLUMN plain INTEGER NOT NULL DEFAULT 0;
ALTER TABLE msgs ADD COLUMN text TEXT;
