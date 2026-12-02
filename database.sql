CREATE DATABASE IF NOT EXISTS masar_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE masar_db;

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE saved_trips (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  origin VARCHAR(255) NOT NULL,
  destination VARCHAR(255) NOT NULL,
  route_data TEXT NULL,
  route_key CHAR(64) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_user_trip (user_id, origin, destination, route_key),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);