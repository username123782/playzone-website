<?php
// Test Database Connection
// Access this file at: http://localhost/playzone/backend/test_connection.php

header('Content-Type: application/json');

$response = [
    'success' => false,
    'message' => '',
    'details' => []
];

try {
    // Database connection parameters
    $host = 'localhost';
    $db_name = 'playzone_db';
    $username = 'root';
    $password = '';
    
    $response['details']['config'] = [
        'host' => $host,
        'database' => $db_name,
        'username' => $username
    ];
    
    // Try to connect
    $dsn = "mysql:host=$host;dbname=$db_name;charset=utf8mb4";
    $pdo = new PDO($dsn, $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    
    $response['success'] = true;
    $response['message'] = 'Database connection successful!';
    
    // Check tables exist
    $tables = [];
    $result = $pdo->query("SHOW TABLES");
    while ($row = $result->fetch(PDO::FETCH_NUM)) {
        $tables[] = $row[0];
    }
    $response['details']['tables'] = $tables;
    
    // Count records in each table
    $counts = [];
    foreach ($tables as $table) {
        $stmt = $pdo->query("SELECT COUNT(*) FROM `$table`");
        $counts[$table] = $stmt->fetchColumn();
    }
    $response['details']['record_counts'] = $counts;
    
    // Check users
    $stmt = $pdo->query("SELECT id, email, role FROM users LIMIT 5");
    $response['details']['sample_users'] = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    // Check fields
    $stmt = $pdo->query("SELECT f.id, f.name, f.owner_id, u.email as owner_email FROM fields f LEFT JOIN users u ON f.owner_id = u.id LIMIT 5");
    $response['details']['sample_fields'] = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    // Check images
    $stmt = $pdo->query("SELECT id, field_id, image_url FROM field_images LIMIT 5");
    $response['details']['sample_images'] = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
} catch (PDOException $e) {
    $response['success'] = false;
    $response['message'] = 'Database connection failed: ' . $e->getMessage();
    $response['error_code'] = $e->getCode();
}

echo json_encode($response, JSON_PRETTY_PRINT);
?>
