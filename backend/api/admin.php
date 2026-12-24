<?php
// backend/api/admin.php
// Admin-only endpoints: platform-wide stats, user management, and
// cross-owner visibility into bookings/payments (the existing bookings.php
// only ever scopes a GET to "my own" bookings/fields, which isn't enough
// for an admin who needs to see everything on the platform).

header('Content-Type: application/json');

require_once '../includes/cors.php';
applyCorsHeaders(['GET', 'PUT', 'OPTIONS']);

require_once '../config/database.php';
require_once '../includes/session.php';
require_once '../includes/validation.php';
require_once '../includes/utils.php';

$database = new Database();
$db = $database->getConnection();

Session::checkSessionTimeout();

if (!Session::isLoggedIn() || !Session::isAdmin()) {
    http_response_code(403);
    echo json_encode(['success' => false, 'message' => 'Admin access required']);
    exit;
}

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    header('Cache-Control: no-store, no-cache, must-revalidate');
    $resource = isset($_GET['resource']) ? Validation::sanitizeInput($_GET['resource']) : 'stats';

    switch ($resource) {
        case 'stats':
            handleStats($db);
            break;
        case 'users':
            handleListUsers($db);
            break;
        case 'bookings':
            handleListBookings($db);
            break;
        case 'pending_payments':
            handlePendingPayments($db);
            break;
        case 'verification_file':
            handleVerificationFile($db);
            break;
        default:
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Unknown resource']);
    }
} elseif ($method === 'PUT') {
    $data = json_decode(file_get_contents("php://input"), true);
    if (!is_array($data)) { $data = []; }
    $action = isset($_GET['action']) ? $_GET['action'] : ($data['action'] ?? '');

    if ($action === 'set_user_active') {
        handleSetUserActive($db, $data);
    } elseif ($action === 'set_verification') {
        handleSetVerification($db, $data);
    } else {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Invalid action']);
    }
} else {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Invalid request method']);
}

function handleStats(PDO $db): void {
    try {
        $stmt = $db->query("SELECT
            (SELECT COUNT(*) FROM users WHERE role = 'player') AS total_players,
            (SELECT COUNT(*) FROM users WHERE role = 'owner') AS total_owners,
            (SELECT COUNT(*) FROM users WHERE is_active = 0) AS suspended_users,
            (SELECT COUNT(*) FROM fields WHERE is_available = 1) AS total_fields,
            (SELECT COUNT(*) FROM bookings) AS total_bookings,
            (SELECT COUNT(*) FROM bookings WHERE status = 'pending') AS pending_bookings,
            (SELECT COUNT(*) FROM bookings WHERE status = 'confirmed') AS confirmed_bookings,
            (SELECT COUNT(*) FROM bookings WHERE status = 'cancelled') AS cancelled_bookings,
            (SELECT COUNT(*) FROM bookings WHERE payment_proof_status = 'pending') AS pending_payment_reviews,
            (SELECT COUNT(*) FROM users WHERE role = 'owner' AND verification_status = 'pending') AS pending_verifications,
            (SELECT IFNULL(SUM(total_price), 0) FROM bookings WHERE payment_status = 'paid') AS total_revenue
        ");
        $stats = $stmt->fetch(PDO::FETCH_ASSOC);
        echo json_encode(['success' => true, 'data' => $stats]);
    } catch (PDOException $e) {
        error_log("[PlayZone] admin.php stats error: " . $e->getMessage());
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Failed to load stats']);
    }
}

function handleListUsers(PDO $db): void {
    try {
        $role = isset($_GET['role']) ? Validation::sanitizeInput($_GET['role']) : null;
        $query = "SELECT id, email, full_name, role, phone, verification_status, is_active, last_login, created_at,
                         (verification_id_path IS NOT NULL) AS has_id_document,
                         (verification_contract_path IS NOT NULL) AS has_contract_document
                  FROM users";
        if ($role) {
            $query .= " WHERE role = :role";
        }
        $query .= " ORDER BY created_at DESC";
        $stmt = $db->prepare($query);
        if ($role) {
            $stmt->bindParam(':role', $role);
        }
        $stmt->execute();
        echo json_encode(['success' => true, 'data' => $stmt->fetchAll(PDO::FETCH_ASSOC)]);
    } catch (PDOException $e) {
        error_log("[PlayZone] admin.php users error: " . $e->getMessage());
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Failed to load users']);
    }
}

function handleListBookings(PDO $db): void {
    try {
        $status = isset($_GET['status']) ? Validation::sanitizeInput($_GET['status']) : null;
        $query = "SELECT b.*, f.name AS field_name, p.full_name AS player_name, o.full_name AS owner_name
                  FROM bookings b
                  JOIN fields f ON b.field_id = f.id
                  JOIN users p ON b.player_id = p.id
                  JOIN users o ON b.owner_id = o.id";
        if ($status) {
            $query .= " WHERE b.status = :status";
        }
        $query .= " ORDER BY b.booking_date DESC, b.start_time DESC LIMIT 200";
        $stmt = $db->prepare($query);
        if ($status) {
            $stmt->bindParam(':status', $status);
        }
        $stmt->execute();
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($rows as &$row) {
            $row['payment_proof_path'] = $row['payment_proof_path']
                ? 'backend/api/bookings.php?action=proof&id=' . intval($row['id']) : null;
        }
        unset($row);
        echo json_encode(['success' => true, 'data' => $rows]);
    } catch (PDOException $e) {
        error_log("[PlayZone] admin.php bookings error: " . $e->getMessage());
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Failed to load bookings']);
    }
}

// Cross-owner view of pending Instapay proofs — bookings.php's review_payment
// action already lets an admin approve/reject any booking's proof, but there
// was no way to even SEE which proofs across the whole platform are waiting
// on a review; owners only ever saw their own via bookings.php's GET.
function handlePendingPayments(PDO $db): void {
    try {
        $query = "SELECT b.id, b.booking_date, b.start_time, b.end_time, b.total_price,
                         b.payment_method, b.payment_proof_path, b.payment_proof_status,
                         f.name AS field_name, o.full_name AS owner_name,
                         p.full_name AS player_name, p.email AS player_email
                  FROM bookings b
                  JOIN fields f ON b.field_id = f.id
                  JOIN users o ON b.owner_id = o.id
                  JOIN users p ON b.player_id = p.id
                  WHERE b.payment_proof_status = 'pending'
                  ORDER BY b.created_at ASC";
        $stmt = $db->query($query);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($rows as &$row) {
            // Screenshots are private: link through the authorised download endpoint.
            $row['payment_proof_path'] = $row['payment_proof_path']
                ? 'backend/api/bookings.php?action=proof&id=' . intval($row['id']) : null;
        }
        unset($row);
        echo json_encode(['success' => true, 'data' => $rows]);
    } catch (PDOException $e) {
        error_log("[PlayZone] admin.php pending_payments error: " . $e->getMessage());
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Failed to load pending payments']);
    }
}

function handleSetUserActive(PDO $db, array $data): void {
    $target_user_id = intval($data['user_id'] ?? 0);
    $is_active = isset($data['is_active']) ? (bool) $data['is_active'] : null;

    if ($target_user_id <= 0 || $is_active === null) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'user_id and is_active are required']);
        return;
    }
    if ($target_user_id === Session::getUserId()) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'You cannot change your own active status']);
        return;
    }

    // The administrator account is permanent: it can never be suspended.
    $role = $db->prepare("SELECT role FROM users WHERE id = :id");
    $role->execute([':id' => $target_user_id]);
    if ($role->fetchColumn() === 'admin') {
        http_response_code(403);
        echo json_encode(['success' => false, 'message' => 'Administrator accounts cannot be suspended']);
        return;
    }

    try {
        $stmt = $db->prepare("UPDATE users SET is_active = :is_active WHERE id = :id");
        $stmt->bindValue(':is_active', $is_active, PDO::PARAM_BOOL);
        $stmt->bindParam(':id', $target_user_id);
        if ($stmt->execute() && $stmt->rowCount() > 0) {
            echo json_encode(['success' => true, 'message' => $is_active ? 'User reactivated' : 'User suspended']);
        } else {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'User not found']);
        }
    } catch (PDOException $e) {
        error_log("[PlayZone] admin.php set_user_active error: " . $e->getMessage());
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Failed to update user']);
    }
}

/** GET admin.php?resource=verification_file&user_id=&type=id|contract (admins only). */
function handleVerificationFile(PDO $db): void {
    header_remove('Content-Type');
    $uid = intval($_GET['user_id'] ?? 0);
    $type = ($_GET['type'] ?? '') === 'contract' ? 'verification_contract_path' : 'verification_id_path';
    $stmt = $db->prepare("SELECT $type AS path FROM users WHERE id = :id");
    $stmt->execute([':id' => $uid]);
    $path = $stmt->fetchColumn();
    $base = realpath(dirname(__DIR__) . '/private/verification');
    $real = $path ? realpath(dirname(__DIR__) . '/' . ltrim($path, '/')) : false;
    if (!$real || !$base || strpos($real, $base) !== 0 || !is_file($real)) {
        http_response_code(404);
        header('Content-Type: application/json');
        echo json_encode(['success' => false, 'message' => 'Document not found']);
        return;
    }
    header('Content-Type: ' . mime_content_type($real));
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: private, no-store');
    readfile($real);
}

/** PUT admin.php?action=set_verification  {user_id, status: verified|rejected|pending} */
function handleSetVerification(PDO $db, array $data): void {
    $uid = intval($data['user_id'] ?? 0);
    $status = strtolower((string) ($data['status'] ?? ''));
    if ($uid <= 0 || !in_array($status, ['verified', 'rejected', 'pending'], true)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => "user_id and status ('verified', 'rejected' or 'pending') are required"]);
        return;
    }
    try {
        $stmt = $db->prepare("UPDATE users SET verification_status = :s WHERE id = :id AND role = 'owner'");
        $stmt->execute([':s' => $status, ':id' => $uid]);
        if ($stmt->rowCount() > 0) {
            echo json_encode(['success' => true, 'message' => 'Owner verification set to ' . $status]);
        } else {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Owner not found or status unchanged']);
        }
    } catch (PDOException $e) {
        error_log("[PlayZone] admin.php set_verification error: " . $e->getMessage());
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Failed to update verification']);
    }
}
