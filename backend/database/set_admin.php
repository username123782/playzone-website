<?php
/**
 * Create or update THE administrator account (command line only).
 *
 *   php set_admin.php <email> <new-password>
 *
 * XAMPP on Windows:
 *   C:\xampp\php\php.exe C:\xampp\htdocs\playzone\backend\database\set_admin.php you@mail.com MyNewPass123
 *
 * - If an admin already exists, its e-mail and password are replaced (and the
 *   account is re-activated). Otherwise a new admin is created.
 * - Admin accounts cannot be created from the website, so this is the only way.
 */
if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('Forbidden');
}

require __DIR__ . '/../config/database.php';

$email = strtolower(trim($argv[1] ?? ''));
$password = $argv[2] ?? '';

if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 8) {
    fwrite(STDERR, "Usage: php set_admin.php <email> <password of at least 8 characters>\n");
    exit(1);
}

$db = (new Database())->getConnection();
$hash = password_hash($password, PASSWORD_DEFAULT);

// The e-mail must not belong to a player or owner.
$other = $db->prepare("SELECT role FROM users WHERE email = :e");
$other->execute([':e' => $email]);
$row = $other->fetch(PDO::FETCH_ASSOC);
if ($row && $row['role'] !== 'admin') {
    fwrite(STDERR, "That e-mail already belongs to a {$row['role']} account. Choose another e-mail.\n");
    exit(1);
}

$admin = $db->query("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1")->fetchColumn();
if ($admin) {
    $db->prepare("UPDATE users SET email = :e, password_hash = :h, is_active = 1 WHERE id = :id")
       ->execute([':e' => $email, ':h' => $hash, ':id' => $admin]);
    echo "Admin account updated: $email\n";
} else {
    $db->prepare("INSERT INTO users (email, password_hash, full_name, role, verification_status, is_active)
                  VALUES (:e, :h, 'PlayZone Admin', 'admin', 'none', 1)")
       ->execute([':e' => $email, ':h' => $hash]);
    echo "Admin account created: $email\n";
}
// Unlock the account if too many wrong passwords were typed before.
$db->prepare("DELETE FROM login_attempts WHERE email = :e")->execute([':e' => $email]);
