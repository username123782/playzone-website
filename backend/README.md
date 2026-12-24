# PlayZone - Backend (PHP + MySQL)

Plain PHP 8 (PDO, no framework) + MySQL/MariaDB. Every endpoint speaks JSON and uses a
session cookie for login. The frontend in `../frontend` already talks to it.

## 1. Install (XAMPP, Windows / Mac)
1. Copy the whole **playzone** folder into `C:\xampp\htdocs\` (so you have `htdocs\playzone\backend` and `htdocs\playzone\frontend`).
2. Start **Apache** and **MySQL** in the XAMPP control panel.
3. Open **http://localhost/phpmyadmin** -> *Import* -> choose `backend/database/schema.sql` -> *Go*.
   (This creates the database `playzone_db`, all tables and the amenities list. There is **no demo data or seeded admin password**. **It deletes an existing `playzone_db` first**, so use it only for a first install or a full reset.)
   *Already have the old database with data?* import `backend/database/upgrade_existing_database.sql` instead - it only adds what is new.
4. Create an administrator account as described in the **Admin account** section below.
5. Open **http://localhost/playzone/frontend/index.html**.

Default connection: host `localhost`, user `root`, empty password, database `playzone_db`.
Change it with environment variables (no code edit): `PLAYZONE_DB_HOST`, `PLAYZONE_DB_NAME`, `PLAYZONE_DB_USER`, `PLAYZONE_DB_PASS`.

### From a phone on the same Wi-Fi
Open `http://<your-computer-IP>/playzone/frontend/index.html` (find the IP with `ipconfig`). Allow Apache through the Windows firewall (Private networks).

## Admin account
Admin accounts cannot be created from the website. After importing the schema, create your own administrator account using the command-line script below. No admin password or password hash is stored in the repository. Nobody can register as admin.

In a terminal, from the `playzone` folder:

```
C:\xampp\php\php.exe backend\database\set_admin.php your@email.com YourNewPassword123
```
(Mac/Linux: `php backend/database/set_admin.php your@email.com YourNewPassword123`.) Password: at least 8 characters. Running it again later replaces the admin's e-mail/password and unlocks the account.
Players and owners: click **Register** on the website (owners must upload an ID and a contract; the admin then verifies them in the Users tab).

## 2. Folder layout
```
backend/
  api/         one file per resource (auth, fields, bookings, reviews, availability, dashboard, admin, upload, stats)
  config/      database.php (connection + timezone)
  includes/    session.php, cors.php, validation.php, mailer.php, utils.php
  database/    schema.sql, upgrade_existing_database.sql, set_admin.php, ERD.png
  uploads/     PUBLIC field photos only
  private/     NOT web-accessible: owner ID documents, Instapay screenshots, session files
  logs/        error log and outbox.log (e-mails that could not be sent)
```

## 3. API reference
All paths are `backend/api/<file>`. `*` = login required. Bodies are JSON unless noted (multipart = form data).

| Endpoint | What it does |
|----------|--------------|
| `POST auth.php {action:"register", full_name, email, password, role: player/owner}` (multipart for owners: `verification_id`, `verification_contract`) | Create an account. Owners must attach an ID (JPG/PNG/PDF) and a contract; they start as *pending* until an admin verifies them. |
| `POST auth.php {action:"login", email, password, remember}` | Log in. `remember:true` keeps the login for 30 days. 5 wrong tries per e-mail (or 30 per IP) block logins for 15 minutes. |
| `POST auth.php {action:"logout"}` / `GET auth.php?action=check_session` | End / read the current session (returns name, role, phone). |
| `POST auth.php {action:"forgot_password", email}` | E-mails a one-hour, single-use reset link. Always answers the same way (does not reveal if the e-mail exists). |
| `POST auth.php {action:"reset_password", token, password}` | Sets the new password from the link. |
| `GET fields.php` | List. Filters: `location`, `min_price`, `max_price`, `sport` (football/padel), `capacity`, `date`, `featured=true`; `sort_by` (name, price_per_hour, rating, created_at) + `order`; `page`, `limit`. |
| `GET fields.php?id=N` | One field with photos, amenities, rating, payment methods and Instapay merchant details. |
| `POST fields.php {action:"create"/"edit"/"delete"/"delete_image", ...}` * owner/admin | Manage fields: name, location, price_per_hour, sport_type, capacity, payment_methods, max_booking_hours, instapay_account, instapay_name, description. A new field gets default opening hours 08:00-23:00. |
| `GET availability.php?field_id=N` / `POST availability.php` * owner | Read / save the weekly opening hours. |
| `GET bookings.php?action=get_availability&field_id=N&date=YYYY-MM-DD` | Booked time slots for a day. |
| `POST bookings.php` (multipart: field_id, booking_date, start_time, duration_hours, payment_method, `payment_screenshot` for Instapay) * | Create a booking (rules below). |
| `GET bookings.php` * | Player: own bookings. Owner: bookings of own fields. |
| `PUT bookings.php {action:"cancel", booking_id}` * | Player or owner cancels. |
| `PUT bookings.php {action:"review_payment", booking_id, decision:"approve"/"reject"}` * owner/admin | Approve -> booking confirmed + paid. Reject -> booking cancelled and the slot is free again. |
| `GET bookings.php?action=proof&id=N` * | The Instapay screenshot (player, field owner or admin only). |
| `GET/POST reviews.php` | List reviews / add one (players who booked that field, one review per field). |
| `GET dashboard.php` * | Statistics for the owner / player dashboard. |
| `GET admin.php?resource=stats / users / bookings / pending_payments / verification_file` * admin | Admin panel data. `PUT admin.php?action=set_user_active` and `action=set_verification` change users. |
| `GET stats.php` | Public field counts as XML (used by the About page). |
| `POST auth.php {action:"update_profile", full_name, phone}` * | Edit own name and mobile number. |
| `POST upload.php` (multipart: field_id, photo) * owner | Upload a field photo (real image check, max size). |

### Booking rules enforced by the server
- Date/time must be valid and **not in the past** (server timezone, default Africa/Cairo - change with `PLAYZONE_TIMEZONE`).
- Duration must not exceed the field's `max_booking_hours` (set by the owner, 1-24, default 8).
- The booking must fit inside the field's **opening hours** for that weekday.
- No overlap with another active booking - checked inside a database transaction with row locking, so two players can never get the same slot (tested with 8 simultaneous requests).
- `payment_method` must be one the field accepts (`cash`, `card`/`visa`, `fawry`, `instapay`, `bank_transfer`, `wallet`). **Instapay requires a screenshot**; it is saved privately and starts as *pending* review.
- `end_time`, if sent, must match start + duration.

## 4. Security notes
- Passwords: `password_hash()` (bcrypt). All SQL uses prepared statements. Text input is HTML-escaped on the way in.
- Session cookie: `HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS. "Remember me" = 30 days; otherwise until the browser closes (30 minutes idle). Session files live in `private/sessions`.
- Owner ID documents and payment screenshots are stored in `private/` (blocked by `.htaccess`) and served only through checked endpoints.
- Password reset tokens are random 256-bit values; only their SHA-256 hash is stored.
- Owners cannot mark their own fields "featured" (admin only). Set `PLAYZONE_REQUIRE_VERIFIED_OWNERS=1` to stop unverified owners from listing fields.
- Before going live: change the admin password (see *Admin account*), use HTTPS, and set `PLAYZONE_MAIL_FROM` plus a working mail server (see below).

## 5. E-mail (password reset)
PHP's `mail()` needs a configured mail server. On a development PC it usually cannot send, so **every e-mail is also written to `backend/logs/outbox.log`** - open that file to copy the reset link while testing.
The link points to `frontend/reset-password.html`; set `PLAYZONE_FRONTEND_URL` if your frontend lives somewhere else.

## 6. Database
See `database/ERD.png`. Main tables: `users`, `fields` (+ `field_images`, `field_amenities`, `field_availability`), `bookings` (+ `transactions`), `reviews`, `amenities`, plus `password_resets` and `login_attempts` for account security.
