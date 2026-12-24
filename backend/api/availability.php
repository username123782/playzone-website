<?php
// backend/api/availability.php
// API for managing field availability schedules

header('Content-Type: application/json');

// BUG FIX: this endpoint used to set its own wildcard CORS headers instead of
// using the shared allowlist helper every other endpoint uses. Combined with
// the (now removed) conflicting headers in backend/.htaccess, a wildcard
// origin here would silently break any credentialed (cookie-based) request
// to this endpoint's authenticated actions (POST/PUT/DELETE).
require_once '../includes/cors.php';
applyCorsHeaders(['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']);

require_once '../config/database.php';
require_once '../includes/session.php';

$database = new Database();
$db = $database->getConnection();

if (!$db) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Database connection failed']);
    exit();
}

$method = $_SERVER['REQUEST_METHOD'];

try {
    switch ($method) {
        case 'GET':
            handleGet($db);
            break;
        case 'POST':
            handlePost($db);
            break;
        case 'PUT':
            handlePut($db);
            break;
        case 'DELETE':
            handleDelete($db);
            break;
        default:
            http_response_code(405);
            echo json_encode(['success' => false, 'message' => 'Method not allowed']);
            break;
    }
} catch (Exception $e) {
    // SECURITY FIX: was echoing $e->getMessage() straight to the client.
    error_log("[PlayZone] availability.php error: " . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'An error occurred while processing your request']);
}

// GET: Fetch field availability schedule
function handleGet($db) {
    header('Cache-Control: no-store, no-cache, must-revalidate');
    $field_id = isset($_GET['field_id']) ? intval($_GET['field_id']) : null;
    
    if (!$field_id) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'field_id is required']);
        return;
    }
    
    $query = "SELECT * FROM field_availability 
              WHERE field_id = :field_id 
              ORDER BY day_of_week, start_time";
    $stmt = $db->prepare($query);
    $stmt->bindParam(':field_id', $field_id);
    $stmt->execute();
    $availability = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    echo json_encode([
        'success' => true,
        'availability' => $availability
    ]);
}

// POST: Create availability schedule (owner only)
function handlePost($db) {
    // Check authentication
    if (!isset($_SESSION['user_id'])) {
        http_response_code(401);
        echo json_encode(['success' => false, 'message' => 'Not authenticated']);
        return;
    }
    
    $data = json_decode(file_get_contents('php://input'), true);
    
    if (!isset($data['field_id']) || !isset($data['schedules'])) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Missing required fields']);
        return;
    }
    
    $field_id = intval($data['field_id']);
    $schedules = $data['schedules'];
    $user_id = $_SESSION['user_id'];
    
    // Verify user owns the field
    $check_query = "SELECT id FROM fields WHERE id = :field_id AND owner_id = :owner_id";
    $check_stmt = $db->prepare($check_query);
    $check_stmt->bindParam(':field_id', $field_id);
    $check_stmt->bindParam(':owner_id', $user_id);
    $check_stmt->execute();
    
    if ($check_stmt->rowCount() === 0) {
        http_response_code(403);
        echo json_encode(['success' => false, 'message' => 'Not authorized to modify this field']);
        return;
    }
    
    // Delete existing schedules and insert new ones
    $db->beginTransaction();
    
    try {
        // Clear existing availability
        $delete_query = "DELETE FROM field_availability WHERE field_id = :field_id";
        $delete_stmt = $db->prepare($delete_query);
        $delete_stmt->bindParam(':field_id', $field_id);
        $delete_stmt->execute();
        
        // Insert new schedules
        $insert_query = "INSERT INTO field_availability (field_id, day_of_week, start_time, end_time, is_available) 
                        VALUES (:field_id, :day_of_week, :start_time, :end_time, :is_available)";
        $insert_stmt = $db->prepare($insert_query);
        
        foreach ($schedules as $schedule) {
            $insert_stmt->bindParam(':field_id', $field_id);
            $insert_stmt->bindParam(':day_of_week', $schedule['day_of_week']);
            $insert_stmt->bindParam(':start_time', $schedule['start_time']);
            $insert_stmt->bindParam(':end_time', $schedule['end_time']);
            $is_available = isset($schedule['is_available']) ? $schedule['is_available'] : 1;
            $insert_stmt->bindParam(':is_available', $is_available);
            $insert_stmt->execute();
        }
        
        $db->commit();
        echo json_encode(['success' => true, 'message' => 'Availability updated successfully']);
    } catch (Exception $e) {
        $db->rollBack();
        throw $e;
    }
}

// PUT: Update specific availability entry (owner only)
function handlePut($db) {
    // Check authentication
    if (!isset($_SESSION['user_id'])) {
        http_response_code(401);
        echo json_encode(['success' => false, 'message' => 'Not authenticated']);
        return;
    }
    
    $data = json_decode(file_get_contents('php://input'), true);
    
    if (!isset($data['id'])) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Availability ID is required']);
        return;
    }
    
    $availability_id = intval($data['id']);
    $user_id = $_SESSION['user_id'];
    
    // Verify user owns the field
    $check_query = "SELECT fa.* FROM field_availability fa
                    INNER JOIN fields f ON fa.field_id = f.id
                    WHERE fa.id = :id AND f.owner_id = :owner_id";
    $check_stmt = $db->prepare($check_query);
    $check_stmt->bindParam(':id', $availability_id);
    $check_stmt->bindParam(':owner_id', $user_id);
    $check_stmt->execute();
    
    if ($check_stmt->rowCount() === 0) {
        http_response_code(403);
        echo json_encode(['success' => false, 'message' => 'Not authorized']);
        return;
    }
    
    // Build update query
    $update_parts = [];
    $update_params = [':id' => $availability_id];
    
    if (isset($data['start_time'])) {
        $update_parts[] = 'start_time = :start_time';
        $update_params[':start_time'] = $data['start_time'];
    }
    if (isset($data['end_time'])) {
        $update_parts[] = 'end_time = :end_time';
        $update_params[':end_time'] = $data['end_time'];
    }
    if (isset($data['is_available'])) {
        $update_parts[] = 'is_available = :is_available';
        $update_params[':is_available'] = $data['is_available'];
    }
    
    if (empty($update_parts)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'No fields to update']);
        return;
    }
    
    $query = "UPDATE field_availability SET " . implode(', ', $update_parts) . " WHERE id = :id";
    $stmt = $db->prepare($query);
    
    foreach ($update_params as $key => $value) {
        $stmt->bindValue($key, $value);
    }
    
    $stmt->execute();
    
    echo json_encode(['success' => true, 'message' => 'Availability updated successfully']);
}

// DELETE: Remove availability entry (owner only)
function handleDelete($db) {
    // Check authentication
    if (!isset($_SESSION['user_id'])) {
        http_response_code(401);
        echo json_encode(['success' => false, 'message' => 'Not authenticated']);
        return;
    }
    
    $availability_id = isset($_GET['id']) ? intval($_GET['id']) : null;
    $user_id = $_SESSION['user_id'];
    
    if (!$availability_id) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Availability ID is required']);
        return;
    }
    
    // Verify user owns the field
    $check_query = "SELECT fa.* FROM field_availability fa
                    INNER JOIN fields f ON fa.field_id = f.id
                    WHERE fa.id = :id AND f.owner_id = :owner_id";
    $check_stmt = $db->prepare($check_query);
    $check_stmt->bindParam(':id', $availability_id);
    $check_stmt->bindParam(':owner_id', $user_id);
    $check_stmt->execute();
    
    if ($check_stmt->rowCount() === 0) {
        http_response_code(403);
        echo json_encode(['success' => false, 'message' => 'Not authorized']);
        return;
    }
    
    // Delete availability
    $query = "DELETE FROM field_availability WHERE id = :id";
    $stmt = $db->prepare($query);
    $stmt->bindParam(':id', $availability_id);
    $stmt->execute();
    
    echo json_encode(['success' => true, 'message' => 'Availability deleted successfully']);
}
?>
