USE masar_db;

CREATE TABLE custom_quick_places (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  label VARCHAR(100) NOT NULL,
  name VARCHAR(255) NOT NULL,
  lat DECIMAL(10, 7) NOT NULL,
  lon DECIMAL(10, 7) NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY unique_custom_quick_place_label (user_id, label),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
