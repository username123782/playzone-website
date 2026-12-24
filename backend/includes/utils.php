<?php
class Utils {
    
    /**
     * Format currency for display
     * @param float $amount
     * @param string $currency
     * @return string
     */
    public static function formatCurrency($amount, $currency = '$') {
        return $currency . number_format($amount, 2) . '/hr';
    }
    
    
    /**
     * Format date to readable format
     * @param string $date
     * @param string $format
     * @return string
     */
    public static function formatDate($date, $format = 'F j, Y') {
        return date($format, strtotime($date));
    }
    
    /**
     * Format time to 12-hour format
     * @param string $time
     * @return string
     */
    public static function formatTime($time) {
        return date('g:i A', strtotime($time));
    }
    
    
    
    
    
    
    
    /**
     * Send email
     * @param string $to
     * @param string $subject
     * @param string $message
     * @param string $from
     * @return bool
     */
    public static function sendEmail($to, $subject, $message, $from = 'noreply@playzone.com') {
        $headers = [
            'From' => $from,
            'Reply-To' => $from,
            'Content-Type' => 'text/html; charset=UTF-8',
            'X-Mailer' => 'PHP/' . phpversion()
        ];
        
        $headersString = '';
        foreach ($headers as $key => $value) {
            $headersString .= "$key: $value\r\n";
        }
        
        // BUG FIX: this returned mail()'s result but never logged a failure,
        // so a silently-broken mail transport (the default on most local dev
        // setups — XAMPP/`php -S` don't configure one out of the box) looked
        // identical to success. Note: actual delivery still needs a real
        // mail transport (local MTA, or SMTP/API creds via something like
        // PHPMailer) configured on the server — this call is correct but
        // can't invent a working mail server that isn't there.
        $ok = @mail($to, $subject, $message, $headersString);
        if (!$ok) {
            self::logActivity("mail() failed sending to {$to} (subject: {$subject}) — no working mail transport configured on this server", 'ERROR');
        }
        return $ok;
    }

    /**
     * SMS is not something PHP can send on its own — there's no free,
     * built-in equivalent to mail(). This is a generic HTTP-gateway hook,
     * OFF by default. Fill in a real provider's endpoint/key (Twilio,
     * Vonage, a local Egyptian SMS aggregator, etc.) and flip SMS_ENABLED
     * to actually send anything; until then this safely no-ops and logs.
     */
    const SMS_ENABLED = false;
    const SMS_API_URL = '';
    const SMS_API_KEY = '';
    const SMS_SENDER_NAME = 'PlayZone';

    public static function sendSms($toPhone, $message) {
        if (!self::SMS_ENABLED || self::SMS_API_URL === '' || self::SMS_API_KEY === '') {
            self::logActivity("sendSms skipped for {$toPhone} — no SMS gateway configured (set SMS_ENABLED/SMS_API_URL/SMS_API_KEY in utils.php). Nothing was actually sent.", 'INFO');
            return false;
        }
        try {
            $ch = curl_init(self::SMS_API_URL);
            curl_setopt($ch, CURLOPT_POST, true);
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            curl_setopt($ch, CURLOPT_TIMEOUT, 5);
            curl_setopt($ch, CURLOPT_HTTPHEADER, [
                'Authorization: Bearer ' . self::SMS_API_KEY,
                'Content-Type: application/json'
            ]);
            curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode([
                'to' => $toPhone,
                'sender' => self::SMS_SENDER_NAME,
                'message' => $message
            ]));
            curl_exec($ch);
            $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $curlError = curl_error($ch);
            curl_close($ch);
            if ($curlError) {
                self::logActivity("sendSms curl error for {$toPhone}: {$curlError}", 'ERROR');
                return false;
            }
            return $status >= 200 && $status < 300;
        } catch (Throwable $e) {
            self::logActivity("sendSms failed for {$toPhone}: " . $e->getMessage(), 'ERROR');
            return false;
        }
    }

    /**
     * Send the payment-confirmed notification (email + SMS) for a booking.
     * Call this the moment a booking's payment_status actually becomes
     * 'paid' — wires up generateBookingEmail(), which existed but was never
     * actually called anywhere in the codebase. Best-effort: wrapped so a
     * notification failure never breaks the request that triggered it.
     */
    public static function sendPaymentConfirmation($db, $booking_id) {
        try {
            $query = "SELECT b.id, b.booking_date, b.start_time, b.end_time, b.duration_hours, b.total_price,
                             f.name AS field_name, f.location,
                             u.full_name AS player_name, u.email AS player_email, u.phone AS player_phone
                      FROM bookings b
                      JOIN fields f ON b.field_id = f.id
                      JOIN users u ON b.player_id = u.id
                      WHERE b.id = :booking_id";
            $stmt = $db->prepare($query);
            $stmt->bindParam(':booking_id', $booking_id);
            $stmt->execute();
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$row) {
                self::logActivity("sendPaymentConfirmation: booking {$booking_id} not found", 'ERROR');
                return;
            }

            $bookingData = [
                'customer_name' => $row['player_name'],
                'field_name' => $row['field_name'],
                'location' => $row['location'],
                'date' => $row['booking_date'],
                'start_time' => $row['start_time'],
                'end_time' => $row['end_time'],
                'duration' => $row['duration_hours'],
                'total_price' => $row['total_price'],
                'booking_id' => $row['id'],
            ];

            if (!empty($row['player_email'])) {
                self::sendEmail($row['player_email'], 'Your PlayZone payment is confirmed', self::generateBookingEmail($bookingData));
            }
            if (!empty($row['player_phone'])) {
                $smsText = sprintf(
                    "PlayZone: payment confirmed for %s on %s %s-%s. Total: %s EGP. Booking #%s",
                    $row['field_name'], $row['booking_date'],
                    substr($row['start_time'], 0, 5), substr($row['end_time'], 0, 5),
                    $row['total_price'], $row['id']
                );
                self::sendSms($row['player_phone'], $smsText);
            }
        } catch (Throwable $e) {
            self::logActivity("sendPaymentConfirmation failed for booking {$booking_id}: " . $e->getMessage(), 'ERROR');
        }
    }
    
    /**
     * Generate booking confirmation email HTML
     * @param array $bookingData
     * @return string
     */
    public static function generateBookingEmail($bookingData) {
        $html = '
        <!DOCTYPE html>
        <html>
        <head>
            <style>
                body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                .header { background: #1e7e34; color: white; padding: 20px; text-align: center; }
                .content { background: #f8f9fa; padding: 20px; border-radius: 5px; }
                .booking-details { background: white; padding: 15px; border-radius: 5px; margin: 15px 0; }
                .footer { text-align: center; margin-top: 20px; color: #666; font-size: 12px; }
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header">
                    <h1>Booking Confirmation</h1>
                </div>
                <div class="content">
                    <h2>Hello ' . htmlspecialchars($bookingData['customer_name']) . ',</h2>
                    <p>Your booking has been confirmed. Here are your booking details:</p>
                    
                    <div class="booking-details">
                        <h3>Booking Details</h3>
                        <p><strong>Field:</strong> ' . htmlspecialchars($bookingData['field_name']) . '</p>
                        <p><strong>Location:</strong> ' . htmlspecialchars($bookingData['location']) . '</p>
                        <p><strong>Date:</strong> ' . self::formatDate($bookingData['date']) . '</p>
                        <p><strong>Time:</strong> ' . self::formatTime($bookingData['start_time']) . ' - ' . self::formatTime($bookingData['end_time']) . '</p>
                        <p><strong>Duration:</strong> ' . $bookingData['duration'] . ' hours</p>
                        <p><strong>Total Price:</strong> ' . self::formatCurrency($bookingData['total_price']) . '</p>
                        <p><strong>Booking ID:</strong> ' . $bookingData['booking_id'] . '</p>
                    </div>
                    
                    <p>Please arrive 15 minutes before your scheduled time.</p>
                    <p>If you need to cancel or reschedule, please contact us at least 24 hours in advance.</p>
                    
                    <p>Thank you for choosing PlayZone!</p>
                </div>
                <div class="footer">
                    <p>PlayZone Football Field Booking System</p>
                    <p>Contact: info@playzone.com | Phone: +20 123 456 7890</p>
                    <p>© ' . date('Y') . ' PlayZone. All rights reserved.</p>
                </div>
            </div>
        </body>
        </html>';
        
        return $html;
    }
    
    
    
    /**
     * Sanitize array data
     * @param array $data
     * @return array
     */
    public static function sanitizeArray($data) {
        $sanitized = [];
        foreach ($data as $key => $value) {
            if (is_array($value)) {
                $sanitized[$key] = self::sanitizeArray($value);
            } else {
                $sanitized[$key] = htmlspecialchars(trim($value), ENT_QUOTES, 'UTF-8');
            }
        }
        return $sanitized;
    }
    
    /**
     * Log activity to file
     * @param string $message
     * @param string $type
     */
    public static function logActivity($message, $type = 'INFO') {
        $logDir = '../logs/';
        $logFile = $logDir . 'activity_' . date('Y-m-d') . '.log';
        
        // SECURITY FIX: 0755 instead of 0777
        if (!file_exists($logDir)) {
            mkdir($logDir, 0755, true);
        }
        
        $timestamp = date('Y-m-d H:i:s');
        $logMessage = "[$timestamp] [$type] $message" . PHP_EOL;
        
        file_put_contents($logFile, $logMessage, FILE_APPEND | LOCK_EX);
    }
    
    
    
}
?>