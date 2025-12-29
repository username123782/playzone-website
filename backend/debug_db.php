<?php
// backend/debug_db.php
// Run this file in your browser or CLI to test database insertions.

require_once 'config/database.php';

echo "<pre>";
echo "Starting Database Debug...\n";

$database = new Database();
$db = $database->getConnection();

if (!$db) {
    die("❌ Connection failed.\n");
}
echo "✅ Connection successful.\n\n";

// 1. Test User Insertion
echo "1. Testing User Insertion...\n";
$test_email = 'debug_test_' . time() . '@example.com';
$password_hash = password_hash('password', PASSWORD_DEFAULT);
try {
    // Intentionally using minimal fields to test defaults
    // Schema required: email, password_hash, full_name. 
    // Defaults: role='player', is_active=1.
    $stmt = $db->prepare("INSERT INTO users (email, password_hash, full_name) VALUES (:email, :pass, :name)");
    $name = 'Debug User';
    $stmt->bindParam(':email', $test_email);
    $stmt->bindParam(':pass', $password_hash);
    $stmt->bindParam(':name', $name);
    
    $stmt->execute();
    $user_id = $db->lastInsertId();
    echo "✅ User inserted successfully. ID: $user_id\n";
} catch (PDOException $e) {
    echo "❌ User insertion failed: " . $e->getMessage() . "\n";
    $user_id = null;
}
echo "\n";

// 2. Test Field Insertion (if user created)
if ($user_id) {
    echo "2. Testing Field Insertion...\n";
    try {
        // Schema required: owner_id, name.
        // Defaults: price_per_hour=0.00, is_featured=0, is_available=1.
        $stmt = $db->prepare("INSERT INTO fields (owner_id, name, price_per_hour) VALUES (:oid, :name, :price)");
        $fname = 'Debug Field';
        $price = 50.00;
        $stmt->bindParam(':oid', $user_id);
        $stmt->bindParam(':name', $fname);
        $stmt->bindParam(':price', $price);
        
        $stmt->execute();
        $field_id = $db->lastInsertId();
        echo "✅ Field inserted successfully. ID: $field_id\n";
    } catch (PDOException $e) {
        echo "❌ Field insertion failed: " . $e->getMessage() . "\n";
        $field_id = null;
    }
} else {
    echo "Skipping field test (no user).\n";
    $field_id = null;
}
echo "\n";

// 3. Test Booking Insertion (if field created)
if ($user_id && $field_id) {
    echo "3. Testing Booking Insertion...\n";
    try {
        // Schema required: field_id, player_id, owner_id, booking_date, start_time, end_time.
        // Defaults: duration_hours=1, total_price=0.00, status='pending', payment_status='unpaid'.
        
        $stmt = $db->prepare("INSERT INTO bookings (field_id, player_id, owner_id, booking_date, start_time, end_time) VALUES (:fid, :pid, :oid, :date, :start, :end)");
        $date = date('Y-m-d');
        $start = '10:00:00';
        $end = '11:00:00';
        
        $stmt->bindParam(':fid', $field_id);
        $stmt->bindParam(':pid', $user_id); // Player is same as owner for debug
        $stmt->bindParam(':oid', $user_id);
        $stmt->bindParam(':date', $date);
        $stmt->bindParam(':start', $start);
        $stmt->bindParam(':end', $end);
        
        $stmt->execute();
        $booking_id = $db->lastInsertId();
        echo "✅ Booking inserted successfully. ID: $booking_id\n";
    } catch (PDOException $e) {
        echo "❌ Booking insertion failed: " . $e->getMessage() . "\n";
    }
} else {
    echo "Skipping booking test.\n";
}

echo "\nDebug Complete.\n";
echo "</pre>";
?>
