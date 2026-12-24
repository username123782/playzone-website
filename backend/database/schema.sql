-- PlayZone Database Schema (MySQL / MariaDB, e.g. XAMPP)
-- Complete schema for the PlayZone football/padel booking platform (no demo data).
--
-- !! WARNING: the next lines DELETE the database "playzone_db" if it already
-- !! exists and create it again from scratch. Use this file for a FIRST install
-- !! (or to reset everything). If you already have data you want to keep, import
-- !! upgrade_existing_database.sql instead.
--
-- How to import: phpMyAdmin -> Import -> choose this file -> Go
--   or:  mysql -u root < schema.sql

-- 1. Reset Database
DROP DATABASE IF EXISTS playzone_db;
CREATE DATABASE playzone_db DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE playzone_db;

-- 2. Users Table
CREATE TABLE users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(255) NOT NULL,
  role ENUM('player','owner','admin') NOT NULL DEFAULT 'player',
  phone VARCHAR(50) DEFAULT NULL,
  profile_image VARCHAR(1024) DEFAULT NULL,
  verification_id_path VARCHAR(1024) DEFAULT NULL,
  verification_contract_path VARCHAR(1024) DEFAULT NULL,
  verification_status ENUM('none','pending','verified','rejected') NOT NULL DEFAULT 'none',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  last_login DATETIME DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 3. Fields Table
CREATE TABLE fields (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  owner_id INT UNSIGNED NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  location VARCHAR(255) DEFAULT NULL,
  address VARCHAR(512) DEFAULT NULL,
  price_per_hour DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  sport_type ENUM('football','padel') NOT NULL DEFAULT 'football',
  capacity VARCHAR(50) DEFAULT NULL,
  amenities JSON DEFAULT NULL,
  payment_methods JSON DEFAULT NULL,
  max_booking_hours TINYINT UNSIGNED NOT NULL DEFAULT 8,
  instapay_account VARCHAR(100) DEFAULT NULL COMMENT 'Instapay address / phone shown to players',
  instapay_name VARCHAR(150) DEFAULT NULL COMMENT 'Merchant name shown to players',
  is_featured TINYINT(1) NOT NULL DEFAULT 0,
  is_available TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_fields_location (location),
  INDEX idx_fields_available (is_available, is_featured)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 4. Field Images Table
CREATE TABLE field_images (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  field_id INT UNSIGNED NOT NULL,
  image_url VARCHAR(1024) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (field_id) REFERENCES fields(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 5. Bookings Table
CREATE TABLE bookings (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  field_id INT UNSIGNED NOT NULL,
  player_id INT UNSIGNED NOT NULL,
  owner_id INT UNSIGNED NOT NULL,
  booking_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  duration_hours INT NOT NULL DEFAULT 1,
  total_price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  special_requests TEXT DEFAULT NULL,
  status ENUM('pending','confirmed','cancelled','completed') NOT NULL DEFAULT 'pending',
  payment_status ENUM('unpaid','paid','refunded') NOT NULL DEFAULT 'unpaid',
  payment_method VARCHAR(50) NOT NULL DEFAULT 'cash',
  payment_proof_path VARCHAR(1024) DEFAULT NULL,
  payment_proof_status ENUM('pending','approved','rejected') DEFAULT NULL,
  payment_proof_reviewed_at DATETIME DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (field_id) REFERENCES fields(id) ON DELETE CASCADE,
  FOREIGN KEY (player_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_bookings_field_date (field_id, booking_date),
  INDEX idx_bookings_player (player_id),
  INDEX idx_bookings_owner (owner_id),
  INDEX idx_bookings_proof (payment_proof_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 6. Amenities Table (master list)
CREATE TABLE amenities (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  icon VARCHAR(50) DEFAULT NULL,
  description TEXT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 7. Field Amenities (junction table)
CREATE TABLE field_amenities (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  field_id INT UNSIGNED NOT NULL,
  amenity_id INT UNSIGNED NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (field_id) REFERENCES fields(id) ON DELETE CASCADE,
  FOREIGN KEY (amenity_id) REFERENCES amenities(id) ON DELETE CASCADE,
  UNIQUE KEY unique_field_amenity (field_id, amenity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 8. Reviews Table
CREATE TABLE reviews (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  field_id INT UNSIGNED NOT NULL,
  player_id INT UNSIGNED NOT NULL,
  booking_id INT UNSIGNED DEFAULT NULL,
  rating TINYINT UNSIGNED NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (field_id) REFERENCES fields(id) ON DELETE CASCADE,
  FOREIGN KEY (player_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 9. Field Availability Table (weekly schedule per field)
CREATE TABLE field_availability (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  field_id INT UNSIGNED NOT NULL,
  day_of_week TINYINT UNSIGNED NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  is_available TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (field_id) REFERENCES fields(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 10. Transactions Table (payment records)
CREATE TABLE transactions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  booking_id INT UNSIGNED NOT NULL,
  player_id INT UNSIGNED NOT NULL,
  owner_id INT UNSIGNED NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  payment_method ENUM('cash','card','visa','fawry','wallet','bank_transfer','instapay') DEFAULT 'cash',
  transaction_status ENUM('pending','success','failed','refunded') DEFAULT 'pending',
  transaction_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
  FOREIGN KEY (player_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 11. Password reset tokens (only the SHA-256 hash of the token is stored)
CREATE TABLE password_resets (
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

-- 12. Failed login attempts (brute-force protection, survives cookie deletion)
CREATE TABLE login_attempts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  ip VARCHAR(45) NOT NULL,
  attempted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_attempt_email (email, attempted_at),
  INDEX idx_attempt_ip (ip, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 13. Seed data ---------------------------------------------------------
-- No user accounts or credentials are seeded. Create the administrator with
-- backend/database/set_admin.php after importing this schema.
-- Amenities master list (owners pick from these when adding a field)
INSERT INTO amenities (name, icon, description) VALUES
('Parking', 'fa-parking', 'On-site parking available'),
('Floodlights', 'fa-lightbulb', 'Night games with professional floodlights'),
('Changing Rooms', 'fa-door-open', 'Clean changing facilities available'),
('Showers', 'fa-shower', 'Hot shower facilities'),
('Restrooms', 'fa-restroom', 'Clean restroom facilities'),
('Drinking Water', 'fa-tint', 'Free drinking water station'),
('First Aid', 'fa-first-aid', 'First aid kit and trained personnel'),
('Equipment Rental', 'fa-futbol', 'Balls and equipment available for rent'),
('Seating Area', 'fa-chair', 'Spectator seating available'),
('WiFi', 'fa-wifi', 'Free WiFi access');
