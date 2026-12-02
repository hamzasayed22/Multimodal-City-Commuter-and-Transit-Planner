USE masar_db;

ALTER TABLE saved_trips
  ADD INDEX idx_saved_trips_user_fk (user_id);

ALTER TABLE saved_trips
  DROP INDEX unique_user_trip,
  MODIFY origin VARCHAR(255) NOT NULL,
  MODIFY destination VARCHAR(255) NOT NULL,
  ADD COLUMN route_data TEXT NULL AFTER destination,
  ADD COLUMN route_key CHAR(64) NOT NULL DEFAULT '' AFTER route_data;

UPDATE saved_trips
SET route_key = SHA2('', 256)
WHERE route_key = '';

ALTER TABLE saved_trips
  ADD UNIQUE KEY unique_user_trip (user_id, origin, destination, route_key);

ALTER TABLE saved_trips
  DROP INDEX idx_saved_trips_user_fk;
