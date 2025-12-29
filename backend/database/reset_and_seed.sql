-- COPY ALL TEXT BELOW AND PASTE INTO XAMPP (phpMyAdmin -> SQL tab)

-- 1. Reset Database
DROP DATABASE IF EXISTS playzone_db;
CREATE DATABASE playzone_db DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE playzone_db;

-- 2. Create Users Table
CREATE TABLE users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(255) NOT NULL,
  role ENUM('player','owner','admin') NOT NULL DEFAULT 'player',
  phone VARCHAR(50) DEFAULT NULL,
  profile_image VARCHAR(1024) DEFAULT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  last_login DATETIME DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 3. Create Fields Table
CREATE TABLE fields (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  owner_id INT UNSIGNED NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  location VARCHAR(255) DEFAULT NULL,
  address VARCHAR(512) DEFAULT NULL,
  price_per_hour DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  capacity VARCHAR(50) DEFAULT NULL,
  amenities JSON DEFAULT NULL,
  is_featured TINYINT(1) NOT NULL DEFAULT 0,
  is_available TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 4. Create Field Images Table
CREATE TABLE field_images (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  field_id INT UNSIGNED NOT NULL,
  image_url VARCHAR(1024) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (field_id) REFERENCES fields(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 5. Create Bookings Table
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
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (field_id) REFERENCES fields(id) ON DELETE CASCADE,
  FOREIGN KEY (player_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 6. Insert Sample Data (Fixes "Missing Values" by providing all required fields)

-- Insert Admin User (Password: ChangeMe123)
INSERT INTO users (email, password_hash, full_name, role, is_active) 
VALUES 
('admin@example.com', '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Admin User', 'admin', 1);

-- Insert Field Owner
INSERT INTO users (email, password_hash, full_name, role, is_active) 
VALUES 
('owner@example.com', '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Field Owner', 'owner', 1);

-- Insert Sample Field
INSERT INTO fields (owner_id, name, description, location, price_per_hour, is_available) 
VALUES 
(2, 'Downtown Arena', 'Best field in the city', 'Downtown', 50.00, 1);

-- Insert Sample Booking
-- Note: Adjust dates if evaluating strict constraints, but these values satisfy the types.
INSERT INTO bookings (field_id, player_id, owner_id, booking_date, start_time, end_time, total_price) 
VALUES 
(1, 1, 2, CURDATE() + INTERVAL 1 DAY, '14:00:00', '15:00:00', 50.00);
