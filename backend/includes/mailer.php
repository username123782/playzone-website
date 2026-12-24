<?php
/**
 * Tiny mail helper.
 *
 * Sends with PHP's mail() when the server is configured for it. On a
 * development PC (XAMPP without a mail server) mail() cannot deliver, so every
 * message is ALSO appended to backend/logs/outbox.log - open that file to read
 * the password-reset link while testing.
 */
class Mailer {
    public static function send(string $to, string $subject, string $body): bool {
        $dir = dirname(__DIR__) . '/logs';
        if (!is_dir($dir)) {
            @mkdir($dir, 0755, true);
        }
        $entry = "==== " . date('Y-m-d H:i:s') . " ====\nTo: $to\nSubject: $subject\n\n$body\n\n";
        @file_put_contents($dir . '/outbox.log', $entry, FILE_APPEND | LOCK_EX);

        $from = getenv('PLAYZONE_MAIL_FROM') ?: 'noreply@playzone.local';
        $headers = "From: PlayZone <$from>\r\nContent-Type: text/plain; charset=UTF-8";
        return @mail($to, $subject, $body, $headers);
    }
}
