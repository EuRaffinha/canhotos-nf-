ALTER TABLE canhotos
  ADD COLUMN IF NOT EXISTS nf_number VARCHAR(80) NULL AFTER order_number,
  ADD COLUMN IF NOT EXISTS ocr_text TEXT NULL AFTER observation,
  ADD COLUMN IF NOT EXISTS ocr_confidence TINYINT UNSIGNED NULL AFTER ocr_text;

CREATE INDEX IF NOT EXISTS canhotos_nf_number_index ON canhotos (nf_number);
