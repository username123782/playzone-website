# PlayZone Database Setup

This folder contains instructions and references for setting up the PlayZone database.

## Quick Start

### Option 1: Using phpMyAdmin (GUI - Easiest)
1. Open http://localhost/phpmyadmin
2. Click **Import** tab
3. Choose file: `../backend/database/schema.sql`
4. Click **Go** to import

### Option 2: Using MySQL CLI
```bash
mysql -u root -p < ../backend/database/schema.sql
# Press Enter when prompted for password (XAMPP default is empty)
```

### Option 3: Using PHP Setup Script
1. Open in browser: http://localhost/playzone/backend/setup_db.php
2. Expected output: "Database schema created/updated successfully."

## Database Schema

The schema is located at: `../backend/database/schema.sql`

It creates the following tables:
- **users** - Player, owner, and admin accounts
- **fields** - Football field information
- **field_images** - Photos for each field
- **bookings** - Reservations and bookings

## Create Test Users

After importing the schema, create test users:

```
http://localhost/playzone/backend/create_user.php?email=admin@example.com&password=ChangeMe123&full_name=Admin&role=admin
http://localhost/playzone/backend/create_user.php?email=owner@example.com&password=OwnerPass123&full_name=John Owner&role=owner
http://localhost/playzone/backend/create_user.php?email=player@example.com&password=PlayerPass123&full_name=Jane Player&role=player
```

## Troubleshooting

**"Database connection failed"**
- Ensure MySQL is running in XAMPP
- Check `backend/config/database.php` credentials (default: root / empty password)

**"Access denied for user 'root'@'localhost'"**
- Verify MySQL is running
- Check if password is set (XAMPP default is empty)

**"Unknown database 'playzone_db'"**
- Import the schema using one of the methods above

## Database Credentials (XAMPP Default)
- **Host**: localhost
- **Username**: root
- **Password**: (empty)
- **Database**: playzone_db

## Notes
- Do NOT use sample data files; use the schema.sql only
- After testing, delete `backend/create_user.php` for security
- The schema uses InnoDB engine with proper foreign key constraints
