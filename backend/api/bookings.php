<?php
header("Content-Type: application/json");
if (isset($_SERVER['HTTP_ORIGIN'])) {
    $origin = $_SERVER['HTTP_ORIGIN'];
    header("Access-Control-Allow-Origin: " . $origin);
} else {
    header("Access-Control-Allow-Origin: http://localhost");
}
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With");
header("Access-Control-Allow-Credentials: true");

// Handle preflight
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once '../config/database.php';
require_once '../includes/session.php';
require_once '../includes/validation.php';

$database = new Database();
$db = $database->getConnection();

$response = array();

// Check session timeout
Session::checkSessionTimeout();

// Allow public access ONLY for checking availability
$is_public_action = ($_SERVER['REQUEST_METHOD'] === 'GET' && isset($_GET['action']) && $_GET['action'] === 'get_availability');

if (!Session::isLoggedIn() && !$is_public_action) {
    $response['success'] = false;
    $response['message'] = "Please login to make a booking";
    echo json_encode($response);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $data = json_decode(file_get_contents("php://input"), true);
    
    $player_id = Session::getUserId();
    $field_id = intval($data['field_id']);
    $booking_date = Validation::sanitizeInput($data['booking_date']);
    $start_time = Validation::sanitizeInput($data['start_time']);
    $end_time = Validation::sanitizeInput($data['end_time']);
    $duration_hours = intval($data['duration_hours']);
    $special_requests = isset($data['special_requests']) ? 
                        Validation::sanitizeInput($data['special_requests']) : null;
    
    // Validate date and time
    if (!Validation::validateDate($booking_date) || 
        !Validation::validateTime($start_time) || 
        !Validation::validateTime($end_time)) {
        $response['success'] = false;
        $response['message'] = "Invalid date or time format";
        echo json_encode($response);
        exit;
    }
    
    // Check if field exists and get price
    $field_query = "SELECT price_per_hour, owner_id FROM fields WHERE id = :field_id AND is_available = 1";
    $field_stmt = $db->prepare($field_query);
    $field_stmt->bindParam(':field_id', $field_id);
    $field_stmt->execute();
    
    if ($field_stmt->rowCount() === 0) {
        $response['success'] = false;
        $response['message'] = "Field not found or not available";
        echo json_encode($response);
        exit;
    }
    
    $field = $field_stmt->fetch(PDO::FETCH_ASSOC);
    $price_per_hour = $field['price_per_hour'];
    $owner_id = $field['owner_id'];
    $total_price = $price_per_hour * $duration_hours;
    
    // Check for time slot availability
        $availability_query = "SELECT COUNT(*) as count FROM bookings 
                                                    WHERE field_id = :field_id 
                                                    AND booking_date = :booking_date 
                                                    AND status NOT IN ('cancelled')
                                                    AND (
                                                        (start_time < :end_time AND end_time > :start_time)
                                                    )";
    
    $availability_stmt = $db->prepare($availability_query);
    $availability_stmt->bindParam(':field_id', $field_id);
    $availability_stmt->bindParam(':booking_date', $booking_date);
    $availability_stmt->bindParam(':start_time', $start_time);
    $availability_stmt->bindParam(':end_time', $end_time);
    $availability_stmt->execute();
    
    $conflict_count = $availability_stmt->fetch(PDO::FETCH_ASSOC)['count'];
    
    if ($conflict_count > 0) {
        $response['success'] = false;
        $response['message'] = "Time slot is not available";
        echo json_encode($response);
        exit;
    }
    
    // Create booking
    $query = "INSERT INTO bookings (field_id, player_id, owner_id, booking_date, start_time, 
              end_time, duration_hours, total_price, special_requests) 
              VALUES (:field_id, :player_id, :owner_id, :booking_date, :start_time, 
              :end_time, :duration_hours, :total_price, :special_requests)";
    
    $stmt = $db->prepare($query);
    $stmt->bindParam(':field_id', $field_id);
    $stmt->bindParam(':player_id', $player_id);
    $stmt->bindParam(':owner_id', $owner_id);
    $stmt->bindParam(':booking_date', $booking_date);
    $stmt->bindParam(':start_time', $start_time);
    $stmt->bindParam(':end_time', $end_time);
    $stmt->bindParam(':duration_hours', $duration_hours);
    $stmt->bindParam(':total_price', $total_price);
    $stmt->bindParam(':special_requests', $special_requests);
    
    if ($stmt->execute()) {
        $booking_id = $db->lastInsertId();
        
        $response['success'] = true;
        $response['message'] = "Booking created successfully";
        $response['booking_id'] = $booking_id;
        $response['booking'] = [
            'id' => $booking_id,
            'field_id' => $field_id,
            'booking_date' => $booking_date,
            'start_time' => $start_time,
            'end_time' => $end_time,
            'duration_hours' => $duration_hours,
            'total_price' => $total_price,
            'status' => 'pending'
        ];
    } else {
        $response['success'] = false;
        $response['message'] = "Failed to create booking";
    }
    
} elseif ($_SERVER['REQUEST_METHOD'] === 'GET') {
    // Check if it's an availability check
    if (isset($_GET['action']) && $_GET['action'] === 'get_availability') {
        $field_id = isset($_GET['field_id']) ? intval($_GET['field_id']) : 0;
        $date = isset($_GET['date']) ? Validation::sanitizeInput($_GET['date']) : '';

        if ($field_id <= 0 || !Validation::validateDate($date)) {
            $response['success'] = false;
            $response['message'] = "Invalid field ID or date";
            echo json_encode($response);
            exit;
        }

        // Fetch valid bookings for this date
        // Expanded time range to cover full day
        $query = "SELECT start_time, end_time FROM bookings 
                  WHERE field_id = :field_id 
                  AND booking_date = :date 
                  AND status NOT IN ('cancelled')";
        
        $stmt = $db->prepare($query);
        $stmt->bindParam(':field_id', $field_id);
        $stmt->bindParam(':date', $date);
        $stmt->execute();
        
        $booked_slots = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        $response['success'] = true;
        $response['booked_slots'] = $booked_slots;
        
    } else {
        // Get bookings based on user role (Authenticated only - handled by check above)
        $user_id = Session::getUserId();
        $role = Session::getUserRole();
        $status = isset($_GET['status']) ? Validation::sanitizeInput($_GET['status']) : null;
        
        if ($role === 'owner' || $role === 'admin') {
            // Owners see bookings for their fields
            $query = "SELECT b.*, f.name as field_name, f.location, 
                      u.full_name as player_name, u.email as player_email
                      FROM bookings b
                      JOIN fields f ON b.field_id = f.id
                      JOIN users u ON b.player_id = u.id
                      WHERE b.owner_id = :user_id";
            
            if ($status) {
                $query .= " AND b.status = :status";
            }
            
            $query .= " ORDER BY b.booking_date DESC, b.start_time DESC";
            
            $stmt = $db->prepare($query);
            $stmt->bindParam(':user_id', $user_id);
            
            if ($status) {
                $stmt->bindParam(':status', $status);
            }
            
        } else {
            // Players see their own bookings
            $query = "SELECT b.*, f.name as field_name, f.location, 
                      u.full_name as owner_name
                      FROM bookings b
                      JOIN fields f ON b.field_id = f.id
                      JOIN users u ON b.owner_id = u.id
                      WHERE b.player_id = :user_id";
            
            if ($status) {
                $query .= " AND b.status = :status";
            }
            
            $query .= " ORDER BY b.booking_date DESC, b.start_time DESC";
            
            $stmt = $db->prepare($query);
            $stmt->bindParam(':user_id', $user_id);
            
            if ($status) {
                $stmt->bindParam(':status', $status);
            }
        }
        
        $stmt->execute();
        $bookings = $stmt->fetchAll(PDO::FETCH_ASSOC);
        
        $response['success'] = true;
        $response['data'] = $bookings;
    }
    
} else {
    $response['success'] = false;
    $response['message'] = "Invalid request method";
}

echo json_encode($response);
?>