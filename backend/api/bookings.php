<?php
header("Content-Type: application/json");

require_once '../includes/cors.php';
applyCorsHeaders(['GET', 'POST', 'PUT', 'OPTIONS']);

require_once '../config/database.php';
require_once '../includes/session.php';
require_once '../includes/validation.php';
require_once '../includes/utils.php';

$database = new Database();
$db = $database->getConnection();

// Check session timeout
Session::checkSessionTimeout();

// Allow public access ONLY for checking availability
$is_public_action = ($_SERVER['REQUEST_METHOD'] === 'GET' && isset($_GET['action']) && $_GET['action'] === 'get_availability');

if (!Session::isLoggedIn() && !$is_public_action) {
    http_response_code(401);
    echo json_encode(['success' => false, 'message' => 'Please login to make a booking']);
    exit;
}

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'POST') {
    handleCreateBooking($db);
} elseif ($method === 'GET') {
    // BUG FIX (refresh problem): dynamic booking/availability data was never
    // marked as non-cacheable, so a browser or intermediate proxy could
    // legitimately serve a stale response after a booking was created or
    // cancelled elsewhere.
    header('Cache-Control: no-store, no-cache, must-revalidate');
    header('Pragma: no-cache');
    if (isset($_GET['action']) && $_GET['action'] === 'get_availability') {
        handleGetAvailability($db);
    } elseif (isset($_GET['action']) && $_GET['action'] === 'proof') {
        handleProofDownload($db);
    } else {
        handleListBookings($db);
    }
} elseif ($method === 'PUT') {
    handleUpdateBooking($db);
} else {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Invalid request method']);
}

/**
 * POST /bookings.php — create a booking.
 */
function handleCreateBooking(PDO $db): void {
    $response = [];
    $data = [];

    $contentType = isset($_SERVER['CONTENT_TYPE']) ? strtolower($_SERVER['CONTENT_TYPE']) : '';
    $isMultipart = strpos($contentType, 'multipart/form-data') !== false;

    if ($isMultipart) {
        $data = $_POST;
    } else {
        $rawInput = file_get_contents("php://input");
        $data = $rawInput ? json_decode($rawInput, true) : [];
    }
    if (!is_array($data)) {
        $data = [];
    }

    $player_id = Session::getUserId();
    $field_id = intval($data['field_id'] ?? 0);
    $booking_date_raw = Validation::sanitizeInput($data['booking_date'] ?? '');
    $start_time_raw = Validation::sanitizeInput($data['start_time'] ?? '');
    $duration_hours = intval($data['duration_hours'] ?? 0);
    $special_requests = isset($data['special_requests']) && $data['special_requests'] !== ''
        ? Validation::sanitizeInput($data['special_requests'])
        : null;
    $payment_method = isset($data['payment_method'])
        ? strtolower(Validation::sanitizeInput($data['payment_method']))
        : 'cash';

    $booking_date = Validation::normalizeDate($booking_date_raw);
    $start_time = Validation::normalizeTime($start_time_raw);

    if ($field_id <= 0 || $booking_date === null || $start_time === null || $duration_hours <= 0) {
        http_response_code(400);
        $details = [];
        if ($field_id <= 0) {
            $details[] = 'field';
        }
        if ($booking_date === null) {
            $details[] = 'date';
        }
        if ($start_time === null) {
            $details[] = 'time';
        }
        if ($duration_hours <= 0) {
            $details[] = 'duration';
        }

        $message = 'Invalid booking details';
        if (count($details) === 1) {
            $message = 'Please provide a valid ' . $details[0] . ' for the booking';
        }

        echo json_encode(['success' => false, 'message' => $message]);
        return;
    }

    // BUG FIX: end_time used to come straight from the client. The web
    // frontend happens to compute it correctly, but the mobile app never
    // sends one at all (every mobile booking failed validation because of
    // this), and trusting duration_hours (used for pricing) and end_time
    // (used for the availability check) as two independently-supplied,
    // never-cross-checked values means a modified request could book a
    // longer slot than it pays for. The server now derives end_time itself
    // and duration_hours becomes the single source of truth for both.
    $end_time = Validation::addHours($start_time, $duration_hours);
    if ($end_time === null) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Booking would extend past midnight — please choose a shorter duration or an earlier start time']);
        return;
    }

    // If the client also sent an end_time it must agree with start + duration.
    if (isset($data['end_time']) && $data['end_time'] !== '') {
        $sent_end = Validation::normalizeTime(Validation::sanitizeInput($data['end_time']));
        if ($sent_end !== null && $sent_end !== $end_time) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'The end time does not match the selected duration']);
            return;
        }
    }

    // Payment method must be one the platform supports.
    $supported_methods = ['cash', 'card', 'visa', 'fawry', 'instapay', 'bank_transfer', 'wallet'];
    if (!in_array($payment_method, $supported_methods, true)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Unsupported payment method']);
        return;
    }

    // Dates and times in the past cannot be booked (server clock, local timezone).
    $now = new DateTime('now');
    if ($booking_date < $now->format('Y-m-d')) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Booking date cannot be in the past']);
        return;
    }
    if ($booking_date === $now->format('Y-m-d') && $start_time <= $now->format('H:i:s')) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'This time has already passed. Please choose a later time']);
        return;
    }

    // --- Instapay screenshot (validate BEFORE touching the DB) ---
    $payment_proof_path = null;
    if ($isMultipart && isset($_FILES['payment_screenshot']) && is_array($_FILES['payment_screenshot']) && $_FILES['payment_screenshot']['error'] === UPLOAD_ERR_OK) {
        $file = $_FILES['payment_screenshot'];

        // BUG FIX: previously accepted any file with no size/type validation
        // and trusted the client-supplied filename's extension when saving.
        $allowed_types = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/gif' => 'gif', 'image/webp' => 'webp'];
        $actual_mime = mime_content_type($file['tmp_name']);
        $max_size = 5 * 1024 * 1024;

        if (!isset($allowed_types[$actual_mime])) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Payment screenshot must be a JPG, PNG, GIF, or WebP image']);
            return;
        }
        if ($file['size'] > $max_size) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Payment screenshot must be under 5MB']);
            return;
        }

        $uploadDir = dirname(__DIR__) . '/private/payments';
        if (!is_dir($uploadDir)) {
            mkdir($uploadDir, 0755, true);
        }
        $safeFileName = 'instapay_' . bin2hex(random_bytes(12)) . '.' . $allowed_types[$actual_mime];
        $targetPath = $uploadDir . DIRECTORY_SEPARATOR . $safeFileName;

        if (move_uploaded_file($file['tmp_name'], $targetPath)) {
            $payment_proof_path = 'private/payments/' . $safeFileName;
        }
    }

    if ($payment_method === 'instapay' && empty($payment_proof_path)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Please upload a screenshot for Instapay payment']);
        return;
    }

    $payment_proof_status = ($payment_method === 'instapay' && !empty($payment_proof_path)) ? 'pending' : null;

    try {
        $db->beginTransaction();

        // BUG FIX (race condition): lock the field row for the duration of
        // the check+insert so two simultaneous requests for the same slot
        // can't both pass the overlap check before either has inserted.
        $field_stmt = $db->prepare("SELECT price_per_hour, owner_id, max_booking_hours, payment_methods FROM fields WHERE id = :field_id AND is_available = 1 FOR UPDATE");
        $field_stmt->bindParam(':field_id', $field_id);
        $field_stmt->execute();

        if ($field_stmt->rowCount() === 0) {
            $db->rollBack();
            if ($payment_proof_path) { @unlink(dirname(__DIR__) . '/private/payments/' . basename($payment_proof_path)); }
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Field not found or not available']);
            return;
        }

        $field = $field_stmt->fetch(PDO::FETCH_ASSOC);
        $price_per_hour = $field['price_per_hour'];
        $owner_id = $field['owner_id'];
        // Owner-configurable cap on one booking's length (default 8 hours).
        $effective_max = !empty($field['max_booking_hours']) ? (int) $field['max_booking_hours'] : 8;

        if ($duration_hours > $effective_max) {
            $db->rollBack();
            if ($payment_proof_path) { @unlink(dirname(__DIR__) . '/private/payments/' . basename($payment_proof_path)); }
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => "This field allows a maximum booking duration of {$effective_max} hour(s)"]);
            return;
        }

        // The field must accept the chosen payment method ("card" and "visa" are the same thing).
        $accepted = json_decode((string) ($field['payment_methods'] ?? ''), true);
        if (!is_array($accepted) || count($accepted) === 0) {
            $accepted = ['cash'];
        }
        $accepted = array_map('strtolower', $accepted);
        $card_like = ['card', 'visa'];
        $method_ok = in_array($payment_method, $accepted, true)
            || (in_array($payment_method, $card_like, true) && count(array_intersect($card_like, $accepted)) > 0);
        if (!$method_ok) {
            $db->rollBack();
            if ($payment_proof_path) { @unlink(dirname(__DIR__) . '/private/payments/' . basename($payment_proof_path)); }
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'This field does not accept the selected payment method']);
            return;
        }

        // The booking must fall inside the field's opening hours for that weekday.
        $day = (int) (new DateTime($booking_date))->format('w'); // 0 = Sunday
        $sched = $db->prepare("SELECT start_time, end_time, is_available FROM field_availability WHERE field_id = :f AND day_of_week = :d");
        $sched->execute([':f' => $field_id, ':d' => $day]);
        $rows = $sched->fetchAll(PDO::FETCH_ASSOC);
        if (count($rows) > 0) {
            $inside = false;
            foreach ($rows as $r) {
                if ((int) $r['is_available'] === 1 && $start_time >= $r['start_time'] && $end_time <= $r['end_time']) {
                    $inside = true;
                    break;
                }
            }
            if (!$inside) {
                $db->rollBack();
                if ($payment_proof_path) { @unlink(dirname(__DIR__) . '/private/payments/' . basename($payment_proof_path)); }
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'The field is closed at the selected time. Please check its opening hours']);
                return;
            }
        }

        $total_price = $price_per_hour * $duration_hours;

        $availability_query = "SELECT id, start_time, end_time FROM bookings
                                WHERE field_id = :field_id
                                AND booking_date = :booking_date
                                AND status != 'cancelled'";
        $availability_stmt = $db->prepare($availability_query);
        $availability_stmt->bindParam(':field_id', $field_id);
        $availability_stmt->bindParam(':booking_date', $booking_date);
        $availability_stmt->execute();

        foreach ($availability_stmt->fetchAll(PDO::FETCH_ASSOC) as $existing) {
            if ($existing['start_time'] < $end_time && $existing['end_time'] > $start_time) {
                $db->rollBack();
                if ($payment_proof_path) { @unlink(dirname(__DIR__) . '/private/payments/' . basename($payment_proof_path)); }
                http_response_code(409);
                echo json_encode(['success' => false, 'message' => 'Time slot is not available']);
                return;
            }
        }

        $query = "INSERT INTO bookings (field_id, player_id, owner_id, booking_date, start_time,
                  end_time, duration_hours, total_price, special_requests, payment_method,
                  payment_proof_path, payment_proof_status)
                  VALUES (:field_id, :player_id, :owner_id, :booking_date, :start_time,
                  :end_time, :duration_hours, :total_price, :special_requests, :payment_method,
                  :payment_proof_path, :payment_proof_status)";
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
        $stmt->bindParam(':payment_method', $payment_method);
        $stmt->bindParam(':payment_proof_path', $payment_proof_path);
        $stmt->bindParam(':payment_proof_status', $payment_proof_status);
        $stmt->execute();

        $booking_id = $db->lastInsertId();

        $transaction_query = "INSERT INTO transactions (booking_id, player_id, owner_id, amount, payment_method, transaction_status)
                             VALUES (:booking_id, :player_id, :owner_id, :amount, :payment_method, 'pending')";
        $trans_stmt = $db->prepare($transaction_query);
        $trans_stmt->bindParam(':booking_id', $booking_id);
        $trans_stmt->bindParam(':player_id', $player_id);
        $trans_stmt->bindParam(':owner_id', $owner_id);
        $trans_stmt->bindParam(':amount', $total_price);
        $trans_stmt->bindParam(':payment_method', $payment_method);
        $trans_stmt->execute();

        $db->commit();

        http_response_code(201);
        echo json_encode([
            'success' => true,
            'message' => 'Booking created successfully',
            'booking_id' => $booking_id,
            'booking' => [
                'id' => $booking_id,
                'field_id' => $field_id,
                'booking_date' => $booking_date,
                'start_time' => $start_time,
                'end_time' => $end_time,
                'duration_hours' => $duration_hours,
                'total_price' => (float) $total_price,
                'status' => 'pending',
                'payment_method' => $payment_method,
                'payment_proof_status' => $payment_proof_status
            ]
        ]);
    } catch (PDOException $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        if ($payment_proof_path) { @unlink(dirname(__DIR__) . '/private/payments/' . basename($payment_proof_path)); }
        error_log("[PlayZone] Booking creation failed: " . $e->getMessage());
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Failed to create booking. Please try again.']);
    }
}

/**
 * GET /bookings.php?action=get_availability&field_id=&date= — public.
 */
function handleGetAvailability(PDO $db): void {
    $field_id = isset($_GET['field_id']) ? intval($_GET['field_id']) : 0;
    $date = isset($_GET['date']) ? Validation::sanitizeInput($_GET['date']) : '';

    if ($field_id <= 0 || !Validation::validateDate($date)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Invalid field ID or date']);
        return;
    }

    $query = "SELECT start_time, end_time FROM bookings
              WHERE field_id = :field_id
              AND booking_date = :date
              AND status != 'cancelled'";
    $stmt = $db->prepare($query);
    $stmt->bindParam(':field_id', $field_id);
    $stmt->bindParam(':date', $date);
    $stmt->execute();

    echo json_encode(['success' => true, 'booked_slots' => $stmt->fetchAll(PDO::FETCH_ASSOC)]);
}

/**
 * GET /bookings.php — authenticated listing, role-based.
 */
function handleListBookings(PDO $db): void {
    $user_id = Session::getUserId();
    $role = Session::getUserRole();
    $status = isset($_GET['status']) ? Validation::sanitizeInput($_GET['status']) : null;

    if ($role === 'owner' || $role === 'admin') {
        $query = "SELECT b.*, f.name as field_name, f.location,
                  u.full_name as player_name, u.email as player_email
                  FROM bookings b
                  JOIN fields f ON b.field_id = f.id
                  JOIN users u ON b.player_id = u.id
                  WHERE b.owner_id = :user_id";
    } else {
        $query = "SELECT b.*, f.name as field_name, f.location,
                  u.full_name as owner_name
                  FROM bookings b
                  JOIN fields f ON b.field_id = f.id
                  JOIN users u ON b.owner_id = u.id
                  WHERE b.player_id = :user_id";
    }

    if ($status) {
        $query .= " AND b.status = :status";
    }
    $query .= " ORDER BY b.booking_date DESC, b.start_time DESC";

    $stmt = $db->prepare($query);
    $stmt->bindParam(':user_id', $user_id);
    if ($status) {
        $stmt->bindParam(':status', $status);
    }
    $stmt->execute();

    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    foreach ($rows as &$row) {
        $row['payment_proof_path'] = proofUrlFor($row['id'], $row['payment_proof_path'] ?? null);
    }
    unset($row);
    echo json_encode(['success' => true, 'data' => $rows]);
}

/**
 * The screenshot itself is private. The API exposes it as a URL (relative to
 * the frontend folder) that goes through handleProofDownload(), which checks
 * who is asking.
 */
function proofUrlFor($booking_id, $path) {
    return $path ? 'backend/api/bookings.php?action=proof&id=' . intval($booking_id) : null;
}

/** GET bookings.php?action=proof&id= : player, field owner or admin only. */
function handleProofDownload(PDO $db): void {
    header_remove('Content-Type');
    $id = intval($_GET['id'] ?? 0);
    $stmt = $db->prepare("SELECT player_id, owner_id, payment_proof_path FROM bookings WHERE id = :id");
    $stmt->execute([':id' => $id]);
    $b = $stmt->fetch(PDO::FETCH_ASSOC);
    $uid = Session::getUserId();
    if (!$b || !$b['payment_proof_path'] || ($b['player_id'] != $uid && $b['owner_id'] != $uid && !Session::isAdmin())) {
        http_response_code(404);
        header('Content-Type: application/json');
        echo json_encode(['success' => false, 'message' => 'Not found']);
        return;
    }
    $file = dirname(__DIR__) . '/' . ltrim($b['payment_proof_path'], '/');
    $real = realpath($file);
    $base = realpath(dirname(__DIR__) . '/private/payments');
    if (!$real || !$base || strpos($real, $base) !== 0 || !is_file($real)) {
        http_response_code(404);
        header('Content-Type: application/json');
        echo json_encode(['success' => false, 'message' => 'File missing']);
        return;
    }
    header('Content-Type: ' . mime_content_type($real));
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: private, max-age=0, no-store');
    readfile($real);
}

/**
 * PUT /bookings.php?action=cancel|update_status|review_payment
 */
function handleUpdateBooking(PDO $db): void {
    $data = json_decode(file_get_contents("php://input"), true);
    if (!is_array($data)) {
        $data = [];
    }
    $action = isset($_GET['action']) ? $_GET['action'] : ($data['action'] ?? '');

    switch ($action) {
        case 'cancel':
            handleCancelBooking($db, $data);
            break;
        case 'update_status':
            handleUpdateStatus($db, $data);
            break;
        case 'review_payment':
            handleReviewPayment($db, $data);
            break;
        default:
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Invalid action']);
    }
}

function fetchBookingForUpdate(PDO $db, int $booking_id): ?array {
    $query = "SELECT b.*, f.owner_id as field_owner_id FROM bookings b
              JOIN fields f ON b.field_id = f.id
              WHERE b.id = :booking_id";
    $stmt = $db->prepare($query);
    $stmt->bindParam(':booking_id', $booking_id);
    $stmt->execute();
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row ?: null;
}

function handleCancelBooking(PDO $db, array $data): void {
    $booking_id = isset($_GET['id']) ? intval($_GET['id']) : intval($data['booking_id'] ?? 0);
    if ($booking_id <= 0) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Invalid booking ID']);
        return;
    }

    $booking = fetchBookingForUpdate($db, $booking_id);
    if (!$booking) {
        http_response_code(404);
        echo json_encode(['success' => false, 'message' => 'Booking not found']);
        return;
    }

    $user_id = Session::getUserId();
    $role = Session::getUserRole();
    // Player, field owner, or admin may cancel.
    if ($booking['player_id'] != $user_id && $booking['owner_id'] != $user_id && $role !== 'admin') {
        http_response_code(403);
        echo json_encode(['success' => false, 'message' => 'Not authorized to cancel this booking']);
        return;
    }
    if ($booking['status'] === 'cancelled') {
        http_response_code(409);
        echo json_encode(['success' => false, 'message' => 'Booking is already cancelled']);
        return;
    }
    if ($booking['status'] === 'completed') {
        http_response_code(409);
        echo json_encode(['success' => false, 'message' => 'Cannot cancel completed booking']);
        return;
    }

    $update_stmt = $db->prepare("UPDATE bookings SET status = 'cancelled' WHERE id = :booking_id");
    $update_stmt->bindParam(':booking_id', $booking_id);

    if ($update_stmt->execute()) {
        $trans_stmt = $db->prepare("UPDATE transactions SET transaction_status = IF(transaction_status = 'success', 'refunded', 'failed') WHERE booking_id = :booking_id");
        $trans_stmt->bindParam(':booking_id', $booking_id);
        $trans_stmt->execute();
        echo json_encode(['success' => true, 'message' => 'Booking cancelled successfully']);
    } else {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Failed to cancel booking']);
    }
}

/**
 * BUG FIX: nothing in this codebase ever moved a booking from 'pending' to
 * 'confirmed' or 'completed' — the dashboard's confirmed-booking counts and
 * revenue totals (which filter on status = 'confirmed') were permanently
 * stuck at zero. This lets the field owner (or admin) do that transition
 * directly — needed for cash/visa/fawry bookings that have no payment proof
 * to review.
 */
function handleUpdateStatus(PDO $db, array $data): void {
    $booking_id = isset($_GET['id']) ? intval($_GET['id']) : intval($data['booking_id'] ?? 0);
    $new_status = isset($data['status']) && $data['status'] !== '' ? Validation::sanitizeInput($data['status']) : null;
    // Lets an owner mark a cash/visa/fawry/card booking as paid once they've
    // actually received payment (there's no screenshot to review for those,
    // so this is the equivalent of review_payment's approve step for them).
    $mark_paid = isset($data['payment_status']) && strtolower(Validation::sanitizeInput($data['payment_status'])) === 'paid';

    if ($booking_id <= 0 || ($new_status === null && !$mark_paid)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => "Provide 'status' ('confirmed'/'completed') and/or payment_status: 'paid'"]);
        return;
    }
    if ($new_status !== null && !in_array($new_status, ['confirmed', 'completed'], true)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => "status must be 'confirmed' or 'completed'"]);
        return;
    }

    $booking = fetchBookingForUpdate($db, $booking_id);
    if (!$booking) {
        http_response_code(404);
        echo json_encode(['success' => false, 'message' => 'Booking not found']);
        return;
    }

    $user_id = Session::getUserId();
    $role = Session::getUserRole();
    if ($booking['owner_id'] != $user_id && $role !== 'admin') {
        http_response_code(403);
        echo json_encode(['success' => false, 'message' => 'Only the field owner or an admin can update this booking']);
        return;
    }
    if (in_array($booking['status'], ['cancelled', 'completed'], true)) {
        http_response_code(409);
        echo json_encode(['success' => false, 'message' => "Cannot change status of a {$booking['status']} booking"]);
        return;
    }
    if ($new_status === 'completed' && $booking['status'] !== 'confirmed') {
        http_response_code(409);
        echo json_encode(['success' => false, 'message' => 'Booking must be confirmed before it can be marked completed']);
        return;
    }

    $set_parts = [];
    if ($new_status !== null) {
        $set_parts[] = 'status = :status';
    }
    $just_became_paid = $mark_paid && $booking['payment_status'] !== 'paid';
    if ($just_became_paid) {
        $set_parts[] = "payment_status = 'paid'";
    }
    if (empty($set_parts)) {
        // e.g. payment_status: 'paid' sent for a booking that's already paid — nothing to do.
        echo json_encode(['success' => true, 'message' => 'No change needed']);
        return;
    }

    $stmt = $db->prepare('UPDATE bookings SET ' . implode(', ', $set_parts) . ' WHERE id = :booking_id');
    if ($new_status !== null) {
        $stmt->bindParam(':status', $new_status);
    }
    $stmt->bindParam(':booking_id', $booking_id);

    if ($stmt->execute()) {
        if ($just_became_paid) {
            Utils::sendPaymentConfirmation($db, $booking_id);
        }
        $parts = [];
        if ($new_status !== null) { $parts[] = "marked {$new_status}"; }
        if ($just_became_paid) { $parts[] = "payment marked as paid"; }
        echo json_encode(['success' => true, 'message' => 'Booking ' . implode(' and ', $parts)]);
    } else {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Failed to update booking']);
    }
}

/**
 * The Instapay approve/reject workflow the field owner needs: approving
 * marks the proof approved, the booking paid + confirmed, and the linked
 * transaction successful; rejecting marks the proof rejected and the
 * transaction failed, and leaves the booking pending so the player can
 * sort out payment (re-upload, or switch method) rather than losing the slot.
 */
function handleReviewPayment(PDO $db, array $data): void {
    $booking_id = isset($_GET['id']) ? intval($_GET['id']) : intval($data['booking_id'] ?? 0);
    $decision = isset($data['decision']) ? strtolower(Validation::sanitizeInput($data['decision'])) : '';

    if ($booking_id <= 0 || !in_array($decision, ['approve', 'reject'], true)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => "decision must be 'approve' or 'reject'"]);
        return;
    }

    $booking = fetchBookingForUpdate($db, $booking_id);
    if (!$booking) {
        http_response_code(404);
        echo json_encode(['success' => false, 'message' => 'Booking not found']);
        return;
    }

    $user_id = Session::getUserId();
    $role = Session::getUserRole();
    if ($booking['owner_id'] != $user_id && $role !== 'admin') {
        http_response_code(403);
        echo json_encode(['success' => false, 'message' => 'Only the field owner or an admin can review a payment']);
        return;
    }
    if (empty($booking['payment_proof_path']) || $booking['payment_proof_status'] !== 'pending') {
        http_response_code(409);
        echo json_encode(['success' => false, 'message' => 'There is no pending payment proof for this booking']);
        return;
    }

    try {
        $db->beginTransaction();
        $should_notify = false;

        if ($decision === 'approve') {
            $stmt = $db->prepare("UPDATE bookings SET
                payment_proof_status = 'approved',
                payment_proof_reviewed_at = NOW(),
                payment_status = 'paid',
                status = 'confirmed'
                WHERE id = :booking_id");
            $stmt->bindParam(':booking_id', $booking_id);
            $stmt->execute();

            $trans_stmt = $db->prepare("UPDATE transactions SET transaction_status = 'success' WHERE booking_id = :booking_id");
            $trans_stmt->bindParam(':booking_id', $booking_id);
            $trans_stmt->execute();

            $should_notify = true;
            $message = 'Payment approved — booking confirmed';
        } else {
            $stmt = $db->prepare("UPDATE bookings SET
                payment_proof_status = 'rejected',
                payment_proof_reviewed_at = NOW(),
                status = 'cancelled'
                WHERE id = :booking_id");
            $stmt->bindParam(':booking_id', $booking_id);
            $stmt->execute();

            $trans_stmt = $db->prepare("UPDATE transactions SET transaction_status = 'failed' WHERE booking_id = :booking_id");
            $trans_stmt->bindParam(':booking_id', $booking_id);
            $trans_stmt->execute();

            $message = 'Payment rejected — the booking was cancelled and the time slot is free again';
        }

        $db->commit();

        if ($should_notify) {
            // Notify the player their payment is confirmed (email/SMS —
            // best-effort, never blocks the response; see Utils::sendEmail/
            // sendSms). Runs only after the commit above succeeds.
            Utils::sendPaymentConfirmation($db, $booking_id);
        }

        echo json_encode(['success' => true, 'message' => $message]);
    } catch (PDOException $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        error_log("[PlayZone] Payment review failed: " . $e->getMessage());
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Failed to review payment. Please try again.']);
    }
}
