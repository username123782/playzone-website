<?php
header("Content-Type: application/json");
if (isset($_SERVER['HTTP_ORIGIN'])) {
    $origin = $_SERVER['HTTP_ORIGIN'];
    header("Access-Control-Allow-Origin: " . $origin);
} else {
    header("Access-Control-Allow-Origin: http://localhost");
}
header("Access-Control-Allow-Methods: POST, GET, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With");
header("Access-Control-Allow-Credentials: true");

// Handle preflight
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once '../config/database.php';
require_once '../includes/session.php';

$response = [
    'success' => false,
    'message' => ''
];

// Check if user is logged in
if (!Session::isLoggedIn()) {
    $response['message'] = "Please login to upload photos";
    http_response_code(401);
    echo json_encode($response);
    exit;
}

// Check if it's a POST request
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    $response['message'] = "Invalid request method";
    http_response_code(400);
    echo json_encode($response);
    exit;
}

// Check if files are uploaded
if (!isset($_FILES['photo']) || empty($_FILES['photo'])) {
    $response['message'] = "No file uploaded";
    http_response_code(400);
    echo json_encode($response);
    exit;
}

// Check if field_id is provided
if (!isset($_POST['field_id']) || empty($_POST['field_id'])) {
    $response['message'] = "Field ID is required";
    http_response_code(400);
    echo json_encode($response);
    exit;
}

$field_id = intval($_POST['field_id']);
$file = $_FILES['photo'];

// Validate field ID belongs to current user
$database = new Database();
$db = $database->getConnection();

$user_id = Session::getUserId();
$check_query = "SELECT id FROM fields WHERE id = :field_id AND owner_id = :user_id";
$check_stmt = $db->prepare($check_query);
$check_stmt->bindParam(':field_id', $field_id);
$check_stmt->bindParam(':user_id', $user_id);
$check_stmt->execute();

if ($check_stmt->rowCount() === 0) {
    $response['message'] = "Field not found or access denied";
    http_response_code(403);
    echo json_encode($response);
    exit;
}

// Validate file type
$allowed_types = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
if (!in_array($file['type'], $allowed_types)) {
    $response['message'] = "Invalid file type. Only JPG, PNG, GIF, and WebP are allowed";
    http_response_code(400);
    echo json_encode($response);
    exit;
}

// Validate file size (5MB max)
$max_size = 5 * 1024 * 1024;
if ($file['size'] > $max_size) {
    $response['message'] = "File size exceeds 5MB limit";
    http_response_code(400);
    echo json_encode($response);
    exit;
}

// Create uploads directory if it doesn't exist
$uploads_dir = '../uploads/field_images/';
if (!is_dir($uploads_dir)) {
    mkdir($uploads_dir, 0755, true);
}

// Generate unique filename
$file_extension = pathinfo($file['name'], PATHINFO_EXTENSION);
$filename = $field_id . '_' . time() . '_' . uniqid() . '.' . $file_extension;
$file_path = $uploads_dir . $filename;

// Move uploaded file
if (move_uploaded_file($file['tmp_name'], $file_path)) {
    // Save image URL to database (relative path)
    $image_url = 'uploads/field_images/' . $filename;
    
    // Build absolute URL for returned response
    $protocol = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    $host = $_SERVER['HTTP_HOST'];
    $backendBase = rtrim(dirname(dirname($_SERVER['SCRIPT_NAME'])), '/');
    $full_image_url = $protocol . '://' . $host . $backendBase . '/' . ltrim($image_url, '/');
    
    // Log for debugging
    error_log("Image upload: Saving to DB - field_id: $field_id, image_url: $image_url");
    
    try {
        $insert_query = "INSERT INTO field_images (field_id, image_url) VALUES (:field_id, :image_url)";
        $insert_stmt = $db->prepare($insert_query);
        $insert_stmt->bindParam(':field_id', $field_id, PDO::PARAM_INT);
        $insert_stmt->bindParam(':image_url', $image_url, PDO::PARAM_STR);
        
        if ($insert_stmt->execute()) {
            $inserted_id = $db->lastInsertId();
            error_log("Image upload SUCCESS: Inserted ID $inserted_id for field $field_id");
            
            $response['success'] = true;
            $response['message'] = "Photo uploaded successfully";
            $response['image_url'] = $image_url;
            $response['image_url_full'] = $full_image_url;
            $response['image_id'] = $inserted_id;
            $response['debug'] = [
                'file_saved' => true,
                'db_inserted' => true,
                'field_id' => $field_id,
                'filename' => $filename
            ];
            http_response_code(200);
        } else {
            $errorInfo = $insert_stmt->errorInfo();
            error_log("Image upload FAILED: DB INSERT error - " . print_r($errorInfo, true));
            
            $response['message'] = "Failed to save photo information to database";
            $response['error'] = $errorInfo;
            // Delete the uploaded file if database insert fails
            unlink($file_path);
            http_response_code(500);
        }
    } catch (PDOException $e) {
        error_log("Image upload EXCEPTION: " . $e->getMessage());
        
        $response['message'] = "Database error: " . $e->getMessage();
        $response['error_details'] = $e->getTrace();
        // Delete the uploaded file if database error occurs
        if (file_exists($file_path)) {
            unlink($file_path);
        }
        http_response_code(500);
    }
} else {
    error_log("Image upload FAILED: Could not move uploaded file to $file_path");
    $response['message'] = "Failed to upload file to server";
    $response['error'] = "move_uploaded_file failed";
    http_response_code(500);
}

echo json_encode($response);
?>