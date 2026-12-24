<?php

header("Content-Type: application/json");

// SECURITY FIX: Use allowlist-based CORS instead of reflecting any origin
require_once '../includes/cors.php';
applyCorsHeaders(['GET', 'POST', 'OPTIONS']);

require_once '../config/database.php';
require_once '../includes/session.php';
require_once '../includes/validation.php';
require_once '../includes/mailer.php';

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
            handleCheckSession($db, $response);
        } else {
            $response['message'] = "Invalid request";
        }
        echo json_encode($response);
        exit();
    }
    
    // Handle POST requests
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $contentType = isset($_SERVER["CONTENT_TYPE"]) ? trim($_SERVER["CONTENT_TYPE"]) : '';
        
        $data = [];
        // Check if request is multipart/form-data (for file uploads)
        if (strpos($contentType, 'multipart/form-data') !== false) {
            $data = $_POST;
        } else {
            // Default to JSON
            $rawData = file_get_contents("php://input");
            if (!empty($rawData)) {
                $data = json_decode($rawData, true);
                if (json_last_error() !== JSON_ERROR_NONE) {
                    $response['message'] = "Invalid JSON data";
                    echo json_encode($response);
                    exit();
                }
            }
        }
        
        if (empty($data)) {
            $response['message'] = "No data received";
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

            case 'update_profile':
                handleUpdateProfile($db, $data, $response);
                break;

            case 'forgot_password':
                handleForgotPassword($db, $data, $response);
                break;

            case 'reset_password':
                handleResetPassword($db, $data, $response);
                break;
                
            default:
                $response['message'] = "Invalid action";
        }
    } else {
        $response['message'] = "Invalid request method";
    }
} catch (Exception $e) {
    $response['success'] = false;
    // SECURITY FIX: Log error internally, return generic message to client
    error_log("[PlayZone] Auth API Error: " . $e->getMessage());
    $response['message'] = "An unexpected error occurred. Please try again.";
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
    
    if (!Validation::validateName($data['full_name'])) {
        $response['message'] = "Name must be 2-60 letters (spaces, dots, hyphens allowed)";
        return;
    }

    // Validate role
    // SECURITY FIX: 'admin' removed — admins must be created via internal DB process only
    $allowed_roles = ['player', 'owner'];
    if (!in_array($role, $allowed_roles)) {
        $response['message'] = "Invalid role selected";
        return;
    }
    
    // Owner Verification: Check for required files
    $verification_id_path = null;
    $verification_contract_path = null;
    $verification_status = 'none';
    
    if ($role === 'owner') {
        if (!isset($_FILES['verification_id']) || !isset($_FILES['verification_contract'])) {
             $response['message'] = "Owner registration requires ID and Contract files.";
             return;
        }
        
        // Identity documents are private: they are stored OUTSIDE the public
        // uploads folder (backend/private is blocked by .htaccess) and are only
        // readable by administrators through admin.php.
        function uploadVerificationFile($file) {
            if (!isset($file['error']) || $file['error'] !== UPLOAD_ERR_OK) {
                throw new Exception("Upload failed for: " . $file["name"]);
            }
            if ($file['size'] > 5 * 1024 * 1024) {
                throw new Exception("File too large (max 5MB): " . $file["name"]);
            }
            $allowed = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'application/pdf' => 'pdf'];
            $mime = (new finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name']);
            if (!isset($allowed[$mime])) {
                throw new Exception("Invalid file type: " . $file["name"] . ". Only JPG, PNG, PDF allowed.");
            }
            $dir = dirname(__DIR__) . '/private/verification';
            if (!is_dir($dir)) {
                mkdir($dir, 0755, true);
            }
            $name = 'verify_' . bin2hex(random_bytes(12)) . '.' . $allowed[$mime];
            if (!move_uploaded_file($file["tmp_name"], $dir . '/' . $name)) {
                throw new Exception("Failed to upload file: " . $file["name"]);
            }
            return 'private/verification/' . $name;
        }

        try {
            $verification_id_path = uploadVerificationFile($_FILES['verification_id']);
            $verification_contract_path = uploadVerificationFile($_FILES['verification_contract']);
            $verification_status = 'pending';
        } catch (Exception $e) {
            $response['message'] = $e->getMessage();
            return;
        }
    }
    
    // Validate email
    if (!Validation::validateEmail($email)) {
        $response['message'] = "Invalid email format";
        return;
    }
    
    // Validate password
    if (!Validation::validatePassword($password)) {
        $response['message'] = "Password needs 6+ characters with at least one letter and one number";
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
        $query = "INSERT INTO users (email, password_hash, full_name, role, phone, verification_id_path, verification_contract_path, verification_status) 
                 VALUES (:email, :password_hash, :full_name, :role, :phone, :verification_id_path, :verification_contract_path, :verification_status)";
        
        $stmt = $db->prepare($query);
        $stmt->bindParam(':email', $email);
        $stmt->bindParam(':password_hash', $password_hash);
        $stmt->bindParam(':full_name', $full_name);
        $stmt->bindParam(':role', $role);
        $stmt->bindParam(':phone', $phone);
        $stmt->bindParam(':verification_id_path', $verification_id_path);
        $stmt->bindParam(':verification_contract_path', $verification_contract_path);
        $stmt->bindParam(':verification_status', $verification_status);
        
        if ($stmt->execute()) {
            $user_id = $db->lastInsertId();
            
            // Start session
            Session::startSession($user_id, $email, $role, false);
            
            $response['success'] = true;
            $response['message'] = "Registration successful";
            $response['user'] = [
                'id' => $user_id,
                'email' => $email,
                'full_name' => $full_name,
                'role' => $role,
                'phone' => $phone,
                'verification_status' => $verification_status
            ];
        } else {
            $response['message'] = "Registration failed. Please try again.";
        }
    } catch (PDOException $e) {
        // SECURITY FIX: Log internally, never expose DB structure to client
        error_log("[PlayZone] Registration DB error: " . $e->getMessage());
        $response['message'] = "Registration failed due to a server error. Please try again.";
    }
}

function handleLogin($db, $data, &$response) {
    // Check required fields
    if (empty($data['email']) || empty($data['password'])) {
        $response['message'] = "Email and password are required";
        return;
    }

    $email = Validation::sanitizeInput($data['email']);

    $remember = !empty($data['remember']) && $data['remember'] !== 'false' && $data['remember'] !== '0';
    $ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';

    // Brute-force protection stored in the database (cannot be bypassed by
    // deleting cookies): 5 failures per e-mail or 30 per IP in 15 minutes.
    try {
        $db->exec("DELETE FROM login_attempts WHERE attempted_at < (NOW() - INTERVAL 1 DAY)");
        $c1 = $db->prepare("SELECT COUNT(*) FROM login_attempts WHERE email = :e AND attempted_at > (NOW() - INTERVAL 15 MINUTE)");
        $c1->execute([':e' => strtolower($email)]);
        $c2 = $db->prepare("SELECT COUNT(*) FROM login_attempts WHERE ip = :ip AND attempted_at > (NOW() - INTERVAL 15 MINUTE)");
        $c2->execute([':ip' => $ip]);
        if ((int) $c1->fetchColumn() >= 5 || (int) $c2->fetchColumn() >= 30) {
            $response['message'] = "Too many failed login attempts. Please try again in 15 minutes.";
            http_response_code(429);
            return;
        }
    } catch (PDOException $e) {
        error_log("[PlayZone] login throttle error: " . $e->getMessage());
    }

    $password = $data['password'];

    // Validate email format
    if (!Validation::validateEmail($email)) {
        $response['message'] = "Invalid email format";
        return;
    }
    
    try {
        $query = "SELECT id, email, password_hash, full_name, role, phone, profile_image, verification_status, is_active 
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
                // Clear failed-attempt counters on successful login
                $db->prepare("DELETE FROM login_attempts WHERE email = :e")->execute([':e' => strtolower($email)]);

                // Start session (30 days when "Remember me" was ticked)
                Session::startSession($row['id'], $row['email'], $row['role'], $remember);
                
                $response['success'] = true;
                $response['message'] = "Login successful";
                $response['user'] = [
                    'id' => $row['id'],
                    'email' => $row['email'],
                    'full_name' => $row['full_name'],
                    'role' => $row['role'],
                    'phone' => $row['phone'],
                    'profile_image' => $row['profile_image'],
                    'verification_status' => $row['verification_status'] ?? null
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
                recordFailedLogin($db, $email, $ip);
                $response['message'] = "Invalid email or password";
            }
        } else {
            // Record failures for unknown e-mails too (prevents user enumeration)
            recordFailedLogin($db, $email, $ip);
            $response['message'] = "Invalid email or password";
        }
    } catch (PDOException $e) {
        // SECURITY FIX: Log internally, never expose DB structure to client
        error_log("[PlayZone] Login DB error: " . $e->getMessage());
        $response['message'] = "A server error occurred. Please try again.";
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
        error_log("[PlayZone] Logout error: " . $e->getMessage());
        $response['message'] = "An error occurred while logging out";
    }
}

function handleCheckSession($db, &$response) {
    try {
        if (Session::isLoggedIn()) {
            $response['success'] = true;
            $response['message'] = "Session active";
            $response['user'] = [
                'id' => $_SESSION['user_id'] ?? null,
                'email' => $_SESSION['email'] ?? null,
                'role' => $_SESSION['role'] ?? null
            ];
            // Add the profile details the interface shows (name, phone, photo).
            $stmt = $db->prepare("SELECT full_name, phone, profile_image, verification_status, is_active FROM users WHERE id = :id");
            $stmt->execute([':id' => $_SESSION['user_id']]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$row || !$row['is_active']) {
                // Account was deleted or suspended while logged in.
                Session::logout();
                $response['success'] = false;
                $response['message'] = "No active session";
                $response['user'] = null;
                return;
            }
            $response['user']['full_name'] = $row['full_name'];
            $response['user']['phone'] = $row['phone'];
            $response['user']['profile_image'] = $row['profile_image'];
            $response['user']['verification_status'] = $row['verification_status'];
        } else {
            $response['success'] = false;
            $response['message'] = "No active session";
        }
    } catch (Exception $e) {
        error_log("[PlayZone] Session check error: " . $e->getMessage());
        $response['success'] = false;
        $response['message'] = "An error occurred while checking your session";
    }
}

function recordFailedLogin($db, $email, $ip) {
    try {
        $db->prepare("INSERT INTO login_attempts (email, ip) VALUES (:e, :ip)")
           ->execute([':e' => strtolower($email), ':ip' => $ip]);
    } catch (PDOException $e) {
        error_log("[PlayZone] could not record failed login: " . $e->getMessage());
    }
}

/**
 * Where the reset page lives. Defaults to the "frontend" folder next to
 * "backend"; set PLAYZONE_FRONTEND_URL to override (e.g. https://playzone.com).
 */
function frontendBaseUrl() {
    $override = getenv('PLAYZONE_FRONTEND_URL');
    if ($override) {
        return rtrim($override, '/');
    }
    $scheme = playzone_is_https() ? 'https' : 'http';
    $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
    $root = dirname(dirname(dirname($_SERVER['SCRIPT_NAME'] ?? '/backend/api/auth.php'))); // folder holding backend/ and frontend/
    return $scheme . '://' . $host . rtrim(str_replace('\\', '/', $root), '/') . '/frontend';
}

/**
 * POST {action: "forgot_password", email}
 * Always answers with the same message so nobody can discover which e-mails
 * are registered. A single-use token valid for 1 hour is e-mailed.
 */
function handleForgotPassword($db, $data, &$response) {
    $email = Validation::sanitizeInput($data['email'] ?? '');
    if (!Validation::validateEmail($email)) {
        $response['message'] = "Please enter a valid email address";
        return;
    }

    $generic = "If this email is registered, a password reset link has been sent.";

    try {
        $stmt = $db->prepare("SELECT id, full_name FROM users WHERE email = :email AND is_active = 1");
        $stmt->execute([':email' => $email]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($user) {
            // At most 3 reset e-mails per hour per account.
            $recent = $db->prepare("SELECT COUNT(*) FROM password_resets WHERE user_id = :u AND created_at > (NOW() - INTERVAL 1 HOUR)");
            $recent->execute([':u' => $user['id']]);
            if ((int) $recent->fetchColumn() < 3) {
                $token = bin2hex(random_bytes(32));
                $db->prepare("DELETE FROM password_resets WHERE user_id = :u AND used_at IS NULL")->execute([':u' => $user['id']]);
                $db->prepare("INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (:u, :h, (NOW() + INTERVAL 1 HOUR))")
                   ->execute([':u' => $user['id'], ':h' => hash('sha256', $token)]);

                $link = frontendBaseUrl() . '/reset-password.html?token=' . $token;
                Mailer::send($email, 'Reset your PlayZone password',
                    "Hello " . html_entity_decode($user['full_name']) . ",\n\n" .
                    "We received a request to reset your PlayZone password.\n" .
                    "Open this link within one hour to choose a new password:\n\n$link\n\n" .
                    "If you did not ask for this, you can ignore this email.");
            }
        }
        $response['success'] = true;
        $response['message'] = $generic;
    } catch (Exception $e) {
        error_log("[PlayZone] forgot_password error: " . $e->getMessage());
        $response['message'] = "Could not process the request. Please try again later.";
    }
}

/** POST {action: "reset_password", token, password} */
function handleResetPassword($db, $data, &$response) {
    $token = (string) ($data['token'] ?? '');
    $password = (string) ($data['password'] ?? '');

    if (!preg_match('/^[a-f0-9]{64}$/', $token)) {
        $response['message'] = "This reset link is invalid or has expired.";
        return;
    }
    if (strlen($password) < 6) {
        $response['message'] = "Password must be at least 6 characters";
        return;
    }

    try {
        $stmt = $db->prepare("SELECT id, user_id FROM password_resets
                              WHERE token_hash = :h AND used_at IS NULL AND expires_at > NOW()");
        $stmt->execute([':h' => hash('sha256', $token)]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            $response['message'] = "This reset link is invalid or has expired.";
            return;
        }

        $db->beginTransaction();
        $db->prepare("UPDATE users SET password_hash = :p WHERE id = :u")
           ->execute([':p' => password_hash($password, PASSWORD_DEFAULT), ':u' => $row['user_id']]);
        $db->prepare("UPDATE password_resets SET used_at = NOW() WHERE user_id = :u")->execute([':u' => $row['user_id']]);
        $db->prepare("DELETE FROM login_attempts WHERE email = (SELECT email FROM users WHERE id = :u)")->execute([':u' => $row['user_id']]);
        $db->commit();

        $response['success'] = true;
        $response['message'] = "Your password has been changed. You can now log in.";
    } catch (Exception $e) {
        if ($db->inTransaction()) { $db->rollBack(); }
        error_log("[PlayZone] reset_password error: " . $e->getMessage());
        $response['message'] = "Could not reset the password. Please try again.";
    }
}

function handleUpdateProfile($db, $data, &$response) {
    if (!Session::isLoggedIn()) {
        http_response_code(401);
        $response['message'] = "Please log in first";
        return;
    }
    $name = trim((string) ($data['full_name'] ?? ''));
    $phone = trim((string) ($data['phone'] ?? ''));
    if (!Validation::validateName($name)) {
        $response['message'] = "Name must be 2-60 letters (spaces, dots, hyphens allowed)";
        return;
    }
    if ($phone !== '' && !Validation::validatePhone($phone)) {
        $response['message'] = "Enter an Egyptian mobile number, e.g. 01012345678";
        return;
    }
    $name = Validation::sanitizeInput($name);
    $stmt = $db->prepare("UPDATE users SET full_name = :n, phone = :p WHERE id = :id");
    $stmt->execute([':n' => $name, ':p' => $phone === '' ? null : $phone, ':id' => Session::getUserId()]);
    $response['success'] = true;
    $response['message'] = "Profile updated successfully";
    $response['user'] = ['full_name' => $name, 'phone' => $phone];
}
