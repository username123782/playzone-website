<?php
require_once 'config/database.php';

// Usage (browser):
// http://localhost/playzone/backend/create_user.php?email=admin%40example.com&password=ChangeMe123&full_name=Admin&role=admin

$method = $_SERVER['REQUEST_METHOD'];
if ($method === 'GET') {
    $email = $_GET['email'] ?? null;
    $password = $_GET['password'] ?? null;
    $full_name = $_GET['full_name'] ?? 'Admin';
    $role = $_GET['role'] ?? 'admin';
} else {
    $input = json_decode(file_get_contents('php://input'), true) ?: $_POST;
    $email = $input['email'] ?? null;
    $password = $input['password'] ?? null;
    $full_name = $input['full_name'] ?? 'Admin';
    $role = $input['role'] ?? 'admin';
}

if (empty($email) || empty($password)) {
    echo "Missing email or password. Use ?email=...&password=...";
    exit;
}

$database = new Database();
$db = $database->getConnection();
if (!$db) {
    echo "DB connection failed. Check backend/config/database.php settings.";
    exit;
}

try {
    // Check if email exists
    $check = $db->prepare('SELECT id FROM users WHERE email = :email');
    $check->bindParam(':email', $email);
    $check->execute();
    if ($check->rowCount() > 0) {
        echo "User with this email already exists.";
        exit;
    }

    $hash = password_hash($password, PASSWORD_DEFAULT);
    $stmt = $db->prepare('INSERT INTO users (email, password_hash, full_name, role, is_active) VALUES (:email, :password_hash, :full_name, :role, 1)');
    $stmt->bindParam(':email', $email);
    $stmt->bindParam(':password_hash', $hash);
    $stmt->bindParam(':full_name', $full_name);
    $stmt->bindParam(':role', $role);

    if ($stmt->execute()) {
        echo "User created successfully. ID: " . $db->lastInsertId() . "\n";
        echo "IMPORTANT: Remove this file after use to avoid security issues.";
    } else {
        echo "Failed to create user.";
    }
} catch (PDOException $e) {
    echo "Database error: " . $e->getMessage();
}

?>