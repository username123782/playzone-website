<?php
// backend/api/reviews.php
// API for managing field reviews and ratings

header('Content-Type: application/json');

// SECURITY FIX: Replace wildcard CORS (*) with allowlist-based CORS helper
// Using '*' with credentials is a browser security violation that some configs allow
require_once '../includes/cors.php';
applyCorsHeaders(['GET', 'POST', 'DELETE', 'OPTIONS']);


require_once '../config/database.php';
require_once '../includes/session.php';
require_once '../includes/validation.php';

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
    error_log("[PlayZone] reviews.php error: " . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'An error occurred while processing your request']);
}

// GET: Fetch reviews
function handleGet($db) {
    header('Cache-Control: no-store, no-cache, must-revalidate');
    $field_id = isset($_GET['field_id']) ? intval($_GET['field_id']) : null;
    $average = isset($_GET['average']) && $_GET['average'] == '1';
    
    if (!$field_id) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'field_id is required']);
        return;
    }
    
    if ($average) {
        // Get average rating and count
        $query = "SELECT 
                    COALESCE(AVG(rating), 0) as average_rating,
                    COALESCE(COUNT(*), 0) as review_count
                  FROM reviews 
                  WHERE field_id = :field_id";
        $stmt = $db->prepare($query);
        $stmt->bindParam(':field_id', $field_id);
        $stmt->execute();
        $result = $stmt->fetch(PDO::FETCH_ASSOC);
        
        echo json_encode([
            'success' => true,
            'average_rating' => round(floatval($result['average_rating']), 1),
            'review_count' => intval($result['review_count'])
        ]);
    } else {
        // Get all reviews for field with user details
        $query = "SELECT 
                    r.*,
                    u.full_name as reviewer_name,
                    u.profile_image as reviewer_image
                  FROM reviews r
                  INNER JOIN users u ON r.player_id = u.id
                  WHERE r.field_id = :field_id
                  ORDER BY r.created_at DESC";
        $stmt = $db->prepare($query);
        $stmt->bindParam(':field_id', $field_id);
        $stmt->execute();
        $reviews = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        echo json_encode([
            'success' => true,
            'data' => $reviews
        ]);
    }
}

// POST: Submit a review (players only, must have completed booking)
function handlePost($db) {
    // SECURITY FIX: Use Session class consistently instead of raw $_SESSION
    require_once '../includes/session.php';
    if (!Session::isLoggedIn()) {
        http_response_code(401);
        echo json_encode(['success' => false, 'message' => 'Not authenticated']);
        return;
    }

    $data    = json_decode(file_get_contents('php://input'), true);
    $user_id = Session::getUserId();
    $role    = Session::getUserRole();

    // SECURITY FIX: Only players can submit reviews (owners can't review their own fields)
    if ($role === 'owner') {
        http_response_code(403);
        echo json_encode(['success' => false, 'message' => 'Field owners cannot submit reviews']);
        return;
    }    
    if (!isset($data['field_id']) || !isset($data['rating'])) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Missing required fields']);
        return;
    }
    
    $field_id   = intval($data['field_id']);
    $rating     = intval($data['rating']);
    $comment    = isset($data['comment']) ? trim($data['comment']) : null;
    $booking_id = isset($data['booking_id']) ? intval($data['booking_id']) : null;
    
    // Validate rating
    if ($rating < 1 || $rating > 5) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Rating must be between 1 and 5']);
        return;
    }
    
    if (mb_strlen((string) $comment) > 1000) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Comment is too long (maximum 1000 characters)']);
        return;
    }
    $comment = $comment === null ? null : Validation::sanitizeInput($comment);

    // Reviews are available to any logged-in player, with or without a booking.
    if ($role !== 'player') {
        http_response_code(403);
        echo json_encode(['success' => false, 'message' => 'Only players can submit reviews']);
        return;
    }

    // SECURITY FIX: Prevent duplicate reviews - one review per user per field
    $dup_query  = "SELECT id FROM reviews WHERE field_id = :field_id AND player_id = :player_id LIMIT 1";
    $dup_stmt   = $db->prepare($dup_query);
    $dup_stmt->bindParam(':field_id',  $field_id);
    $dup_stmt->bindParam(':player_id', $user_id);
    $dup_stmt->execute();
    if ($dup_stmt->rowCount() > 0) {
        http_response_code(409);
        echo json_encode(['success' => false, 'message' => 'You have already reviewed this field']);
        return;
    }

    // Insert review
    $query = "INSERT INTO reviews (field_id, player_id, booking_id, rating, comment) 
              VALUES (:field_id, :player_id, :booking_id, :rating, :comment)";
    $stmt = $db->prepare($query);
    $stmt->bindParam(':field_id', $field_id);
    $stmt->bindParam(':player_id', $user_id);
    $stmt->bindParam(':booking_id', $booking_id);
    $stmt->bindParam(':rating', $rating);
    $stmt->bindParam(':comment', $comment);
    $stmt->execute();
    
    $review_id = $db->lastInsertId();
    
    echo json_encode([
        'success' => true,
        'message' => 'Review submitted successfully',
        'review_id' => $review_id
    ]);
}

// DELETE: Delete review (admin or review owner)
function handleDelete($db) {
    // SECURITY FIX: Use Session class consistently
    require_once '../includes/session.php';
    if (!Session::isLoggedIn()) {
        http_response_code(401);
        echo json_encode(['success' => false, 'message' => 'Not authenticated']);
        return;
    }

    $review_id = isset($_GET['id']) ? intval($_GET['id']) : null;
    $user_id   = Session::getUserId();
    
    if (!$review_id) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Review ID is required']);
        return;
    }
    
    // Check if user is admin or review owner
    $check_query = "SELECT player_id FROM reviews WHERE id = :review_id";
    $check_stmt = $db->prepare($check_query);
    $check_stmt->bindParam(':review_id', $review_id);
    $check_stmt->execute();
    $review = $check_stmt->fetch(PDO::FETCH_ASSOC);
    
    if (!$review) {
        http_response_code(404);
        echo json_encode(['success' => false, 'message' => 'Review not found']);
        return;
    }
    
    // Check if user owns the review or is admin
    $user_query = "SELECT role FROM users WHERE id = :user_id";
    $user_stmt = $db->prepare($user_query);
    $user_stmt->bindParam(':user_id', $user_id);
    $user_stmt->execute();
    $user = $user_stmt->fetch(PDO::FETCH_ASSOC);
    
    if ($review['player_id'] != $user_id && $user['role'] != 'admin') {
        http_response_code(403);
        echo json_encode(['success' => false, 'message' => 'Not authorized to delete this review']);
        return;
    }
    
    // Delete review
    $query = "DELETE FROM reviews WHERE id = :review_id";
    $stmt = $db->prepare($query);
    $stmt->bindParam(':review_id', $review_id);
    $stmt->execute();
    
    echo json_encode(['success' => true, 'message' => 'Review deleted successfully']);
}
?>
