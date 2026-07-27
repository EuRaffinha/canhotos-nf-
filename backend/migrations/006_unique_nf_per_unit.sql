SET @db_name := DATABASE();

SET @duplicate_nf_count := (
  SELECT COUNT(*)
  FROM (
    SELECT unit, nf_number
    FROM canhotos
    WHERE nf_number IS NOT NULL
      AND nf_number <> ''
    GROUP BY unit, nf_number
    HAVING COUNT(*) > 1
  ) duplicated_nfs
);

SET @unit_nf_index_exists := (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = @db_name
    AND TABLE_NAME = 'canhotos'
    AND INDEX_NAME = 'canhotos_unit_nf_unique'
);

SET @sql := IF(
  @duplicate_nf_count = 0 AND @unit_nf_index_exists = 0,
  'CREATE UNIQUE INDEX canhotos_unit_nf_unique ON canhotos (unit, nf_number)',
  'SELECT ''Indice unico de NF nao criado: ja existe ou ha NFs duplicadas para revisar.'' AS status'
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
