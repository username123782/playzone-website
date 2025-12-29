<?php
// Start session at the very beginning
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

header("Content-Type: application/json");
// Allow credentialed requests by echoing back the request Origin when present
if (isset($_SERVER['HTTP_ORIGIN'])) {
    $origin = $_SERVER['HTTP_ORIGIN'];
    // You can restrict $origin to an allow-list in production
    header("Access-Control-Allow-Origin: " . $origin);
} else {
    header("Access-Control-Allow-Origin: http://localhost");
}
header("Access-Control-Allow-Methods: POST, GET, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With");
header("Access-Control-Allow-Credentials: true");

// Handle preflight requests
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once '../config/database.php';
require_once '../includes/session.php';
require_once '../includes/validation.php';

$database = new Database();
$db = $database->getConnection();

$response = [
    'success' => false,
    'message' => '',
    'user' => null
];

try {
    // Handle GET requests first
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        if (isset($_GET['action']) && $_GET['action'] === 'check_session') {
            handleCheckSession($response);
        } else {
            $response['message'] = "Invalid request";
        }
        echo json_encode($response);
        exit();
    }
    
    // Handle POST requests
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        // Get the raw POST data
        $rawData = file_get_contents("php://input");
        
        if (empty($rawData)) {
            $response['message'] = "No data received";
            echo json_encode($response);
            exit();
        }
        
        $data = json_decode($rawData, true);
        
        if (json_last_error() !== JSON_ERROR_NONE) {
            $response['message'] = "Invalid JSON data";
            echo json_encode($response);
            exit();
        }
        
        if (!isset($data['action'])) {
            $response['message'] = "No action specified";
            echo json_encode($response);
            exit();
        }
        
        switch ($data['action']) {
            case 'register':
                handleRegistration($db, $data, $response);
                break;
                
            case 'login':
                handleLogin($db, $data, $response);
                break;
                
            case 'logout':
                handleLogout($response);
                break;
                
            default:
                $response['message'] = "Invalid action";
        }
    } else {
        $response['message'] = "Invalid request method";
    }
} catch (Exception $e) {
    $response['success'] = false;
    $response['message'] = "Server error: " . $e->getMessage();
    error_log("Auth API Error: " . $e->getMessage());
}

echo json_encode($response);

// ===== HELPER FUNCTIONS =====

function handleRegistration($db, $data, &$response) {
    // Check required fields
    $required = ['email', 'password', 'full_name'];
    foreach ($required as $field) {
        if (empty($data[$field])) {
            $response['message'] = "Missing required field: $field";
            return;
        }
    }
    
    $email = Validation::sanitizeInput($data['email']);
    $password = $data['password'];
    $full_name = Validation::sanitizeInput($data['full_name']);
    $role = isset($data['role']) ? Validation::sanitizeInput($data['role']) : 'player';
    $phone = isset($data['phone']) ? Validation::sanitizeInput($data['phone']) : null;
    
    // Validate email
    if (!Validation::validateEmail($email)) {
        $response['message'] = "Invalid email format";
        return;
    }
    
    // Validate password
    if (strlen($password) < 6) {
        $response['message'] = "Password must be at least 6 characters";
        return;
    }
    
    // Validate role
    $allowed_roles = ['player', 'owner', 'admin'];
    if (!in_array($role, $allowed_roles)) {
        $response['message'] = "Invalid role selected";
        return;
    }
    
    try {
        // Check if email exists
        $check_query = "SELECT id FROM users WHERE email = :email";
        $check_stmt = $db->prepare($check_query);
        $check_stmt->bindParam(':email', $email);
        
        if (!$check_stmt->execute()) {
            $response['message'] = "Database error checking email";
            return;
        }
        
        if ($check_stmt->rowCount() > 0) {
            $response['message'] = "Email already registered";
            return;
        }
        
        // Hash password
        $password_hash = password_hash($password, PASSWORD_DEFAULT);
        
        // Insert user
        $query = "INSERT INTO users (email, password_hash, full_name, role, phone) 
                 VALUES (:email, :password_hash, :full_name, :role, :phone)";
        
        $stmt = $db->prepare($query);
        $stmt->bindParam(':email', $email);
        $stmt->bindParam(':password_hash', $password_hash);
        $stmt->bindParam(':full_name', $full_name);
        $stmt->bindParam(':role', $role);
        $stmt->bindParam(':phone', $phone);
        
        if ($stmt->execute()) {
            $user_id = $db->lastInsertId();
            
            // Start session
            Session::startSession($user_id, $email, $role);
            
            $response['success'] = true;
            $response['message'] = "Registration successful";
            $response['user'] = [
                'id' => $user_id,
                'email' => $email,
                'full_name' => $full_name,
                'role' => $role,
                'phone' => $phone
            ];
        } else {
            $response['message'] = "Registration failed. Please try again.";
        }
    } catch (PDOException $e) {
        $response['message'] = "Database error: " . $e->getMessage();
    }
}

function handleLogin($db, $data, &$response) {
    // Check required fields
    if (empty($data['email']) || empty($data['password'])) {
        $response['message'] = "Email and password are required";
        return;
    }
    
    $email = Validation::sanitizeInput($data['email']);
    $password = $data['password'];
    
    // Validate email format
    if (!Validation::validateEmail($email)) {
        $response['message'] = "Invalid email format";
        return;
    }
    
    try {
        $query = "SELECT id, email, password_hash, full_name, role, phone, profile_image, is_active 
                 FROM users WHERE email = :email";
        
        $stmt = $db->prepare($query);
        $stmt->bindParam(':email', $email);
        
        if (!$stmt->execute()) {
            $response['message'] = "Database error";
            return;
        }
        
        if ($stmt->rowCount() > 0) {
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            
            // Check if account is active
            if (!$row['is_active']) {
                $response['message'] = "Account is deactivated. Please contact support.";
                return;
            }
            
            // Verify password
            if (password_verify($password, $row['password_hash'])) {
                // Start session
                Session::startSession($row['id'], $row['email'], $row['role']);
                
                $response['success'] = true;
                $response['message'] = "Login successful";
                $response['user'] = [
                    'id' => $row['id'],
                    'email' => $row['email'],
                    'full_name' => $row['full_name'],
                    'role' => $row['role'],
                    'phone' => $row['phone'],
                    'profile_image' => $row['profile_image']
                ];
                
                // Update last login time (optional)
                try {
                    $update_query = "UPDATE users SET last_login = NOW() WHERE id = :id";
                    $update_stmt = $db->prepare($update_query);
                    $update_stmt->bindParam(':id', $row['id']);
                    $update_stmt->execute();
                } catch (Exception $e) {
                    // Log but don't fail the login
                    error_log("Failed to update last login: " . $e->getMessage());
                }
                
            } else {
                $response['message'] = "Invalid email or password";
            }
        } else {
            $response['message'] = "Invalid email or password";
        }
    } catch (PDOException $e) {
        $response['message'] = "Database error: " . $e->getMessage();
    }
}

function handleLogout(&$response) {
    try {
        if (Session::isLoggedIn()) {
            Session::logout();
            $response['success'] = true;
            $response['message'] = "Logged out successfully";
        } else {
            $response['success'] = true;
            $response['message'] = "No active session";
        }
    } catch (Exception $e) {
        $response['message'] = "Logout error: " . $e->getMessage();
    }
}

function handleCheckSession(&$response) {
    try {
        if (Session::isLoggedIn()) {
            $response['success'] = true;
            $response['message'] = "Session active";
            $response['user'] = [
                'id' => $_SESSION['user_id'] ?? null,
                'email' => $_SESSION['email'] ?? null,
                'role' => $_SESSION['role'] ?? null
            ];
        } else {
            $response['success'] = false;
            $response['message'] = "No active session";
        }
    } catch (Exception $e) {
        $response['success'] = false;
        $response['message'] = "Session check error: " . $e->getMessage();
    }
}
?>