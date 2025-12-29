<?php
// backend/setup_db.php
// Run this file to reset the database completely.

echo "<pre>";
echo "Starting Database Setup...\n";

// Configuration (matches config/database.php but independent for setup)
$host = "localhost";
$username = "root";
$password = "";

try {
    // 1. Connect to MySQL server (no database selected yet)
    $pdo = new PDO("mysql:host=$host", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    echo "✅ Connected to MySQL server.\n";

    // 2. Load the SQL file
    $sqlFile = __DIR__ . '/database/schema.sql';
    if (!file_exists($sqlFile)) {
        die("❌ Error: Schema file not found at $sqlFile\n");
    }
    
    $sql = file_get_contents($sqlFile);
    if (empty($sql)) {
        die("❌ Error: Schema file is empty.\n");
    }

    // 3. Execute the SQL (DROP, CREATE, INSERTs)
    // PDO::exec can handle multiple statements if supported by the driver, which is standard for MySQL.
    $pdo->exec($sql);
    
    echo "✅ Database 'playzone_db' created/reset successfully.\n";
    echo "✅ Tables created.\n";
    echo "✅ Sample data inserted.\n\n";
    
    echo "--------------------------------------------------\n";
    echo "       SETUP COMPLETE successfully!       \n";
    echo "--------------------------------------------------\n\n";
    
    echo "You can now login with:\n";
    echo "  Email:    admin@example.com\n";
    echo "  Password: ChangeMe123\n";
    
} catch (PDOException $e) {
    echo "❌ Database Error: " . $e->getMessage() . "\n";
    echo "Stack trace:\n" . $e->getTraceAsString();
}

echo "</pre>";
?>