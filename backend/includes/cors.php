<?php
/**
 * CORS Security Helper
 * Centralizes CORS header logic using a strict origin allowlist.
 * Replaces the previous pattern of echoing back any HTTP_ORIGIN (which allowed CORS bypass).
 *
 * SECURITY FIX: CWE-942 - Permissive CORS Policy
 */

function applyCorsHeaders(array $methods = ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']) {
    // ── Allowlist: add your production domain here before going live ──────────
    $allowed_origins = [
        'http://localhost',
        'http://127.0.0.1',
        'http://localhost:80',
        'http://127.0.0.1:80',
        // 'https://yourdomain.com',  ← add production origin here
    ];

    $origin = isset($_SERVER['HTTP_ORIGIN']) ? trim($_SERVER['HTTP_ORIGIN']) : '';

    if ($origin !== '' && in_array($origin, $allowed_origins, true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
    } else {
        // No matching origin: default to localhost (browser will block cross-site requests)
        header('Access-Control-Allow-Origin: http://localhost');
    }

    header('Access-Control-Allow-Credentials: true');
    header('Access-Control-Allow-Methods: ' . implode(', ', array_merge($methods, ['OPTIONS'])));
    header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');
    header('Access-Control-Max-Age: 86400');

    // Handle OPTIONS preflight centrally so each endpoint doesn't have to
    if (isset($_SERVER['REQUEST_METHOD']) && $_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
        http_response_code(200);
        exit();
    }
}
