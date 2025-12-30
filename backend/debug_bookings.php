<?php
header('Content-Type: application/json');
require_once 'config/database.php';
$database = new Database();
$db = $database->getConnection();

$query = "SELECT b.*, f.name as field_name, u.full_name as player_name, o.full_name as owner_name 
          FROM bookings b
          JOIN fields f ON b.field_id = f.id
          JOIN users u ON b.player_id = u.id
          JOIN users o ON b.owner_id = o.id
          ORDER BY b.created_at DESC";

$stmt = $db->query($query);
$bookings = $stmt->fetchAll(PDO::FETCH_ASSOC);

$users = $db->query("SELECT id, email, full_name, role FROM users")->fetchAll(PDO::FETCH_ASSOC);

echo json_encode([
    'timestamp' => date('Y-m-d H:i:s'),
    'bookings_count' => count($bookings),
    'bookings' => $bookings,
    'users' => $users
], JSON_PRETTY_PRINT);
