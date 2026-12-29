USE `smartpos_db`;

SET @auth_version_column_exists = (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'smartpos_db'
      AND TABLE_NAME = 'users'
      AND COLUMN_NAME = 'auth_version'
);

SET @auth_version_migration = IF(
    @auth_version_column_exists = 0,
    'ALTER TABLE `smartpos_db`.`users` ADD COLUMN `auth_version` INT NOT NULL DEFAULT 0',
    'SELECT 1'
);

PREPARE auth_version_statement FROM @auth_version_migration;
EXECUTE auth_version_statement;
DEALLOCATE PREPARE auth_version_statement;
