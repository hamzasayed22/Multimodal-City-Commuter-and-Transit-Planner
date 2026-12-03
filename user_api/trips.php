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
    $stmt = $pdo->prepare('SELECT id, origin, destination, route_data FROM saved_trips WHERE user_id = ? ORDER BY created_at DESC');
    $stmt->execute([$userId]);
    echo json_encode(['trips' => $stmt->fetchAll()]);
    exit;
}

$data = getJsonInput();
$origin = isset($data['origin']) && is_string($data['origin']) ? trim($data['origin']) : '';
$destination = isset($data['destination']) && is_string($data['destination']) ? trim($data['destination']) : '';
$routeData = isset($data['route_data']) && is_string($data['route_data']) ? trim($data['route_data']) : '';

if (!$origin || !$destination || strlen($origin) > 255 || strlen($destination) > 255 || strlen($routeData) > 4000) {
    http_response_code(400);
    echo json_encode(['error' => 'Origin and destination are required and must be within the supported length.']);
    exit;
}
$routeKey = hash('sha256', $routeData);

// Toggle save/unsave for this user
$check = $pdo->prepare('SELECT id FROM saved_trips WHERE user_id = ? AND origin = ? AND destination = ? AND route_key = ?');
$check->execute([$userId, $origin, $destination, $routeKey]);
$existing = $check->fetch();

if ($existing) {
    $del = $pdo->prepare('DELETE FROM saved_trips WHERE id = ?');
    $del->execute([$existing['id']]);
    echo json_encode(['saved' => false]);
} else {
    $ins = $pdo->prepare('INSERT INTO saved_trips (user_id, origin, destination, route_data, route_key) VALUES (?, ?, ?, ?, ?)');
    $ins->execute([$userId, $origin, $destination, $routeData ?: null, $routeKey]);
    echo json_encode(['saved' => true]);
}