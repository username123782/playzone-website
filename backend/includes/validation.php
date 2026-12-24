<?php
class Validation {
    public static function sanitizeInput($input) {
        if (is_array($input)) {
            return array_map([self::class, 'sanitizeInput'], $input);
        }
        $value = trim($input);
        // Use full special chars sanitize to avoid stripping valid chars
        return filter_var($value, FILTER_SANITIZE_FULL_SPECIAL_CHARS);
    }

    public static function validateEmail($email) {
        return filter_var($email, FILTER_VALIDATE_EMAIL) !== false;
    }

    public static function validatePrice($price) {
        if (!is_numeric($price)) {
            return false;
        }
        return $price >= 0;
    }

    public static function normalizeDate($date) {
        if (!is_string($date) && !is_numeric($date)) {
            return null;
        }

        $value = trim((string) $date);
        if ($value === '') {
            return null;
        }

        $value = str_replace('/', '-', $value);
        $formats = ['Y-m-d', 'Y-m-d H:i:s', 'Y-m-d\TH:i:s'];

        foreach ($formats as $format) {
            $d = DateTime::createFromFormat('!' . $format, $value);
            if ($d && $d->format($format) === $value) {
                return $d->format('Y-m-d');
            }
        }

        return null;
    }

    public static function normalizeTime($time) {
        if (!is_string($time) && !is_numeric($time)) {
            return null;
        }

        $normalized = trim((string) $time);
        if ($normalized === '') {
            return null;
        }

        if (preg_match('/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/', $normalized, $matches)) {
            $hour = (int) $matches[1];
            $minute = (int) $matches[2];
            $second = isset($matches[3]) ? (int) $matches[3] : 0;

            if ($hour === 24 && $minute === 0 && $second === 0) {
                return '24:00:00';
            }

            if ($hour >= 0 && $hour <= 23 && $minute >= 0 && $minute <= 59 && $second >= 0 && $second <= 59) {
                return sprintf('%02d:%02d:%02d', $hour, $minute, $second);
            }
        }

        if (preg_match('/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i', $normalized, $matches)) {
            $hour = (int) $matches[1];
            $minute = (int) $matches[2];
            $period = strtoupper($matches[3]);

            if ($period === 'AM' && $hour === 12) {
                $hour = 0;
            } elseif ($period === 'PM' && $hour < 12) {
                $hour += 12;
            }

            if ($hour >= 0 && $hour <= 23 && $minute >= 0 && $minute <= 59) {
                return sprintf('%02d:%02d:00', $hour, $minute);
            }
        }

        return null;
    }

    public static function validateDate($date, $format = 'Y-m-d') {
        if (empty($date)) return false;
        $normalized = self::normalizeDate($date);
        return $normalized !== null && DateTime::createFromFormat('!Y-m-d', $normalized) !== false;
    }

    /**
     * Add whole hours to a "HH:MM:SS" (or "HH:MM") time string and return a
     * normalized "HH:MM:SS" string. Caps at "24:00:00" (end of day) — the
     * caller is responsible for rejecting durations that would cross into
     * the next day, since this schema stores bookings within a single date.
     * Returns null if $time isn't parseable.
     */
    public static function addHours($time, $hours) {
        $normalized = trim((string) $time);
        if (!preg_match('/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/', $normalized, $matches)) {
            return null;
        }
        $hour = (int) $matches[1] + (int) $hours;
        $minute = (int) $matches[2];
        $second = isset($matches[3]) ? (int) $matches[3] : 0;

        if ($hour > 24 || ($hour === 24 && ($minute > 0 || $second > 0))) {
            return null; // would cross into the next day — not representable here
        }

        return sprintf('%02d:%02d:%02d', $hour, $minute, $second);
    }

    public static function validateName($name) {
        return preg_match('/^\p{L}[\p{L} .\'-]{1,59}$/u', trim((string) $name)) === 1;
    }

    public static function validatePhone($phone) {
        return preg_match('/^01[0125]\d{8}$/', (string) $phone) === 1;
    }

    public static function validatePassword($password) {
        return preg_match('/^(?=.*[A-Za-z])(?=.*\d).{6,}$/', (string) $password) === 1;
    }
}
