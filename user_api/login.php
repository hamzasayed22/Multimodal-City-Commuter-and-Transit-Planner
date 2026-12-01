<?php
require_once 'db.php';

$data = getJsonInput();
$email = trim(strtolower($data['email'] ?? ''));
$password = $data['password'] ?? '';

$stmt = $pdo->prepare('SELECT id, full_name, email, password_hash FROM users WHERE email = ?');
$stmt->execute([$email]);
$user = $stmt->fetch();

if (!$user || !password_verify($password, $user['password_hash'])) {
    http_response_code(401);
    echo json_encode(['error' => 'Invalid email or password.']);
    exit;
}

$_SESSION['user_id'] = (int)$user['id'];
$_SESSION['user_name'] = $user['full_name'];

echo json_encode([
    'success' => true,
    'user' => ['id' => $_SESSION['user_id'], 'name' => $user['full_name'], 'email' => $user['email']]
]);