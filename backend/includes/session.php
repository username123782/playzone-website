<?php
/**
 * Session handling.
 *
 *  - Normal login  : cookie lasts until the browser is closed, idle timeout 30 min.
 *  - "Remember me" : cookie lasts 30 days (a small "playzone_remember" cookie
 *                    tells the next request to use the long lifetime).
 *
 * This file is the ONLY place that calls session_start(), so every endpoint
 * gets the same cookie flags (HttpOnly, SameSite, Secure on HTTPS).
 */
const PLAYZONE_REMEMBER_SECONDS = 2592000; // 30 days
const PLAYZONE_IDLE_SECONDS     = 1800;    // 30 minutes

function playzone_is_https(): bool {
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (!empty($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https');
}

if (session_status() === PHP_SESSION_NONE) {
    $remembered = isset($_COOKIE['playzone_remember']) && $_COOKIE['playzone_remember'] === '1';

    // Keep session files in our own private folder: some systems (e.g. Debian/Ubuntu)
    // clean the default folder after ~24 minutes, which would end "Remember me" sessions.
    $sessionDir = dirname(__DIR__) . '/private/sessions';
    if (!is_dir($sessionDir)) {
        @mkdir($sessionDir, 0700, true);
    }
    if (is_dir($sessionDir) && is_writable($sessionDir)) {
        session_save_path($sessionDir);
    }

    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.gc_maxlifetime', (string) PLAYZONE_REMEMBER_SECONDS);

    session_set_cookie_params([
        'lifetime' => $remembered ? PLAYZONE_REMEMBER_SECONDS : 0,
        'path'     => '/',
        'domain'   => '',
        'secure'   => playzone_is_https(),
        'httponly' => true,
        'samesite' => 'Lax'
    ]);
    session_start();
}

class Session {
    /** Log a user in. $remember = keep the login for 30 days. */
    public static function startSession($user_id, $email, $role, $remember = false) {
        session_regenerate_id(true);
        $_SESSION['user_id'] = $user_id;
        $_SESSION['email'] = $email;
        $_SESSION['role'] = $role;
        $_SESSION['logged_in'] = true;
        $_SESSION['remember'] = (bool) $remember;
        $_SESSION['last_activity'] = time();

        // session_regenerate_id() queued a plain session cookie; replace it with
        // one that carries the right lifetime (30 days when "Remember me").
        header_remove('Set-Cookie');
        $opts = [
            'path' => '/', 'secure' => playzone_is_https(),
            'httponly' => true, 'samesite' => 'Lax'
        ];
        if ($remember) {
            $expires = time() + PLAYZONE_REMEMBER_SECONDS;
            setcookie(session_name(), session_id(), $opts + ['expires' => $expires]);
            setcookie('playzone_remember', '1', $opts + ['expires' => $expires]);
        } else {
            setcookie(session_name(), session_id(), $opts + ['expires' => 0]);
            setcookie('playzone_remember', '', $opts + ['expires' => time() - 3600]);
        }
    }

    public static function isLoggedIn() {
        return isset($_SESSION['logged_in']) && $_SESSION['logged_in'] === true;
    }

    public static function logout() {
        $_SESSION = [];
        $params = session_get_cookie_params();
        $opts = ['expires' => time() - 42000, 'path' => $params['path'], 'domain' => $params['domain'],
                 'secure' => $params['secure'], 'httponly' => true, 'samesite' => 'Lax'];
        setcookie(session_name(), '', $opts);
        setcookie('playzone_remember', '', $opts);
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

    public static function checkSessionTimeout($timeout_seconds = PLAYZONE_IDLE_SECONDS) {
        if (!isset($_SESSION['last_activity'])) {
            return;
        }
        // "Remember me" sessions only expire after 30 days of inactivity.
        if (!empty($_SESSION['remember'])) {
            $timeout_seconds = PLAYZONE_REMEMBER_SECONDS;
        }
        if (time() - $_SESSION['last_activity'] > $timeout_seconds) {
            self::logout();
            return;
        }
        $_SESSION['last_activity'] = time();

        // A suspended (or deleted) account is logged out within a minute, even if
        // its browser still holds a valid session cookie.
        $every = (int) (getenv('PLAYZONE_ACTIVE_CHECK_SECONDS') !== false ? getenv('PLAYZONE_ACTIVE_CHECK_SECONDS') : 60);
        if (self::isLoggedIn() && (time() - ($_SESSION['active_checked_at'] ?? 0)) >= $every) {
            require_once __DIR__ . '/../config/database.php';
            $db = (new Database())->getConnection();
            $st = $db->prepare("SELECT is_active FROM users WHERE id = :id");
            $st->execute([':id' => $_SESSION['user_id']]);
            $active = $st->fetchColumn();
            if ($active === false || !(int) $active) {
                self::logout();
                return;
            }
            $_SESSION['active_checked_at'] = time();
        }
    }

    public static function getUserRole() {
        return $_SESSION['role'] ?? null;
    }
}

// Every request: enforce the idle timeout and the "account still active" check.
Session::checkSessionTimeout();
