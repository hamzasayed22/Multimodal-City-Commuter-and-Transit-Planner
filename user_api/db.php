<?php
session_start();
header('Content-Type: application/json; charset=utf-8');

$db   = 'masar_db';
$user = 'root';      // Default XAMPP user
$pass = '';          // Default XAMPP password (empty)

foreach (['::1', '127.0.0.1'] as $host) {
    try {
        $pdo = new PDO("mysql:host=$host;dbname=$db;charset=utf8mb4", $user, $pass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_TIMEOUT => 3
        ]);
        break;
    } catch (PDOException $e) {
        $connectionError = $e;
    }
}

if (!isset($pdo)) {
    error_log('Masar database connection failed: ' . $connectionError->getMessage());
    http_response_code(500);
    echo json_encode(['error' => 'Database connection failed. Start MySQL and import database.sql.']);
    exit;
}

function getJsonInput() {
    return json_decode(file_get_contents('php://input'), true) ?? [];
}