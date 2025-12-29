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

    public static function validateDate($date, $format = 'Y-m-d') {
        if (empty($date)) return false;
        $d = DateTime::createFromFormat($format, $date);
        return $d && $d->format($format) === $date;
    }

    public static function validateTime($time, $format = 'H:i') {
        if (empty($time)) return false;
        $t = DateTime::createFromFormat($format, $time);
        return $t && $t->format($format) === $time;
    }
}
?>