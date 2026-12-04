USE masar_db;

ALTER TABLE saved_trips
  ADD COLUMN label VARCHAR(100) NULL AFTER destination;

CREATE TABLE recent_searches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  origin_name VARCHAR(255) NOT NULL,
  destination_name VARCHAR(255) NOT NULL,
  origin_lat DECIMAL(10, 7) NULL,
  origin_lon DECIMAL(10, 7) NULL,
  destination_lat DECIMAL(10, 7) NULL,
  destination_lon DECIMAL(10, 7) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY idx_recent_searches_user (user_id, created_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
