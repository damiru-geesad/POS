-- Add authentication fields without copying legacy password values.
USE `smartpos_db`;

ALTER TABLE `users`
    ADD COLUMN `password_hash` VARCHAR(255) NULL AFTER `password`,
    ADD COLUMN `must_change_password` BOOLEAN NOT NULL DEFAULT TRUE AFTER `password_hash`;

UPDATE `users`
SET `role` = 'cashier'
WHERE `role` IS NULL;

ALTER TABLE `users`
    MODIFY COLUMN `role` ENUM('admin', 'cashier') NOT NULL DEFAULT 'cashier';
