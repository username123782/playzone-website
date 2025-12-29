<?php
// Session expires when browser closes - NO persistent login
if (session_status() === PHP_SESSION_NONE) {
    session_set_cookie_params([
        'lifetime' => 0, // Expires on browser close
        'path' => '/',
        'domain' => '',
        'secure' => false, // Set true for HTTPS
        'httponly' => true,
        'samesite' => 'Lax'
    ]);
    session_start();
}

class Session {
    public static function startSession($user_id, $email, $role) {
        // Regenerate session id for security
        session_regenerate_id(true);
        $_SESSION['user_id'] = $user_id;
        $_SESSION['email'] = $email;
        $_SESSION['role'] = $role;
        $_SESSION['logged_in'] = true;
        $_SESSION['last_activity'] = time();
    }

    public static function isLoggedIn() {
        return isset($_SESSION['logged_in']) && $_SESSION['logged_in'] === true;
    }

    public static function logout() {
        // Unset all session variables
        $_SESSION = [];

        // Delete session cookie
        if (ini_get("session.use_cookies")) {
            $params = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000,
                $params["path"], $params["domain"],
                $params["secure"], $params["httponly"]
            );
        }

        // Destroy the session
        session_destroy();
    }

    public static function getUserId() {
        return $_SESSION['user_id'] ?? null;
    }

    public static function isOwner() {
        return isset($_SESSION['role']) && $_SESSION['role'] === 'owner';
    }

    public static function isAdmin() {
        return isset($_SESSION['role']) && $_SESSION['role'] === 'admin';
    }

    public static function checkSessionTimeout($timeout_seconds = 1800) {
        if (!isset($_SESSION['last_activity'])) {
            return;
        }

        if (time() - $_SESSION['last_activity'] > $timeout_seconds) {
            // Timeout: logout user
            self::logout();
        } else {
            // Update last activity timestamp
            $_SESSION['last_activity'] = time();
        }
    }

    public static function getUserRole() {
        return $_SESSION['role'] ?? null;
    }
}
?>