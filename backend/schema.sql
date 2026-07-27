CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL,
  password VARCHAR(255) NOT NULL,
  role ENUM('master', 'admin', 'driver') NOT NULL,
  unit ENUM('FSA', 'LFR') NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY users_email_unique (email),
  KEY users_role_unit_index (role, unit)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_unit_access (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  unit ENUM('FSA', 'LFR') NOT NULL,
  granted_by INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY user_unit_access_unique (user_id, unit),
  KEY user_unit_access_granted_by_index (granted_by),
  CONSTRAINT user_unit_access_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT user_unit_access_granted_by_fk FOREIGN KEY (granted_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS canhotos (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  unit ENUM('FSA', 'LFR') NOT NULL,
  driver_id INT UNSIGNED NULL,
  uploaded_by INT UNSIGNED NOT NULL,
  uploaded_by_role ENUM('master', 'admin', 'driver') NOT NULL,
  order_number VARCHAR(60) NULL,
  n_ctrl VARCHAR(80) NULL,
  nf_number VARCHAR(80) NULL,
  image_path VARCHAR(500) NOT NULL,
  status ENUM('pendente', 'conferido', 'reprovado') NOT NULL DEFAULT 'pendente',
  observation TEXT NULL,
  ocr_text TEXT NULL,
  ocr_confidence TINYINT UNSIGNED NULL,
  reviewed_by INT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY canhotos_unit_nf_unique (unit, nf_number),
  KEY canhotos_nf_number_index (nf_number),
  KEY canhotos_unit_status_index (unit, status),
  KEY canhotos_driver_index (driver_id),
  KEY canhotos_uploaded_by_index (uploaded_by),
  KEY canhotos_n_ctrl_index (n_ctrl),
  KEY canhotos_order_number_index (order_number),
  KEY canhotos_created_at_index (created_at),
  CONSTRAINT canhotos_driver_fk FOREIGN KEY (driver_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT canhotos_uploaded_by_fk FOREIGN KEY (uploaded_by) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT canhotos_reviewed_by_fk FOREIGN KEY (reviewed_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Crie o primeiro usuario master pelo phpMyAdmin ou por um seed privado.
-- Depois, cadastre administradores e motoristas pela tela Usuarios.
-- O OCR grava o texto bruto e a confianca em ocr_text e ocr_confidence.
