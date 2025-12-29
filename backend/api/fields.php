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
require_once '../includes/validation.php';

$database = new Database();
$db = $database->getConnection();

$response = array();

// Check session timeout
Session::checkSessionTimeout();

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    // Get fields with filters
    $location = isset($_GET['location']) ? Validation::sanitizeInput($_GET['location']) : null;
    $min_price = isset($_GET['min_price']) ? floatval($_GET['min_price']) : null;
    $max_price = isset($_GET['max_price']) ? floatval($_GET['max_price']) : null;
    $date = isset($_GET['date']) ? Validation::sanitizeInput($_GET['date']) : null;
    $featured = isset($_GET['featured']) ? boolval($_GET['featured']) : null;
    $limit = isset($_GET['limit']) ? intval($_GET['limit']) : 10;
    $page = isset($_GET['page']) ? intval($_GET['page']) : 1;
    $offset = ($page - 1) * $limit;
    
    if (isset($_GET['id'])) {
        $field_id = intval($_GET['id']);
        $query = "SELECT f.*, u.full_name as owner_name 
                  FROM fields f 
                  JOIN users u ON f.owner_id = u.id 
                  WHERE f.id = :id";
        $stmt = $db->prepare($query);
        $stmt->bindParam(':id', $field_id);
        $stmt->execute();
        $field = $stmt->fetch(PDO::FETCH_ASSOC);
        
        if ($field) {
            // Get images for this field
            $img_query = "SELECT image_url FROM field_images WHERE field_id = :field_id ORDER BY id DESC";
            $img_stmt = $db->prepare($img_query);
            $img_stmt->bindParam(':field_id', $field_id);
            $img_stmt->execute();
            $images = $img_stmt->fetchAll(PDO::FETCH_COLUMN, 0);
            
            // Format image URLs
            $protocol = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
            $host = $_SERVER['HTTP_HOST'];
            $baseUrl = $protocol . '://' . $host . '/playzone/backend/';
            
            $field['images'] = array_map(function($img) use ($baseUrl) {
                if (preg_match('#^https?://#i', $img)) return $img;
                return $baseUrl . ltrim($img, '/');
            }, $images);
            
            $response['success'] = true;
            $response['data'] = $field;
        } else {
            $response['success'] = false;
            $response['message'] = "Field not found";
        }
        echo json_encode($response);
        exit;
    }

    $query = "SELECT f.*, u.full_name as owner_name 
              FROM fields f 
              JOIN users u ON f.owner_id = u.id 
              WHERE f.is_available = 1";
    
    $params = array();
    
    if ($location) {
        $query .= " AND f.location LIKE :location";
        $params[':location'] = "%$location%";
    }
    
    if ($min_price !== null) {
        $query .= " AND f.price_per_hour >= :min_price";
        $params[':min_price'] = $min_price;
    }
    
    if ($max_price !== null) {
        $query .= " AND f.price_per_hour <= :max_price";
        $params[':max_price'] = $max_price;
    }
    
    if ($featured !== null) {
        $query .= " AND f.is_featured = :featured";
        $params[':featured'] = $featured;
    }
    
    // Sorting
    $sort_by = isset($_GET['sort_by']) ? $_GET['sort_by'] : 'name';
    $order = isset($_GET['order']) ? strtoupper($_GET['order']) : 'ASC';
    $allowed_sort = ['name', 'price_per_hour', 'rating', 'created_at'];
    $allowed_order = ['ASC', 'DESC'];
    
    if (in_array($sort_by, $allowed_sort) && in_array($order, $allowed_order)) {
        $query .= " ORDER BY $sort_by $order";
    }
    
    // Pagination
    $count_query = "SELECT COUNT(*) as total FROM fields f WHERE f.is_available = 1";
    if ($location) {
        $count_query .= " AND f.location LIKE '%$location%'";
    }
    
    $count_stmt = $db->prepare($count_query);
    $count_stmt->execute();
    $total_rows = $count_stmt->fetch(PDO::FETCH_ASSOC)['total'];
    $total_pages = ceil($total_rows / $limit);
    
    $query .= " LIMIT :limit OFFSET :offset";
    $params[':limit'] = $limit;
    $params[':offset'] = $offset;
    
    $stmt = $db->prepare($query);
    
    foreach ($params as $key => $value) {
        if (is_int($value)) {
            $stmt->bindValue($key, $value, PDO::PARAM_INT);
        } else {
            $stmt->bindValue($key, $value);
        }
    }
    
    $stmt->execute();
    $fields = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    // Get images for each field
    foreach ($fields as &$field) {
        $img_query = "SELECT image_url FROM field_images WHERE field_id = :field_id ORDER BY id DESC";
        $img_stmt = $db->prepare($img_query);
        $img_stmt->bindParam(':field_id', $field['id']);
        $img_stmt->execute();
        $images = $img_stmt->fetchAll(PDO::FETCH_COLUMN, 0);

        // Simple, robust URL construction for XAMPP
        // We know the structure is /playzone/backend/
        $protocol = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
        $host = $_SERVER['HTTP_HOST'];
        
        // Define the fixed backend base URL
        $baseUrl = $protocol . '://' . $host . '/playzone/backend/';

        $field['images'] = array_map(function($img) use ($baseUrl) {
            if (preg_match('#^https?://#i', $img)) return $img;
            
            // Clean the path (remove leading slash or 'uploads/' duplication)
            $cleanImg = ltrim($img, '/');
            
            // If stored path already has uploads/, just append to base
            // DB has: uploads/field_images/2_...
            // Result: http://localhost/playzone/backend/uploads/field_images/2_...
            return $baseUrl . $cleanImg;
        }, $images);
    }
    
    $response['success'] = true;
    $response['data'] = $fields;
    $response['pagination'] = [
        'current_page' => $page,
        'total_pages' => $total_pages,
        'total_items' => $total_rows,
        'items_per_page' => $limit
    ];
    
} elseif ($_SERVER['REQUEST_METHOD'] === 'POST' && Session::isLoggedIn()) {
    // Allow owners/admins to create, edit, or delete fields via action in JSON
    $data = json_decode(file_get_contents("php://input"), true);

    $action = isset($data['action']) ? $data['action'] : 'create';
    $owner_id = Session::getUserId();

    if ($action === 'create') {
        if (!Session::isOwner() && !Session::isAdmin()) {
            $response['success'] = false;
            $response['message'] = "Only owners can add fields";
            echo json_encode($response);
            exit;
        }

        $name = Validation::sanitizeInput($data['name']);
        $description = Validation::sanitizeInput($data['description']);
        $location = Validation::sanitizeInput($data['location']);
        $address = Validation::sanitizeInput($data['address']);
        $price_per_hour = floatval($data['price_per_hour']);
        $capacity = Validation::sanitizeInput($data['capacity']);
        $amenities = isset($data['amenities']) ? json_encode($data['amenities']) : null;
        $is_featured = isset($data['is_featured']) ? boolval($data['is_featured']) : false;

        if (!Validation::validatePrice($price_per_hour)) {
            $response['success'] = false;
            $response['message'] = "Invalid price";
            echo json_encode($response);
            exit;
        }

        $query = "INSERT INTO fields (owner_id, name, description, location, address, 
                  price_per_hour, capacity, amenities, is_featured) 
                  VALUES (:owner_id, :name, :description, :location, :address, 
                  :price_per_hour, :capacity, :amenities, :is_featured)";

        $stmt = $db->prepare($query);
        $stmt->bindParam(':owner_id', $owner_id);
        $stmt->bindParam(':name', $name);
        $stmt->bindParam(':description', $description);
        $stmt->bindParam(':location', $location);
        $stmt->bindParam(':address', $address);
        $stmt->bindParam(':price_per_hour', $price_per_hour);
        $stmt->bindParam(':capacity', $capacity);
        $stmt->bindParam(':amenities', $amenities);
        $stmt->bindParam(':is_featured', $is_featured, PDO::PARAM_BOOL);

        if ($stmt->execute()) {
            $field_id = $db->lastInsertId();
            $response['success'] = true;
            $response['message'] = "Field created successfully";
            $response['field_id'] = $field_id;
        } else {
            $response['success'] = false;
            $response['message'] = "Failed to create field";
        }

    } elseif ($action === 'edit') {
        // Edit an existing field - only owner or admin
        $field_id = isset($data['field_id']) ? intval($data['field_id']) : 0;
        if ($field_id <= 0) {
            $response['success'] = false;
            $response['message'] = 'Invalid field id';
            echo json_encode($response);
            exit;
        }

        // Verify ownership
        $check = $db->prepare("SELECT owner_id FROM fields WHERE id = :id");
        $check->bindParam(':id', $field_id);
        $check->execute();
        $row = $check->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            $response['success'] = false;
            $response['message'] = 'Field not found';
            echo json_encode($response);
            exit;
        }
        if ($row['owner_id'] != $owner_id && !Session::isAdmin()) {
            $response['success'] = false;
            $response['message'] = 'Access denied';
            echo json_encode($response);
            exit;
        }

        $name = Validation::sanitizeInput($data['name'] ?? $row['name']);
        $description = Validation::sanitizeInput($data['description'] ?? '');
        $location = Validation::sanitizeInput($data['location'] ?? '');
        $address = Validation::sanitizeInput($data['address'] ?? '');
        $price_per_hour = isset($data['price_per_hour']) ? floatval($data['price_per_hour']) : null;
        $capacity = Validation::sanitizeInput($data['capacity'] ?? null);
        $amenities = isset($data['amenities']) ? json_encode($data['amenities']) : null;
        $is_featured = isset($data['is_featured']) ? boolval($data['is_featured']) : null;

        $update_parts = [];
        $update_params = [':id' => $field_id];
        if ($name !== null) { $update_parts[] = 'name = :name'; $update_params[':name'] = $name; }
        if ($description !== null) { $update_parts[] = 'description = :description'; $update_params[':description'] = $description; }
        if ($location !== null) { $update_parts[] = 'location = :location'; $update_params[':location'] = $location; }
        if ($address !== null) { $update_parts[] = 'address = :address'; $update_params[':address'] = $address; }
        if ($price_per_hour !== null) { 
            if (!Validation::validatePrice($price_per_hour)) {
                $response['success'] = false;
                $response['message'] = 'Invalid price';
                echo json_encode($response);
                exit;
            }
            $update_parts[] = 'price_per_hour = :price_per_hour'; $update_params[':price_per_hour'] = $price_per_hour;
        }
        if ($capacity !== null) { $update_parts[] = 'capacity = :capacity'; $update_params[':capacity'] = $capacity; }
        if ($amenities !== null) { $update_parts[] = 'amenities = :amenities'; $update_params[':amenities'] = $amenities; }
        if ($is_featured !== null) { $update_parts[] = 'is_featured = :is_featured'; $update_params[':is_featured'] = $is_featured; }
        
        // Handle new images if provided in update
        if (isset($data['new_images']) && is_array($data['new_images'])) {
            $img_insert = $db->prepare("INSERT INTO field_images (field_id, image_url) VALUES (:field_id, :image_url)");
            foreach ($data['new_images'] as $img_path) {
                // Ensure we only save the relative path if full URL is passed
                $rel_path = str_replace($baseUrl, '', $img_path);
                // Clean up path if it still has protocol (just in case)
                if (preg_match('#^https?://#', $rel_path)) {
                    // This case shouldn't happen if frontend sends relative, but being safe
                    // Try to extract from uploads/ if present
                    if (strpos($rel_path, 'uploads/') !== false) {
                        $rel_path = substr($rel_path, strpos($rel_path, 'uploads/'));
                    }
                }
                
                $img_insert->bindValue(':field_id', $field_id);
                $img_insert->bindValue(':image_url', $rel_path);
                $img_insert->execute();
            }
        }

        if (count($update_parts) === 0) {
            $response['success'] = false;
            $response['message'] = 'No changes specified';
            echo json_encode($response);
            exit;
        }

        $update_query = 'UPDATE fields SET ' . implode(', ', $update_parts) . ' WHERE id = :id';
        $update_stmt = $db->prepare($update_query);
        foreach ($update_params as $k => $v) {
            if ($k === ':is_featured') {
                $update_stmt->bindValue($k, $v, PDO::PARAM_BOOL);
            } else {
                $update_stmt->bindValue($k, $v);
            }
        }

        if ($update_stmt->execute()) {
            $response['success'] = true;
            $response['message'] = 'Field updated successfully';
        } else {
            $response['success'] = false;
            $response['message'] = 'Failed to update field';
        }

    } elseif ($action === 'delete_image') {
        if (!isset($data['field_id']) || !isset($data['image_url'])) {
            $response['success'] = false;
            $response['message'] = 'Missing required parameters';
            echo json_encode($response);
            exit;
        }

        $field_id = intval($data['field_id']);
        $image_url = $data['image_url'];

        // Validate ownership
        $user_id = Session::getUserId();
        $check_stmt = $db->prepare("SELECT id FROM fields WHERE id = :id AND owner_id = :owner_id");
        $check_stmt->execute([':id' => $field_id, ':owner_id' => $user_id]);
        
        if ($check_stmt->rowCount() === 0) {
            $response['success'] = false;
            $response['message'] = 'Field not found or access denied';
            echo json_encode($response);
            exit;
        }

        // Remove from database
        // Need to extract path relative to backend root
        $protocol = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
        $host = $_SERVER['HTTP_HOST'];
        $baseUrl = $protocol . '://' . $host . '/playzone/backend/';
        $rel_path = str_replace($baseUrl, '', $image_url);

        $del_stmt = $db->prepare("DELETE FROM field_images WHERE field_id = :field_id AND image_url = :image_url");
        $del_stmt->execute([':field_id' => $field_id, ':image_url' => $rel_path]);

        if ($del_stmt->rowCount() > 0) {
            // Optionally delete the file too
            $full_path = '../' . $rel_path;
            if (file_exists($full_path)) {
                unlink($full_path);
            }
            $response['success'] = true;
            $response['message'] = 'Image removed successfully';
        } else {
            $response['success'] = false;
            $response['message'] = 'Image not found in database: ' . $rel_path;
        }
        echo json_encode($response);
        exit;
    } elseif ($action === 'delete') {
        // Delete a field - only owner or admin
        $field_id = isset($data['field_id']) ? intval($data['field_id']) : 0;
        if ($field_id <= 0) {
            $response['success'] = false;
            $response['message'] = 'Invalid field id';
            echo json_encode($response);
            exit;
        }

        $check = $db->prepare("SELECT owner_id FROM fields WHERE id = :id");
        $check->bindParam(':id', $field_id);
        $check->execute();
        $row = $check->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            $response['success'] = false;
            $response['message'] = 'Field not found';
            echo json_encode($response);
            exit;
        }
        if ($row['owner_id'] != $owner_id && !Session::isAdmin()) {
            $response['success'] = false;
            $response['message'] = 'Access denied';
            echo json_encode($response);
            exit;
        }

        // Delete the field; FK ON DELETE CASCADE removes images/bookings
        $del = $db->prepare('DELETE FROM fields WHERE id = :id');
        $del->bindParam(':id', $field_id);
        if ($del->execute()) {
            $response['success'] = true;
            $response['message'] = 'Field deleted successfully';
        } else {
            $response['success'] = false;
            $response['message'] = 'Failed to delete field';
        }
    } else {
        $response['success'] = false;
        $response['message'] = 'Invalid action';
    }
} else {
    $response['success'] = false;
    $response['message'] = "Invalid request or not authenticated";
}

echo json_encode($response);
?>