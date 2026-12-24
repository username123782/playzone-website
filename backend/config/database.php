<?php
/**
 * PlayZone - database connection and global settings
 *
 * Defaults match a fresh XAMPP install (user "root", empty password).
 * For a real deployment override them with environment variables instead of
 * editing this file:  PLAYZONE_DB_HOST, PLAYZONE_DB_NAME, PLAYZONE_DB_USER,
 * PLAYZONE_DB_PASS  (and PLAYZONE_TIMEZONE).
 */

// All dates/times (booking "past" checks, schedules) use the local timezone.
date_default_timezone_set(getenv('PLAYZONE_TIMEZONE') ?: 'Africa/Cairo');

class Database {
    private $host;
    private $db_name;
    private $username;
    private $password;
    public  $conn;

    public function __construct() {
        $this->host     = getenv('PLAYZONE_DB_HOST') ?: 'localhost';
        $this->db_name  = getenv('PLAYZONE_DB_NAME') ?: 'playzone_db';
        $this->username = getenv('PLAYZONE_DB_USER') ?: 'root';
        $pass           = getenv('PLAYZONE_DB_PASS');
        $this->password = ($pass === false) ? '' : $pass;
    }

    public function getConnection() {
        $this->conn = null;
        try {
            $this->conn = new PDO(
                "mysql:host=" . $this->host . ";dbname=" . $this->db_name . ";charset=utf8mb4",
                $this->username,
                $this->password,
                [
                    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                    PDO::ATTR_EMULATE_PREPARES   => false,
                ]
            );
            // Keep MySQL's clock in step with PHP's (used by NOW() comparisons).
            $offset = (new DateTime('now'))->format('P');
            $this->conn->exec("SET time_zone = '" . $offset . "'");
        } catch (PDOException $exception) {
            // Never expose connection details to the client.
            error_log("[PlayZone] DB Connection Error: " . $exception->getMessage());
            header('Content-Type: application/json');
            http_response_code(503);
            echo json_encode(['success' => false, 'message' => 'Service temporarily unavailable. Please try again later.']);
            exit();
        }
        return $this->conn;
    }
}
