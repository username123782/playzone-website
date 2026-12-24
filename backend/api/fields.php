<?php
/**
 * fields.php - football / padel fields
 *
 *   GET  fields.php                 list with filters, sorting, pagination
 *   GET  fields.php?id=N            one field with images, amenities, rating
 *   POST fields.php {action: create | edit | delete | delete_image}   (owner or admin)
 */
header("Content-Type: application/json");

require_once '../includes/cors.php';
applyCorsHeaders(['GET', 'POST', 'OPTIONS']);

require_once '../config/database.php';
require_once '../includes/session.php';
require_once '../includes/validation.php';

$database = new Database();
$db = $database->getConnection();

Session::checkSessionTimeout();

const FIELD_PAYMENT_METHODS = ['cash', 'card', 'visa', 'fawry', 'instapay', 'bank_transfer', 'wallet'];
const FIELD_SPORTS = ['football', 'padel'];

function jsonOut(array $payload, int $status = 200): void {
    http_response_code($status);
    echo json_encode($payload);
    exit;
}

/** http://host/<project>/backend/  - derived from the real script location, never hard-coded. */
function backendBaseUrl(): string {
    $scheme = playzone_is_https() ? 'https' : 'http';
    $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
    $dir = rtrim(str_replace('\\', '/', dirname(dirname($_SERVER['SCRIPT_NAME'] ?? '/backend/api/fields.php'))), '/');
    return $scheme . '://' . $host . $dir . '/';
}

/** Keep only a safe relative path inside uploads/field_images/ (or null). */
function cleanImagePath(string $path): ?string {
    $path = str_replace(backendBaseUrl(), '', $path);
    $path = ltrim(str_replace('\\', '/', $path), '/');
    if (strpos($path, '..') !== false || strpos($path, 'uploads/field_images/') !== 0) {
        return null;
    }
    return $path;
}

/** Attach images, amenities and rating to a list of field rows (3 queries total). */
function decorateFields(PDO $db, array $fields): array {
    if (!$fields) {
        return [];
    }
    $ids = array_map('intval', array_column($fields, 'id'));
    $in = implode(',', $ids);
    $base = backendBaseUrl();

    $images = [];
    foreach ($db->query("SELECT field_id, image_url FROM field_images WHERE field_id IN ($in) ORDER BY id DESC") as $r) {
        $images[$r['field_id']][] = preg_match('#^https?://#i', $r['image_url']) ? $r['image_url'] : $base . ltrim($r['image_url'], '/');
    }
    $amen = [];
    foreach ($db->query("SELECT fa.field_id, a.id, a.name, a.icon, a.description
                         FROM field_amenities fa JOIN amenities a ON a.id = fa.amenity_id
                         WHERE fa.field_id IN ($in)") as $r) {
        $fid = $r['field_id'];
        unset($r['field_id']);
        $amen[$fid][] = $r;
    }
    $rate = [];
    foreach ($db->query("SELECT field_id, AVG(rating) AS avg_rating, COUNT(*) AS cnt FROM reviews WHERE field_id IN ($in) GROUP BY field_id") as $r) {
        $rate[$r['field_id']] = $r;
    }

    foreach ($fields as &$f) {
        $id = $f['id'];
        $f['images'] = $images[$id] ?? [];
        $f['amenities'] = $amen[$id] ?? [];
        $f['average_rating'] = isset($rate[$id]) ? round((float) $rate[$id]['avg_rating'], 1) : 0;
        $f['review_count'] = isset($rate[$id]) ? (int) $rate[$id]['cnt'] : 0;
        $pm = json_decode((string) ($f['payment_methods'] ?? ''), true);
        $f['payment_methods'] = is_array($pm) && $pm ? $pm : ['cash'];
    }
    unset($f);
    return $fields;
}

/** Validate the payment-method list sent by the client. */
function cleanPaymentMethods($value): ?array {
    if (!is_array($value)) {
        return null;
    }
    $out = [];
    foreach ($value as $m) {
        $m = strtolower(trim((string) $m));
        if (in_array($m, FIELD_PAYMENT_METHODS, true) && !in_array($m, $out, true)) {
            $out[] = $m;
        }
    }
    return $out;
}

/* ===================================================================== GET */
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    header('Cache-Control: no-store, no-cache, must-revalidate');
    header('Pragma: no-cache');

    // ---- single field ----
    if (isset($_GET['id'])) {
        $stmt = $db->prepare("SELECT f.*, u.full_name AS owner_name FROM fields f JOIN users u ON f.owner_id = u.id WHERE f.id = :id");
        $stmt->execute([':id' => intval($_GET['id'])]);
        $field = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$field) {
            jsonOut(['success' => false, 'message' => 'Field not found'], 404);
        }
        $field = decorateFields($db, [$field])[0];
        jsonOut(['success' => true, 'data' => $field]);
    }

    // ---- list ----
    $where = ["f.is_available = 1"];
    $params = [];

    $search = trim((string) ($_GET['location'] ?? ($_GET['search'] ?? '')));
    if ($search !== '') {
        // (real prepared statements cannot reuse one named parameter, so three names)
        $where[] = "(f.location LIKE :q1 OR f.name LIKE :q2 OR f.address LIKE :q3)";
        $like = '%' . Validation::sanitizeInput($search) . '%';
        $params[':q1'] = $params[':q2'] = $params[':q3'] = $like;
    }
    if (isset($_GET['min_price']) && $_GET['min_price'] !== '') {
        $where[] = "f.price_per_hour >= :minp";
        $params[':minp'] = floatval($_GET['min_price']);
    }
    if (isset($_GET['max_price']) && $_GET['max_price'] !== '') {
        $where[] = "f.price_per_hour <= :maxp";
        $params[':maxp'] = floatval($_GET['max_price']);
    }
    $sport = strtolower((string) ($_GET['sport'] ?? ''));
    if (in_array($sport, FIELD_SPORTS, true)) {
        $where[] = "f.sport_type = :sport";
        $params[':sport'] = $sport;
    }
    if (!empty($_GET['capacity'])) {
        $where[] = "f.capacity = :cap";
        $params[':cap'] = Validation::sanitizeInput($_GET['capacity']);
    }
    // date filter: only fields that are open on that weekday (or have no schedule yet)
    $date = Validation::normalizeDate((string) ($_GET['date'] ?? ''));
    if ($date !== null) {
        $where[] = "(NOT EXISTS (SELECT 1 FROM field_availability fa WHERE fa.field_id = f.id)
                     OR EXISTS (SELECT 1 FROM field_availability fa WHERE fa.field_id = f.id AND fa.day_of_week = :dow AND fa.is_available = 1))";
        $params[':dow'] = (int) (new DateTime($date))->format('w');
    }
    $whereSql = implode(' AND ', $where);

    // sorting (whitelisted - never interpolate user input)
    $sortMap = [
        'name' => 'f.name', 'price_per_hour' => 'f.price_per_hour', 'created_at' => 'f.created_at',
        'rating' => 'COALESCE(r.avg_rating, 0)'
    ];
    $sortBy = $_GET['sort_by'] ?? 'name';
    $order = strtoupper($_GET['order'] ?? 'ASC') === 'DESC' ? 'DESC' : 'ASC';
    $orderSql = ($sortMap[$sortBy] ?? 'f.name') . " $order, f.id ASC";

    // featured=true: featured fields first, then the best-rated / newest ones to fill the row
    if (!empty($_GET['featured']) && !in_array(strtolower((string) $_GET['featured']), ['0', 'false'], true)) {
        $orderSql = "f.is_featured DESC, COALESCE(r.avg_rating, 0) DESC, f.created_at DESC, f.id ASC";
    }

    $limit = min(50, max(1, intval($_GET['limit'] ?? 10)));
    $page = max(1, intval($_GET['page'] ?? 1));
    $offset = ($page - 1) * $limit;

    $countStmt = $db->prepare("SELECT COUNT(*) FROM fields f WHERE $whereSql");
    $countStmt->execute($params);
    $total = (int) $countStmt->fetchColumn();

    $sql = "SELECT f.*, u.full_name AS owner_name
            FROM fields f
            JOIN users u ON f.owner_id = u.id
            LEFT JOIN (SELECT field_id, AVG(rating) AS avg_rating FROM reviews GROUP BY field_id) r ON r.field_id = f.id
            WHERE $whereSql
            ORDER BY $orderSql
            LIMIT :limit OFFSET :offset";
    $stmt = $db->prepare($sql);
    foreach ($params as $k => $v) {
        $stmt->bindValue($k, $v);
    }
    $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
    $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
    $stmt->execute();
    $fields = decorateFields($db, $stmt->fetchAll(PDO::FETCH_ASSOC));

    jsonOut([
        'success' => true,
        'data' => $fields,
        'pagination' => [
            'current_page' => $page,
            'total_pages' => (int) ceil($total / $limit),
            'total_items' => $total,
            'items_per_page' => $limit
        ]
    ]);
}

/* ==================================================================== POST */
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !Session::isLoggedIn()) {
    jsonOut(['success' => false, 'message' => 'Invalid request or not authenticated'], 401);
}

$data = json_decode(file_get_contents("php://input"), true);
if (!is_array($data)) {
    jsonOut(['success' => false, 'message' => 'Invalid JSON data'], 400);
}
$action = $data['action'] ?? 'create';
$user_id = Session::getUserId();
$isAdmin = Session::isAdmin();

/** Load a field and make sure the current user may change it. */
function ownedField(PDO $db, int $field_id, int $user_id, bool $isAdmin): array {
    if ($field_id <= 0) {
        jsonOut(['success' => false, 'message' => 'Invalid field id'], 400);
    }
    $stmt = $db->prepare("SELECT * FROM fields WHERE id = :id");
    $stmt->execute([':id' => $field_id]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        jsonOut(['success' => false, 'message' => 'Field not found'], 404);
    }
    if ((int) $row['owner_id'] !== $user_id && !$isAdmin) {
        jsonOut(['success' => false, 'message' => 'Access denied'], 403);
    }
    return $row;
}

if ($action === 'create') {
    if (!Session::isOwner() && !$isAdmin) {
        jsonOut(['success' => false, 'message' => 'Only owners can add fields'], 403);
    }
    if (getenv('PLAYZONE_REQUIRE_VERIFIED_OWNERS') === '1' && !$isAdmin) {
        $v = $db->prepare("SELECT verification_status FROM users WHERE id = :id");
        $v->execute([':id' => $user_id]);
        if ($v->fetchColumn() !== 'verified') {
            jsonOut(['success' => false, 'message' => 'Your owner account is waiting for verification by an administrator'], 403);
        }
    }

    $name = trim((string) ($data['name'] ?? ''));
    if ($name === '') {
        jsonOut(['success' => false, 'message' => 'Field name is required'], 400);
    }
    $price = $data['price_per_hour'] ?? 0;
    if (!Validation::validatePrice($price) || floatval($price) <= 0) {
        jsonOut(['success' => false, 'message' => 'Please enter a valid price per hour'], 400);
    }
    $sport = strtolower((string) ($data['sport_type'] ?? 'football'));
    if (!in_array($sport, FIELD_SPORTS, true)) {
        jsonOut(['success' => false, 'message' => 'Sport must be football or padel'], 400);
    }
    $methods = array_key_exists('payment_methods', $data) ? cleanPaymentMethods($data['payment_methods']) : ['cash'];
    if (!$methods) {
        jsonOut(['success' => false, 'message' => 'Select at least one valid payment method'], 400);
    }

    try {
        $stmt = $db->prepare("INSERT INTO fields (owner_id, name, description, location, address, sport_type, price_per_hour,
                              capacity, payment_methods, max_booking_hours, instapay_account, instapay_name, is_featured)
                              VALUES (:owner, :name, :descr, :loc, :addr, :sport, :price, :cap, :pm, :maxh, :ia, :iname, :feat)");
        $stmt->execute([
            ':owner' => $user_id,
            ':name' => Validation::sanitizeInput($name),
            ':descr' => Validation::sanitizeInput($data['description'] ?? ''),
            ':loc' => Validation::sanitizeInput($data['location'] ?? ''),
            ':addr' => Validation::sanitizeInput($data['address'] ?? ($data['location'] ?? '')),
            ':sport' => $sport,
            ':price' => floatval($price),
            ':cap' => isset($data['capacity']) ? Validation::sanitizeInput($data['capacity']) : null,
            ':pm' => json_encode($methods),
            ':maxh' => min(24, max(1, intval($data['max_booking_hours'] ?? 8))),
            ':ia' => isset($data['instapay_account']) ? Validation::sanitizeInput($data['instapay_account']) : null,
            ':iname' => isset($data['instapay_name']) ? Validation::sanitizeInput($data['instapay_name']) : null,
            ':feat' => ($isAdmin && !empty($data['is_featured'])) ? 1 : 0   // owners cannot feature themselves
        ]);
        $field_id = (int) $db->lastInsertId();

        // Default opening hours so the new field can be booked immediately (08:00-23:00 daily).
        $sched = $db->prepare("INSERT INTO field_availability (field_id, day_of_week, start_time, end_time, is_available) VALUES (:f, :d, '08:00:00', '23:00:00', 1)");
        for ($d = 0; $d <= 6; $d++) {
            $sched->execute([':f' => $field_id, ':d' => $d]);
        }

        // Optional amenity ids
        if (!empty($data['amenity_ids']) && is_array($data['amenity_ids'])) {
            $ins = $db->prepare("INSERT IGNORE INTO field_amenities (field_id, amenity_id) VALUES (:f, :a)");
            foreach ($data['amenity_ids'] as $aid) {
                if (intval($aid) > 0) { $ins->execute([':f' => $field_id, ':a' => intval($aid)]); }
            }
        }

        jsonOut(['success' => true, 'message' => 'Field created successfully', 'field_id' => $field_id, 'data' => ['id' => $field_id]], 201);
    } catch (PDOException $e) {
        error_log("[PlayZone] Field creation failed: " . $e->getMessage());
        jsonOut(['success' => false, 'message' => 'Failed to create field due to a server error'], 500);
    }
}

if ($action === 'edit') {
    $row = ownedField($db, intval($data['field_id'] ?? 0), $user_id, $isAdmin);
    $set = [];
    $p = [':id' => $row['id']];

    // Only the keys that were actually sent are changed (a partial edit never wipes other columns).
    foreach (['name' => 'name', 'description' => 'description', 'location' => 'location', 'address' => 'address',
              'capacity' => 'capacity', 'instapay_account' => 'instapay_account', 'instapay_name' => 'instapay_name'] as $key => $col) {
        if (array_key_exists($key, $data)) {
            if ($key === 'name' && trim((string) $data[$key]) === '') {
                jsonOut(['success' => false, 'message' => 'Field name cannot be empty'], 400);
            }
            $set[] = "$col = :$col";
            $p[":$col"] = Validation::sanitizeInput((string) $data[$key]);
        }
    }
    if (array_key_exists('price_per_hour', $data)) {
        if (!Validation::validatePrice($data['price_per_hour']) || floatval($data['price_per_hour']) <= 0) {
            jsonOut(['success' => false, 'message' => 'Please enter a valid price per hour'], 400);
        }
        $set[] = 'price_per_hour = :price'; $p[':price'] = floatval($data['price_per_hour']);
    }
    if (array_key_exists('sport_type', $data)) {
        $sp = strtolower((string) $data['sport_type']);
        if (!in_array($sp, FIELD_SPORTS, true)) {
            jsonOut(['success' => false, 'message' => 'Sport must be football or padel'], 400);
        }
        $set[] = 'sport_type = :sport'; $p[':sport'] = $sp;
    }
    if (array_key_exists('payment_methods', $data)) {
        $m = cleanPaymentMethods($data['payment_methods']);
        if (!$m) {
            jsonOut(['success' => false, 'message' => 'Select at least one valid payment method'], 400);
        }
        $set[] = 'payment_methods = :pm'; $p[':pm'] = json_encode($m);
    }
    if (array_key_exists('max_booking_hours', $data)) {
        $set[] = 'max_booking_hours = :maxh'; $p[':maxh'] = min(24, max(1, intval($data['max_booking_hours'])));
    }
    if (array_key_exists('is_available', $data)) {
        $set[] = 'is_available = :av'; $p[':av'] = $data['is_available'] ? 1 : 0;
    }
    if ($isAdmin && array_key_exists('is_featured', $data)) {
        $set[] = 'is_featured = :feat'; $p[':feat'] = $data['is_featured'] ? 1 : 0;
    }

    try {
        if (isset($data['new_images']) && is_array($data['new_images'])) {
            $ins = $db->prepare("INSERT INTO field_images (field_id, image_url) VALUES (:f, :u)");
            foreach ($data['new_images'] as $img) {
                $rel = cleanImagePath((string) $img);
                if ($rel !== null) { $ins->execute([':f' => $row['id'], ':u' => $rel]); }
            }
        }
        if (!$set && !isset($data['new_images'])) {
            jsonOut(['success' => false, 'message' => 'No changes specified'], 400);
        }
        if ($set) {
            $db->prepare('UPDATE fields SET ' . implode(', ', $set) . ' WHERE id = :id')->execute($p);
        }
        jsonOut(['success' => true, 'message' => 'Field updated successfully']);
    } catch (PDOException $e) {
        error_log("[PlayZone] Field update failed: " . $e->getMessage());
        jsonOut(['success' => false, 'message' => 'Failed to update field due to a server error'], 500);
    }
}

if ($action === 'delete_image') {
    $row = ownedField($db, intval($data['field_id'] ?? 0), $user_id, $isAdmin);
    $rel = cleanImagePath((string) ($data['image_url'] ?? ''));
    if ($rel === null) {
        jsonOut(['success' => false, 'message' => 'Invalid image'], 400);
    }
    $del = $db->prepare("DELETE FROM field_images WHERE field_id = :f AND image_url = :u");
    $del->execute([':f' => $row['id'], ':u' => $rel]);
    if ($del->rowCount() === 0) {
        jsonOut(['success' => false, 'message' => 'Image not found'], 404);
    }
    $file = dirname(__DIR__) . '/' . $rel;
    if (is_file($file)) { @unlink($file); }
    jsonOut(['success' => true, 'message' => 'Image removed successfully']);
}

if ($action === 'delete') {
    $row = ownedField($db, intval($data['field_id'] ?? 0), $user_id, $isAdmin);
    try {
        // Keep booking history: refuse while bookings are upcoming, hide if there are old ones.
        $q = $db->prepare("SELECT COUNT(*) AS total,
                COALESCE(SUM(status IN ('pending','confirmed') AND TIMESTAMP(booking_date, end_time) > :now), 0) AS upcoming
                FROM bookings WHERE field_id = :f");
        $q->execute([':now' => date('Y-m-d H:i:s'), ':f' => $row['id']]);
        $count = $q->fetch(PDO::FETCH_ASSOC);
        if ((int) $count['upcoming'] > 0) {
            jsonOut(['success' => false, 'message' => 'This field has upcoming bookings. Cancel them before deleting it.'], 409);
        }
        if ((int) $count['total'] > 0) {
            $db->prepare('UPDATE fields SET is_available = 0 WHERE id = :id')->execute([':id' => $row['id']]);
            jsonOut(['success' => true, 'message' => 'Field removed. Its booking history was kept.']);
        }
        $imgs = $db->prepare("SELECT image_url FROM field_images WHERE field_id = :f");
        $imgs->execute([':f' => $row['id']]);
        $files = $imgs->fetchAll(PDO::FETCH_COLUMN);
        $db->prepare('DELETE FROM fields WHERE id = :id')->execute([':id' => $row['id']]); // cascades to images, bookings, reviews
        foreach ($files as $f) {
            $rel = cleanImagePath((string) $f);
            if ($rel !== null && is_file(dirname(__DIR__) . '/' . $rel)) { @unlink(dirname(__DIR__) . '/' . $rel); }
        }
        jsonOut(['success' => true, 'message' => 'Field deleted successfully']);
    } catch (PDOException $e) {
        error_log("[PlayZone] Field delete failed: " . $e->getMessage());
        jsonOut(['success' => false, 'message' => 'Failed to delete field'], 500);
    }
}

jsonOut(['success' => false, 'message' => 'Invalid action'], 400);
