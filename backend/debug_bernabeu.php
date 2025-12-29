<?php
header('Content-Type: application/json');
require_once 'config/database.php';
$database = new Database();
$db = $database->getConnection();

$searchTerm = '%Bernab%';
$stmt = $db->prepare("SELECT f.id, f.name, f.created_at, fi.image_url, fi.created_at as img_created FROM fields f LEFT JOIN field_images fi ON f.id = fi.field_id WHERE f.name LIKE :search");
$stmt->execute([':search' => $searchTerm]);
$results = $stmt->fetchAll(PDO::FETCH_ASSOC);

echo json_encode([
    'timestamp' => date('Y-m-d H:i:s'),
    'results' => $results,
    'all_fields' => $db->query("SELECT id, name, created_at FROM fields ORDER BY id DESC LIMIT 5")->fetchAll(PDO::FETCH_ASSOC),
    'recent_images' => $db->query("SELECT * FROM field_images ORDER BY id DESC LIMIT 5")->fetchAll(PDO::FETCH_ASSOC)
], JSON_PRETTY_PRINT);
