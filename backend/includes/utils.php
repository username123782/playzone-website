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
     * Generate star rating HTML
     * @param float $rating
     * @return string
     */
    public static function generateStarRating($rating) {
        $fullStars = floor($rating);
        $hasHalfStar = ($rating - $fullStars) >= 0.5;
        $emptyStars = 5 - ceil($rating);
        
        $stars = '';
        
        // Full stars
        for ($i = 0; $i < $fullStars; $i++) {
            $stars .= '<i class="fas fa-star"></i>';
        }
        
        // Half star
        if ($hasHalfStar) {
            $stars .= '<i class="fas fa-star-half-alt"></i>';
        }
        
        // Empty stars
        for ($i = 0; $i < $emptyStars; $i++) {
            $stars .= '<i class="far fa-star"></i>';
        }
        
        return $stars;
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
     * Generate time slots for a day
     * @param string $start
     * @param string $end
     * @param int $interval
     * @return array
     */
    public static function generateTimeSlots($start = '09:00', $end = '22:00', $interval = 60) {
        $slots = [];
        $current = strtotime($start);
        $endTime = strtotime($end);
        
        while ($current <= $endTime) {
            $slot = date('H:i', $current);
            $slots[] = [
                'time' => $slot,
                'display' => date('g:i A', $current),
                'available' => true
            ];
            $current = strtotime('+' . $interval . ' minutes', $current);
        }
        
        return $slots;
    }
    
    /**
     * Calculate price based on hours and rate
     * @param float $hours
     * @param float $ratePerHour
     * @return float
     */
    public static function calculateTotalPrice($hours, $ratePerHour) {
        return $hours * $ratePerHour;
    }
    
    /**
     * Generate pagination data
     * @param int $totalItems
     * @param int $currentPage
     * @param int $perPage
     * @return array
     */
    public static function generatePagination($totalItems, $currentPage, $perPage) {
        $totalPages = ceil($totalItems / $perPage);
        
        return [
            'current_page' => $currentPage,
            'per_page' => $perPage,
            'total_items' => $totalItems,
            'total_pages' => $totalPages,
            'has_previous' => $currentPage > 1,
            'has_next' => $currentPage < $totalPages,
            'previous_page' => max(1, $currentPage - 1),
            'next_page' => min($totalPages, $currentPage + 1)
        ];
    }
    
    /**
     * Generate random string for tokens or IDs
     * @param int $length
     * @return string
     */
    public static function generateRandomString($length = 10) {
        $characters = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
        $randomString = '';
        
        for ($i = 0; $i < $length; $i++) {
            $randomString .= $characters[rand(0, strlen($characters) - 1)];
        }
        
        return $randomString;
    }
    
    /**
     * Upload image and return path
     * @param array $file
     * @param string $targetDir
     * @return array
     */
    public static function uploadImage($file, $targetDir = '../uploads/') {
        $response = [
            'success' => false,
            'message' => '',
            'path' => ''
        ];
        
        // Check if file was uploaded
        if (!isset($file['error']) || $file['error'] !== UPLOAD_ERR_OK) {
            $response['message'] = 'File upload failed';
            return $response;
        }
        
        // Check file size (max 5MB)
        $maxSize = 5 * 1024 * 1024;
        if ($file['size'] > $maxSize) {
            $response['message'] = 'File is too large (max 5MB)';
            return $response;
        }
        
        // Check file type
        $allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
        $fileType = mime_content_type($file['tmp_name']);
        
        if (!in_array($fileType, $allowedTypes)) {
            $response['message'] = 'Invalid file type. Only JPG, PNG, GIF, and WebP are allowed';
            return $response;
        }
        
        // Create directory if it doesn't exist
        if (!file_exists($targetDir)) {
            mkdir($targetDir, 0777, true);
        }
        
        // Generate unique filename
        $extension = pathinfo($file['name'], PATHINFO_EXTENSION);
        $filename = uniqid() . '_' . time() . '.' . $extension;
        $targetPath = $targetDir . $filename;
        
        // Move uploaded file
        if (move_uploaded_file($file['tmp_name'], $targetPath)) {
            $response['success'] = true;
            $response['message'] = 'File uploaded successfully';
            $response['path'] = $filename;
            $response['full_path'] = $targetPath;
        } else {
            $response['message'] = 'Failed to move uploaded file';
        }
        
        return $response;
    }
    
    /**
     * Delete file
     * @param string $filepath
     * @return bool
     */
    public static function deleteFile($filepath) {
        if (file_exists($filepath)) {
            return unlink($filepath);
        }
        return false;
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
        
        return mail($to, $subject, $message, $headersString);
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
     * Generate password reset token
     * @return string
     */
    public static function generatePasswordResetToken() {
        return bin2hex(random_bytes(32));
    }
    
    /**
     * Get distance between two coordinates (in km)
     * @param float $lat1
     * @param float $lon1
     * @param float $lat2
     * @param float $lon2
     * @return float
     */
    public static function calculateDistance($lat1, $lon1, $lat2, $lon2) {
        $earthRadius = 6371; // Earth's radius in km
        
        $lat1 = deg2rad($lat1);
        $lon1 = deg2rad($lon1);
        $lat2 = deg2rad($lat2);
        $lon2 = deg2rad($lon2);
        
        $latDelta = $lat2 - $lat1;
        $lonDelta = $lon2 - $lon1;
        
        $angle = 2 * asin(sqrt(pow(sin($latDelta / 2), 2) +
            cos($lat1) * cos($lat2) * pow(sin($lonDelta / 2), 2)));
        
        return $angle * $earthRadius;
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
        
        if (!file_exists($logDir)) {
            mkdir($logDir, 0777, true);
        }
        
        $timestamp = date('Y-m-d H:i:s');
        $logMessage = "[$timestamp] [$type] $message" . PHP_EOL;
        
        file_put_contents($logFile, $logMessage, FILE_APPEND | LOCK_EX);
    }
    
    /**
     * Check if user has required role
     * @param string $requiredRole
     * @param string $userRole
     * @return bool
     */
    public static function checkUserRole($requiredRole, $userRole) {
        $roleHierarchy = [
            'admin' => ['admin', 'owner', 'player'],
            'owner' => ['owner', 'player'],
            'player' => ['player']
        ];
        
        if (!isset($roleHierarchy[$requiredRole])) {
            return false;
        }
        
        return in_array($userRole, $roleHierarchy[$requiredRole]);
    }
    
    /**
     * Generate CSV from data
     * @param array $data
     * @param array $headers
     * @return string
     */
    public static function generateCSV($data, $headers = []) {
        $output = fopen('php://temp', 'w');
        
        if (!empty($headers)) {
            fputcsv($output, $headers);
        }
        
        foreach ($data as $row) {
            fputcsv($output, $row);
        }
        
        rewind($output);
        $csv = stream_get_contents($output);
        fclose($output);
        
        return $csv;
    }
    
    /**
     * Generate QR code data for booking
     * @param array $bookingData
     * @return string
     */
    public static function generateQRCodeData($bookingData) {
        $data = [
            'booking_id' => $bookingData['id'],
            'field_name' => $bookingData['field_name'],
            'date' => $bookingData['date'],
            'time' => $bookingData['time'],
            'customer' => $bookingData['customer_name']
        ];
        
        return 'PLAYZONE:' . base64_encode(json_encode($data));
    }
}
?>