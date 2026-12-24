<?php
// backend/api/dashboard.php
// API for dashboard statistics and analytics

header('Content-Type: application/json');

// SECURITY FIX: Replace wildcard CORS with allowlist-based CORS helper
require_once '../includes/cors.php';
applyCorsHeaders(['GET', 'OPTIONS']);

require_once '../config/database.php';
require_once '../includes/session.php';


$database = new Database();
$db = $database->getConnection();

$response = array();

// Check session timeout
Session::checkSessionTimeout();

if (!Session::isLoggedIn()) {
    http_response_code(401);
    $response['success'] = false;
    $response['message'] = "Please login to access dashboard";
    echo json_encode($response);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    header('Cache-Control: no-store, no-cache, must-revalidate');
    $user_id = Session::getUserId();
    $role = Session::getUserRole();
    
    if ($role === 'owner' || $role === 'admin') {
        // Owner dashboard stats
        // BUG FIX: this query reused :user_id four times but only bound it
        // once. database.php sets PDO::ATTR_EMULATE_PREPARES => false, so
        // MySQL's real prepared-statement protocol requires a separate bind
        // for every occurrence of a placeholder — this threw
        // "SQLSTATE[HY093]: Invalid parameter number" and 500'd the
        // dashboard for every single owner/admin, confirmed live.
        $stats_query = "SELECT 
            (SELECT COUNT(*) FROM fields WHERE owner_id = :user_id1 AND is_available = 1) as total_fields,
            (SELECT COUNT(*) FROM bookings WHERE owner_id = :user_id2 AND status = 'confirmed') as confirmed_bookings,
            (SELECT COUNT(*) FROM bookings WHERE owner_id = :user_id3 AND status = 'pending') as pending_bookings,
            (SELECT IFNULL(SUM(total_price), 0) FROM bookings WHERE owner_id = :user_id4 AND status IN ('confirmed','completed') AND payment_status = 'paid') as total_revenue";
        
        $stats_stmt = $db->prepare($stats_query);
        $stats_stmt->bindParam(':user_id1', $user_id);
        $stats_stmt->bindParam(':user_id2', $user_id);
        $stats_stmt->bindParam(':user_id3', $user_id);
        $stats_stmt->bindParam(':user_id4', $user_id);
        $stats_stmt->execute();
        $stats = $stats_stmt->fetch(PDO::FETCH_ASSOC);
        
        // Recent bookings
        $recent_query = "SELECT b.*, f.name as field_name, u.full_name as player_name
                        FROM bookings b
                        JOIN fields f ON b.field_id = f.id
                        JOIN users u ON b.player_id = u.id
                        WHERE b.owner_id = :user_id
                        ORDER BY b.created_at DESC
                        LIMIT 10";
        
        $recent_stmt = $db->prepare($recent_query);
        $recent_stmt->bindParam(':user_id', $user_id);
        $recent_stmt->execute();
        $recent_bookings = $recent_stmt->fetchAll(PDO::FETCH_ASSOC);
        
        // Owner's fields
        $fields_query = "SELECT * FROM fields WHERE owner_id = :user_id AND is_available = 1 ORDER BY created_at DESC LIMIT 5";
        $fields_stmt = $db->prepare($fields_query);
        $fields_stmt->bindParam(':user_id', $user_id);
        $fields_stmt->execute();
        $owner_fields = $fields_stmt->fetchAll(PDO::FETCH_ASSOC);

        // Fixed base URL construction
        $protocol = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
        $host = $_SERVER['HTTP_HOST'];
        $baseUrl = $protocol . '://' . $host . '/playzone/backend/';

        foreach ($owner_fields as &$f) {
            $img_query = "SELECT image_url FROM field_images WHERE field_id = :field_id";
            $img_stmt = $db->prepare($img_query);
            $img_stmt->bindParam(':field_id', $f['id']);
            $img_stmt->execute();
            $images = $img_stmt->fetchAll(PDO::FETCH_COLUMN, 0);

            $f['images'] = array_map(function($img) use ($baseUrl) {
                if (preg_match('#^https?://#i', $img)) return $img;
                $cleanImg = ltrim($img, '/');
                return $baseUrl . $cleanImg;
            }, $images);
        }
        
        $response['success'] = true;
        $response['data'] = [
            'stats' => $stats,
            'recent_bookings' => array_map(function ($b) { unset($b['payment_proof_path']); return $b; }, $recent_bookings),
            'owner_fields' => $owner_fields
        ];
        
    } else {
        // Player dashboard stats
        // BUG FIX: same repeated-placeholder issue as the owner query above.
        $stats_query = "SELECT 
            (SELECT COUNT(*) FROM bookings WHERE player_id = :user_id1) as total_bookings,
            (SELECT COUNT(*) FROM bookings WHERE player_id = :user_id2 AND status = 'confirmed') as upcoming_bookings,
            (SELECT COUNT(*) FROM bookings WHERE player_id = :user_id3 AND status = 'completed') as completed_bookings,
            (SELECT IFNULL(SUM(total_price), 0) FROM bookings WHERE player_id = :user_id4 AND payment_status = 'paid') as total_spent";
        
        $stats_stmt = $db->prepare($stats_query);
        $stats_stmt->bindParam(':user_id1', $user_id);
        $stats_stmt->bindParam(':user_id2', $user_id);
        $stats_stmt->bindParam(':user_id3', $user_id);
        $stats_stmt->bindParam(':user_id4', $user_id);
        $stats_stmt->execute();
        $stats = $stats_stmt->fetch(PDO::FETCH_ASSOC);
        
        // Player's upcoming bookings
        $upcoming_query = "SELECT b.*, f.name as field_name, f.location, u.full_name as owner_name
                          FROM bookings b
                          JOIN fields f ON b.field_id = f.id
                          JOIN users u ON b.owner_id = u.id
                          WHERE b.player_id = :user_id 
                          AND b.status = 'confirmed'
                          AND (b.booking_date > CURDATE() OR (b.booking_date = CURDATE() AND b.start_time > CURTIME()))
                          ORDER BY b.booking_date, b.start_time
                          LIMIT 5";
        
        $upcoming_stmt = $db->prepare($upcoming_query);
        $upcoming_stmt->bindParam(':user_id', $user_id);
        $upcoming_stmt->execute();
        $upcoming_bookings = $upcoming_stmt->fetchAll(PDO::FETCH_ASSOC);
        
        foreach ($upcoming_bookings as &$ub) { unset($ub['payment_proof_path']); } // internal path stays private
        unset($ub);

        $response['success'] = true;
        $response['data'] = [
            'stats' => $stats,
            'upcoming_bookings' => $upcoming_bookings
        ];
    }
} else {
    $response['success'] = false;
    $response['message'] = "Invalid request method";
}

echo json_encode($response);
?>