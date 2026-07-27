SET @db_name := DATABASE();

ALTER TABLE canhotos
  MODIFY driver_id INT UNSIGNED NULL;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE canhotos ADD COLUMN uploaded_by INT UNSIGNED NULL AFTER driver_id',
    'SELECT ''uploaded_by ja existe'' AS status'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db_name
    AND TABLE_NAME = 'canhotos'
    AND COLUMN_NAME = 'uploaded_by'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE canhotos ADD COLUMN uploaded_by_role ENUM(''master'', ''admin'', ''driver'') NULL AFTER uploaded_by',
    'SELECT ''uploaded_by_role ja existe'' AS status'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db_name
    AND TABLE_NAME = 'canhotos'
    AND COLUMN_NAME = 'uploaded_by_role'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE canhotos ADD COLUMN n_ctrl VARCHAR(80) NULL AFTER order_number',
    'SELECT ''n_ctrl ja existe'' AS status'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db_name
    AND TABLE_NAME = 'canhotos'
    AND COLUMN_NAME = 'n_ctrl'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE canhotos ADD COLUMN nf_number VARCHAR(80) NULL AFTER n_ctrl',
    'SELECT ''nf_number ja existe'' AS status'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db_name
    AND TABLE_NAME = 'canhotos'
    AND COLUMN_NAME = 'nf_number'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE canhotos ADD COLUMN ocr_text TEXT NULL AFTER observation',
    'SELECT ''ocr_text ja existe'' AS status'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db_name
    AND TABLE_NAME = 'canhotos'
    AND COLUMN_NAME = 'ocr_text'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'ALTER TABLE canhotos ADD COLUMN ocr_confidence TINYINT UNSIGNED NULL AFTER ocr_text',
    'SELECT ''ocr_confidence ja existe'' AS status'
  )
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = @db_name
    AND TABLE_NAME = 'canhotos'
    AND COLUMN_NAME = 'ocr_confidence'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @master_id := (
  SELECT id
  FROM users
  WHERE role = 'master'
  ORDER BY id
  LIMIT 1
);

UPDATE canhotos c
LEFT JOIN users driver ON driver.id = c.driver_id
SET c.uploaded_by = COALESCE(c.uploaded_by, driver.id, @master_id)
WHERE c.uploaded_by IS NULL;

UPDATE canhotos c
LEFT JOIN users driver ON driver.id = c.driver_id
SET c.uploaded_by_role = CASE
  WHEN driver.id IS NOT NULL THEN 'driver'
  ELSE 'master'
END
WHERE c.uploaded_by_role IS NULL;

ALTER TABLE canhotos
  MODIFY uploaded_by INT UNSIGNED NOT NULL,
  MODIFY uploaded_by_role ENUM('master', 'admin', 'driver') NOT NULL;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'CREATE INDEX canhotos_uploaded_by_index ON canhotos (uploaded_by)',
    'SELECT ''canhotos_uploaded_by_index ja existe'' AS status'
  )
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = @db_name
    AND TABLE_NAME = 'canhotos'
    AND INDEX_NAME = 'canhotos_uploaded_by_index'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'CREATE INDEX canhotos_n_ctrl_index ON canhotos (n_ctrl)',
    'SELECT ''canhotos_n_ctrl_index ja existe'' AS status'
  )
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = @db_name
    AND TABLE_NAME = 'canhotos'
    AND INDEX_NAME = 'canhotos_n_ctrl_index'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql := (
  SELECT IF(
    COUNT(*) = 0,
    'CREATE INDEX canhotos_nf_number_index ON canhotos (nf_number)',
    'SELECT ''canhotos_nf_number_index ja existe'' AS status'
  )
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = @db_name
    AND TABLE_NAME = 'canhotos'
    AND INDEX_NAME = 'canhotos_nf_number_index'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
