USE `smartpos_db`;

-- Apply only after planning credential resets for existing accounts.
UPDATE `users`
SET `password` = NULL
WHERE `password` IS NOT NULL;
