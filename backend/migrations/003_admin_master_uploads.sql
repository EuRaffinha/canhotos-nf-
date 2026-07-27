ALTER TABLE canhotos
  MODIFY driver_id INT UNSIGNED NULL;

ALTER TABLE canhotos
  ADD COLUMN uploaded_by INT UNSIGNED NULL AFTER driver_id;

ALTER TABLE canhotos
  ADD COLUMN uploaded_by_role ENUM('master', 'admin', 'driver') NULL AFTER uploaded_by;

ALTER TABLE canhotos
  ADD COLUMN n_ctrl VARCHAR(80) NULL AFTER order_number;

UPDATE canhotos c
SET c.uploaded_by = COALESCE(c.uploaded_by, c.driver_id)
WHERE c.uploaded_by IS NULL;

UPDATE canhotos c
SET c.uploaded_by_role = CASE
  WHEN c.driver_id IS NOT NULL THEN 'driver'
  ELSE 'master'
END
WHERE c.uploaded_by_role IS NULL;

ALTER TABLE canhotos
  MODIFY uploaded_by INT UNSIGNED NOT NULL,
  MODIFY uploaded_by_role ENUM('master', 'admin', 'driver') NOT NULL;

CREATE INDEX canhotos_uploaded_by_index ON canhotos (uploaded_by);
CREATE INDEX canhotos_n_ctrl_index ON canhotos (n_ctrl);
