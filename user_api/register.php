<?php
require_once 'db.php';

$data = getJsonInput();
$name = trim($data['full_name'] ?? '');
$email = trim(strtolower($data['email'] ?? ''));
$password = $data['password'] ?? '';

if (!$name || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 6) {
    http_response_code(400);
    echo json_encode(['error' => 'Please enter your name, a valid email, and a password (min 6 chars).']);
    exit;
}

try {
    $stmt = $pdo->prepare('SELECT id FROM users WHERE email = ?');
    $stmt->execute([$email]);
    if ($stmt->fetch()) {
        http_response_code(409);
        echo json_encode(['error' => 'An account with this email already exists.']);
        exit;
    }

    $hash = password_hash($password, PASSWORD_DEFAULT);
    $insert = $pdo->prepare('INSERT INTO users (full_name, email, password_hash) VALUES (?, ?, ?)');
    $insert->execute([$name, $email, $hash]);
} catch (PDOException $e) {
    error_log('Masar registration failed: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(['error' => 'Account creation failed. Check that database.sql was imported and try again.']);
    exit;
}

$_SESSION['user_id'] = (int)$pdo->lastInsertId();
$_SESSION['user_name'] = $name;

echo json_encode([
    'success' => true,
    'user' => ['id' => $_SESSION['user_id'], 'name' => $name, 'email' => $email]
]);