# PlayZone - Football Field Booking System

A full-stack web application for booking football fields online. Built with PHP backend, MySQL database, and vanilla JavaScript frontend.

## Project Structure

```
playzone/
├── backend/               # PHP API backend
│   ├── api/              # REST API endpoints
│   │   ├── auth.php      # Authentication (register/login/logout)
│   │   ├── fields.php    # Field listing and creation
│   │   ├── bookings.php  # Booking management
│   │   ├── dashboard.php # User dashboard stats
│   │   └── upload.php    # Photo upload handler
│   ├── config/           # Configuration
│   │   └── database.php  # Database connection
│   ├── includes/         # Shared classes
│   │   ├── session.php   # Session management
│   │   └── validation.php # Input validation
│   ├── database/         # Database files
│   │   └── schema.sql    # Database schema
│   ├── uploads/          # Uploaded files (field images)
│   ├── test.php          # DB connection test
│   ├── setup_db.php      # Database setup script
│   ├── create_user.php   # User creation utility
│   └── .htaccess         # CORS headers
├── frontend/             # Web interface
│   ├── index.html        # Main page
│   ├── script.js         # JavaScript logic
│   ├── styles.css        # Styling
│   └── assets/           # Images, icons, etc.
└── database/             # Database documentation
    └── README.md         # Database setup guide
```

## Quick Start

### Prerequisites
- **XAMPP** (or WAMP/LAMP with Apache + MySQL + PHP 7.4+)
- **Web Browser** (Chrome, Firefox, Edge, Safari)

### Installation

1. **Download/Clone Project**
   - Place project in Apache docroot: `C:\xampp\htdocs\playzone`

2. **Start XAMPP**
   - Open XAMPP Control Panel
   - Click **Start** for Apache and MySQL

3. **Setup Database**
   - Open http://localhost/phpmyadmin
   - Click **Import** tab
   - Choose: `backend/database/schema.sql`
   - Click **Go**

4. **Create Test Users**
   - Open these URLs in your browser to create users:
   ```
   http://localhost/playzone/backend/create_user.php?email=admin@example.com&password=ChangeMe123&full_name=Admin&role=admin
   http://localhost/playzone/backend/create_user.php?email=owner@example.com&password=OwnerPass123&full_name=Owner&role=owner
   http://localhost/playzone/backend/create_user.php?email=player@example.com&password=PlayerPass123&full_name=Player&role=player
   ```

5. **Test Backend Connection**
   - Open: http://localhost/playzone/backend/test.php
   - Expected: "Database connection successful!"

6. **Open Frontend**
   - Open: http://localhost/playzone/frontend/index.html
   - Try **Register** or **Login** with created users

### Database Setup

See [database/README.md](database/README.md) for detailed database setup instructions.

## Key Features

- **User Management**: Register as player or field owner
- **Field Listing**: Browse available fields with filters (location, price, date)
- **Booking System**: Reserve fields by date and time
- **Photo Upload**: Owners can upload field photos
- **Dashboard**: View stats, bookings, and manage fields
- **Session Management**: Secure login and authentication
- **Responsive Design**: Works on desktop and mobile

## API Endpoints

### Authentication
- `POST /api/auth.php` - Register, login, logout, check session

### Fields
- `GET /api/fields.php` - List fields with filters and pagination
- `POST /api/fields.php` - Create new field (owner only)

### Bookings
- `GET /api/bookings.php` - Get user's bookings
- `POST /api/bookings.php` - Create booking

### Dashboard
- `GET /api/dashboard.php` - Get dashboard stats

### Upload
- `POST /api/upload.php` - Upload field photos (owner only)

## Configuration

### Database Credentials
Edit `backend/config/database.php`:
```php
private $host = "localhost";
private $db_name = "playzone_db";
private $username = "root";      // XAMPP default
private $password = "";          // XAMPP default (empty)
```

### API Base URL
If your backend URL is different, edit `frontend/index.html`:
```html
<script>
    window.API_BASE_URL = 'http://localhost/playzone/backend/api';
</script>
```

## Testing

### Test API Endpoints with cURL

**Register User:**
```bash
curl -X POST http://localhost/playzone/backend/api/auth.php \
  -H "Content-Type: application/json" \
  -d '{"action":"register","email":"test@example.com","password":"Test123","full_name":"Test User","role":"player"}'
```

**Login:**
```bash
curl -c cookies.txt -X POST http://localhost/playzone/backend/api/auth.php \
  -H "Content-Type: application/json" \
  -d '{"action":"login","email":"test@example.com","password":"Test123"}'
```

**Check Session:**
```bash
curl -b cookies.txt "http://localhost/playzone/backend/api/auth.php?action=check_session"
```

### Test via Postman
Import collection: `backend/playzone_postman_collection.json`

## Troubleshooting

### 404 Error on Backend
- Ensure project is in `C:\xampp\htdocs\playzone`
- Verify Apache is running
- Check `frontend/index.html` has correct `API_BASE_URL`

### "Database connection failed"
- Ensure MySQL is running in XAMPP
- Verify database `playzone_db` is created
- Check credentials in `backend/config/database.php`

### Login/Register Not Working
- Open DevTools → Network tab → check request URL and response
- Ensure backend is reachable: http://localhost/playzone/backend/test.php
- Check browser console for CORS or fetch errors

### Photos Not Uploading
- Ensure `backend/uploads/field_images/` directory exists
- Check folder permissions (should be writable)
- Verify file size is under 5MB

## Security Notes

- **After testing, delete** `backend/create_user.php`
- **Use HTTPS in production** (change API URLs from `http://` to `https://`)
- **Hash passwords** before storage (already implemented with `password_hash()`)
- **Validate all inputs** (implemented with `Validation` class)
- **Set strong database password** before deploying to production

## Tech Stack

- **Frontend**: HTML5, CSS3, Vanilla JavaScript (ES6+)
- **Backend**: PHP 8.2
- **Database**: MySQL 8.0
- **Server**: Apache 2.4
- **Session**: PHP native sessions

## Future Enhancements

- Payment integration (Stripe/PayPal)
- Email notifications
- User reviews and ratings
- Advanced field search and filters
- Mobile app (React Native)
- Real-time notifications (WebSocket)

## License

Your License Here

## Support

For issues or questions, please check:
1. `database/README.md` for database setup help
2. Browser DevTools Console for error messages
3. Server error logs in XAMPP

---

**Last Updated**: December 24, 2025
