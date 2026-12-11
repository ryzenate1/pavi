ALTER TABLE entries ADD COLUMN thumbnail_size INTEGER CHECK (thumbnail_size > 0);
