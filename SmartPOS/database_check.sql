-- Read-only schema inspection for the database documented in SmartPOS/README.md.
-- If DB_NAME is different in backend/.env, change this USE statement accordingly.
USE smartpos_db;

-- The backend uses these products columns: id, product_name, product_code,
-- barcode, category, price, and quantity.
DESCRIBE products;
DESCRIBE sales;
DESCRIBE sale_items;
DESCRIBE users;

-- List foreign-key relationships defined on the application tables.
SELECT
    TABLE_NAME,
    CONSTRAINT_NAME,
    COLUMN_NAME,
    REFERENCED_TABLE_NAME,
    REFERENCED_COLUMN_NAME
FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('products', 'sales', 'sale_items', 'users')
  AND REFERENCED_TABLE_NAME IS NOT NULL
ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION;

-- List indexes, including primary and unique indexes, on the application tables.
SELECT
    TABLE_NAME,
    INDEX_NAME,
    NON_UNIQUE,
    SEQ_IN_INDEX,
    COLUMN_NAME,
    INDEX_TYPE
FROM INFORMATION_SCHEMA.STATISTICS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('products', 'sales', 'sale_items', 'users')
ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX;
