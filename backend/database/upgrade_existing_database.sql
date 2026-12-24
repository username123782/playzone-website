-- PlayZone: upgrade an EXISTING playzone_db (keeps all your data).
-- Run once, e.g.:  mysql -u root playzone_db < upgrade_existing_database.sql
-- (If a statement says "Duplicate column", that part was already applied - ignore it.)
USE playzone_db;

ALTER TABLE fields
  ADD COLUMN sport_type ENUM('football','padel') NOT NULL DEFAULT 'football' AFTER address,
  ADD COLUMN instapay_account VARCHAR(100) DEFAULT NULL AFTER max_booking_hours,
  ADD COLUMN instapay_name VARCHAR(150) DEFAULT NULL AFTER instapay_account;

ALTER TABLE transactions
  MODIFY payment_method ENUM('cash','card','visa','fawry','wallet','bank_transfer','instapay') DEFAULT 'cash';

CREATE TABLE IF NOT EXISTS password_resets (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_reset_token (token_hash),
  INDEX idx_reset_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS login_attempts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  ip VARCHAR(45) NOT NULL,
  attempted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_attempt_email (email, attempted_at),
  INDEX idx_attempt_ip (ip, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX idx_fields_location ON fields (location);
CREATE INDEX idx_bookings_player ON bookings (player_id);
CREATE INDEX idx_bookings_owner ON bookings (owner_id);
CREATE INDEX idx_bookings_proof ON bookings (payment_proof_status);
