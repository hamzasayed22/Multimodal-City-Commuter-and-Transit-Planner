<?php
require_once 'db.php';

if (!isset($_SESSION['user_id'])) {
    http_response_code(401);
    echo json_encode(['error' => 'Please log in to manage saved trips.']);
    exit;
}

$userId = (int)$_SESSION['user_id'];
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $stmt = $pdo->prepare('SELECT id, origin, destination FROM saved_trips WHERE user_id = ? ORDER BY created_at DESC');
    $stmt->execute([$userId]);
    echo json_encode(['trips' => $stmt->fetchAll()]);
    exit;
}

$data = getJsonInput();
$origin = trim($data['origin'] ?? '');
$destination = trim($data['destination'] ?? '');

if (!$origin || !$destination) {
    http_response_code(400);
    echo json_encode(['error' => 'Origin and destination are required.']);
    exit;
}

// Toggle save/unsave for this user
$check = $pdo->prepare('SELECT id FROM saved_trips WHERE user_id = ? AND origin = ? AND destination = ?');
$check->execute([$userId, $origin, $destination]);
$existing = $check->fetch();

if ($existing) {
    $del = $pdo->prepare('DELETE FROM saved_trips WHERE id = ?');
    $del->execute([$existing['id']]);
    echo json_encode(['saved' => false]);
} else {
    $ins = $pdo->prepare('INSERT INTO saved_trips (user_id, origin, destination) VALUES (?, ?, ?)');
    $ins->execute([$userId, $origin, $destination]);
    echo json_encode(['saved' => true]);
}