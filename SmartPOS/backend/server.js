require("dotenv").config();

if (
    process.env.NODE_ENV !== "production" &&
    (
        !process.env.FRONTEND_ORIGIN ||
        process.env.FRONTEND_ORIGIN === "http://127.0.0.1:5500"
    )
) {
    process.env.FRONTEND_ORIGIN = "http://localhost:5500";
}

const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const db = require("./db");
const authRouter = require("./auth");
const usersRouter = require("./users");

const app = express();
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN;

app.use(cors({
    origin: (origin, callback) => {
        callback(null, Boolean(FRONTEND_ORIGIN && origin === FRONTEND_ORIGIN));
    },
    credentials: true
}));
app.use(express.json());
app.use("/api/auth", authRouter);
app.use("/api/users", usersRouter);
app.use("/api/sales", authRouter.requireBusinessAccess);
app.use(
    ["/api/reports", "/api/dashboard", "/api/products"],
    authRouter.requireBusinessAccess,
    authRouter.requireAdmin
);
app.use("/api/pos/products", authRouter.requireBusinessAccess);

const PORT = 5000;

function createSaleError(statusCode, message) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

function parseSaleAmount(value, fieldName) {
    if (
        value === null ||
        value === undefined ||
        (typeof value !== "number" && typeof value !== "string") ||
        (typeof value === "string" && value.trim() === "")
    ) {
        throw createSaleError(400, `${fieldName} is required`);
    }

    const amount = Number(value);
    const amountInCents = Math.round(amount * 100);

    if (
        !Number.isFinite(amount) ||
        amount < 0 ||
        !Number.isSafeInteger(amountInCents) ||
        Math.abs(amount * 100 - amountInCents) > 0.000001
    ) {
        throw createSaleError(400, `${fieldName} must be a valid amount with at most two decimal places`);
    }

    return amountInCents;
}

function getProductPriceInCents(price) {
    const amount = Number(price);
    const amountInCents = Math.round(amount * 100);

    if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(amountInCents)) {
        throw createSaleError(500, "A product has an invalid price in the database");
    }

    return amountInCents;
}

function formatSaleAmount(amountInCents) {
    return Number((amountInCents / 100).toFixed(2));
}

function generateInvoiceNumber() {
    return `INV-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(12).toString("hex").toUpperCase()}`;
}

// GET - Retrieve sales and their purchased items
app.get("/api/sales", authRouter.requireAdmin, async (req, res) => {
    if (
        (req.query.search !== undefined && typeof req.query.search !== "string") ||
        (req.query.date !== undefined && typeof req.query.date !== "string")
    ) {
        return res.status(400).json({
            message: "Search and date filters must each have one value"
        });
    }

    const search = req.query.search ? req.query.search.trim() : "";
    const selectedDate = req.query.date ? req.query.date.trim() : "";

    if (search.length > 100) {
        return res.status(400).json({
            message: "Invoice search must be 100 characters or fewer"
        });
    }

    if (selectedDate) {
        const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(selectedDate)
            ? new Date(`${selectedDate}T00:00:00.000Z`)
            : null;

        if (
            !parsedDate ||
            Number.isNaN(parsedDate.getTime()) ||
            parsedDate.toISOString().slice(0, 10) !== selectedDate
        ) {
            return res.status(400).json({
                message: "Date must be a valid date in YYYY-MM-DD format"
            });
        }
    }

    try {
        const conditions = [];
        const values = [];

        if (search) {
            conditions.push("invoice_number LIKE ?");
            values.push(`%${search}%`);
        }

        if (selectedDate) {
            conditions.push("DATE(created_at) = ?");
            values.push(selectedDate);
        }

        const whereClause = conditions.length > 0
            ? `WHERE ${conditions.join(" AND ")}`
            : "";
        const [sales] = await db.query(
            `SELECT id, invoice_number, subtotal, discount, tax, total, payment_method, created_at
             FROM sales
             ${whereClause}
             ORDER BY created_at DESC, id DESC`,
            values
        );

        if (sales.length === 0) {
            return res.status(200).json([]);
        }

        const saleIds = sales.map(function(sale) {
            return sale.id;
        });
        const [saleItems] = await db.query(
            `SELECT si.sale_id, si.product_id, p.product_name, p.product_code,
                    si.quantity, si.unit_price, si.subtotal
             FROM sale_items si
             LEFT JOIN products p ON p.id = si.product_id
             WHERE si.sale_id IN (?)
             ORDER BY si.id`,
            [saleIds]
        );
        const itemsBySaleId = new Map();

        saleItems.forEach(function(item) {
            if (!itemsBySaleId.has(item.sale_id)) {
                itemsBySaleId.set(item.sale_id, []);
            }

            itemsBySaleId.get(item.sale_id).push({
                product_id: item.product_id,
                product_name: item.product_name,
                product_code: item.product_code,
                quantity: item.quantity,
                unit_price: Number(item.unit_price),
                subtotal: Number(item.subtotal)
            });
        });

        res.status(200).json(sales.map(function(sale) {
            return {
                id: sale.id,
                invoice_number: sale.invoice_number,
                subtotal: Number(sale.subtotal),
                discount: Number(sale.discount || 0),
                tax: Number(sale.tax || 0),
                total: Number(sale.total),
                payment_method: sale.payment_method,
                created_at: sale.created_at,
                customer: "Walk-in Customer",
                status: "Completed",
                items: itemsBySaleId.get(sale.id) || []
            };
        }));
    } catch (error) {
        console.error("Error fetching sales:", error);

        res.status(500).json({
            message: "Failed to fetch sales"
        });
    }
});

// GET - Aggregate report statistics and revenue by day/month
app.get("/api/reports/sales", async (req, res) => {
    if (
        (req.query.startDate !== undefined && typeof req.query.startDate !== "string") ||
        (req.query.endDate !== undefined && typeof req.query.endDate !== "string")
    ) {
        return res.status(400).json({
            message: "Start and end dates must each have one value"
        });
    }

    const startDate = req.query.startDate ? req.query.startDate.trim() : "";
    const endDate = req.query.endDate ? req.query.endDate.trim() : "";

    function isValidDate(value) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            return false;
        }

        const date = new Date(`${value}T00:00:00.000Z`);
        return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    }

    if ((startDate && !isValidDate(startDate)) || (endDate && !isValidDate(endDate))) {
        return res.status(400).json({
            message: "Dates must be valid dates in YYYY-MM-DD format"
        });
    }

    if (startDate && endDate && startDate > endDate) {
        return res.status(400).json({
            message: "Start date must not be after end date"
        });
    }

    const conditions = ["s.created_at IS NOT NULL"];
    const values = [];

    if (startDate) {
        conditions.push("s.created_at >= ?");
        values.push(`${startDate} 00:00:00`);
    }

    if (endDate) {
        conditions.push("s.created_at < DATE_ADD(?, INTERVAL 1 DAY)");
        values.push(endDate);
    }

    const whereClause = conditions.length > 0
        ? `WHERE ${conditions.join(" AND ")}`
        : "";

    try {
        const [summaryRows, productRows, dailyRows, monthlyRows] = await Promise.all([
            db.query(
                `SELECT COUNT(*) AS total_transactions,
                        COALESCE(SUM(s.total), 0) AS total_revenue
                 FROM sales s
                 ${whereClause}`,
                values
            ),
            // Aggregate items separately so a sale with multiple items cannot multiply its revenue.
            db.query(
                `SELECT COALESCE(SUM(si.quantity), 0) AS products_sold
                 FROM sale_items si
                 INNER JOIN sales s ON s.id = si.sale_id
                 ${whereClause}`,
                values
            ),
            db.query(
                `SELECT DATE_FORMAT(s.created_at, '%Y-%m-%d') AS period,
                        COUNT(*) AS transactions,
                        COALESCE(SUM(s.total), 0) AS revenue
                 FROM sales s
                 ${whereClause}
                 GROUP BY DATE_FORMAT(s.created_at, '%Y-%m-%d')
                 ORDER BY period ASC`,
                values
            ),
            db.query(
                `SELECT DATE_FORMAT(s.created_at, '%Y-%m') AS period,
                        COUNT(*) AS transactions,
                        COALESCE(SUM(s.total), 0) AS revenue
                 FROM sales s
                 ${whereClause}
                 GROUP BY DATE_FORMAT(s.created_at, '%Y-%m')
                 ORDER BY period ASC`,
                values
            )
        ]);
        const summary = summaryRows[0][0];

        res.status(200).json({
            summary: {
                total_revenue: Number(summary.total_revenue),
                total_transactions: Number(summary.total_transactions),
                average_transaction_value: Number(summary.total_transactions) > 0
                    ? Number(summary.total_revenue) / Number(summary.total_transactions)
                    : 0,
                products_sold: Number(productRows[0][0].products_sold)
            },
            daily: dailyRows[0].map(function(row) {
                return {
                    period: row.period,
                    transactions: Number(row.transactions),
                    revenue: Number(row.revenue)
                };
            }),
            monthly: monthlyRows[0].map(function(row) {
                return {
                    period: row.period,
                    transactions: Number(row.transactions),
                    revenue: Number(row.revenue)
                };
            })
        });
    } catch (error) {
        console.error("Error fetching sales report:", error);

        res.status(500).json({
            message: "Failed to fetch sales report"
        });
    }
});

// GET - Summarize products, sales, and stock alerts for the Dashboard
app.get("/api/dashboard/summary", async (req, res) => {
    const thresholdValue = req.query.lowStockThreshold;
    let lowStockThreshold = 10;

    if (thresholdValue !== undefined) {
        if (typeof thresholdValue !== "string" || thresholdValue.trim() === "") {
            return res.status(400).json({
                message: "Low stock threshold must be a non-negative whole number"
            });
        }

        lowStockThreshold = Number(thresholdValue);
        if (!Number.isSafeInteger(lowStockThreshold) || lowStockThreshold < 0) {
            return res.status(400).json({
                message: "Low stock threshold must be a non-negative whole number"
            });
        }
    }

    try {
        const [productSummaryRows, salesSummaryRows, recentSalesRows, topProductsRows, stockAlertRows] =
            await Promise.all([
                db.query(
                    `SELECT COUNT(*) AS total_products,
                            COALESCE(SUM(CASE WHEN quantity > 0 AND quantity <= ? THEN 1 ELSE 0 END), 0)
                                AS low_stock_products,
                            COALESCE(SUM(CASE WHEN quantity IS NULL OR quantity <= 0 THEN 1 ELSE 0 END), 0)
                                AS out_of_stock_products
                     FROM products`,
                    [lowStockThreshold]
                ),
                db.query(
                    `SELECT COUNT(*) AS total_sales,
                            COALESCE(SUM(total), 0) AS total_revenue
                     FROM sales`
                ),
                db.query(
                    `SELECT invoice_number, total, created_at
                     FROM sales
                     ORDER BY created_at DESC, id DESC
                     LIMIT 5`
                ),
                db.query(
                    `SELECT p.product_name, p.product_code, SUM(si.quantity) AS quantity_sold
                     FROM sale_items si
                     INNER JOIN sales s ON s.id = si.sale_id
                     INNER JOIN products p ON p.id = si.product_id
                     GROUP BY p.id, p.product_name, p.product_code
                     ORDER BY quantity_sold DESC, p.product_name ASC
                     LIMIT 5`
                ),
                db.query(
                    `SELECT product_name, product_code, quantity
                     FROM products
                     WHERE quantity IS NULL OR quantity <= 0
                        OR (quantity > 0 AND quantity <= ?)
                     ORDER BY COALESCE(quantity, 0) ASC, product_name ASC`,
                    [lowStockThreshold]
                )
            ]);
        const productSummary = productSummaryRows[0][0];
        const salesSummary = salesSummaryRows[0][0];

        res.status(200).json({
            summary: {
                total_products: Number(productSummary.total_products),
                total_sales: Number(salesSummary.total_sales),
                total_revenue: Number(salesSummary.total_revenue),
                low_stock_products: Number(productSummary.low_stock_products),
                out_of_stock_products: Number(productSummary.out_of_stock_products)
            },
            recent_transactions: recentSalesRows[0].map(function(sale) {
                return {
                    invoice_number: sale.invoice_number,
                    created_at: sale.created_at,
                    customer: "Walk-in Customer",
                    total: Number(sale.total),
                    status: "Completed"
                };
            }),
            top_selling_products: topProductsRows[0].map(function(product) {
                return {
                    product_name: product.product_name,
                    product_code: product.product_code,
                    quantity_sold: Number(product.quantity_sold)
                };
            }),
            stock_alerts: stockAlertRows[0].map(function(product) {
                return {
                    product_name: product.product_name,
                    product_code: product.product_code,
                    quantity: product.quantity
                };
            })
        });
    } catch (error) {
        console.error("Error fetching Dashboard summary:", error);

        res.status(500).json({
            message: "Failed to fetch Dashboard summary"
        });
    }
});

// POST - Create a sale and reduce product stock atomically
app.post("/api/sales", async (req, res) => {
    let connection;
    let transactionStarted = false;

    try {
        const requestBody = req.body || {};
        const { items, discount, payment_method, cash_received } = requestBody;

        if (!Array.isArray(items) || items.length === 0) {
            throw createSaleError(400, "At least one sale item is required");
        }

        if (
            typeof payment_method !== "string" ||
            payment_method.trim() === "" ||
            payment_method.trim().length > 50
        ) {
            throw createSaleError(400, "A valid payment_method is required");
        }

        const requestedQuantities = new Map();

        for (const item of items) {
            if (!item || typeof item !== "object" || Array.isArray(item)) {
                throw createSaleError(400, "Each item must include a product_code and quantity");
            }

            const productCode = typeof item.product_code === "string"
                ? item.product_code.trim()
                : "";

            if (!productCode || !Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
                throw createSaleError(400, "Each item must have a product_code and a positive integer quantity");
            }

            const combinedQuantity = (requestedQuantities.get(productCode) || 0) + item.quantity;

            if (!Number.isSafeInteger(combinedQuantity)) {
                throw createSaleError(400, "Requested quantity is too large");
            }

            requestedQuantities.set(productCode, combinedQuantity);
        }

        const productCodes = Array.from(requestedQuantities.keys());
        const discountCents = discount === undefined ? 0 : parseSaleAmount(discount, "Discount");
        const cashReceivedCents = parseSaleAmount(cash_received, "Cash received");

        const [availableProducts] = await db.query(
            `SELECT id, product_name, product_code, price, quantity
             FROM products
             WHERE product_code IN (?)`,
            [productCodes]
        );
        const availableProductsByCode = new Map(
            availableProducts.map(function(product) {
                return [product.product_code, product];
            })
        );

        const missingProductCodes = productCodes.filter(function(productCode) {
            return !availableProductsByCode.has(productCode);
        });

        if (missingProductCodes.length > 0) {
            throw createSaleError(404, `Product not found: ${missingProductCodes.join(", ")}`);
        }

        for (const [productCode, requestedQuantity] of requestedQuantities) {
            const product = availableProductsByCode.get(productCode);
            const stock = Number(product.quantity);

            if (!Number.isSafeInteger(stock) || stock < 0) {
                throw createSaleError(500, `Product ${productCode} has invalid stock data`);
            }

            if (stock < requestedQuantity) {
                throw createSaleError(409, `Insufficient stock for product ${productCode}`);
            }
        }

        connection = await db.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [lockedProducts] = await connection.query(
            `SELECT id, product_name, product_code, price, quantity
             FROM products
             WHERE product_code IN (?)
             ORDER BY id
             FOR UPDATE`,
            [productCodes]
        );
        const lockedProductsByCode = new Map(
            lockedProducts.map(function(product) {
                return [product.product_code, product];
            })
        );

        const lockedMissingCodes = productCodes.filter(function(productCode) {
            return !lockedProductsByCode.has(productCode);
        });

        if (lockedMissingCodes.length > 0) {
            throw createSaleError(404, `Product not found: ${lockedMissingCodes.join(", ")}`);
        }

        let subtotalCents = 0;
        const saleItems = [];

        for (const [productCode, requestedQuantity] of requestedQuantities) {
            const product = lockedProductsByCode.get(productCode);
            const stock = Number(product.quantity);

            if (!Number.isSafeInteger(stock) || stock < 0) {
                throw createSaleError(500, `Product ${productCode} has invalid stock data`);
            }

            if (stock < requestedQuantity) {
                throw createSaleError(409, `Insufficient stock for product ${productCode}`);
            }

            const unitPriceCents = getProductPriceInCents(product.price);
            const itemSubtotalCents = unitPriceCents * requestedQuantity;

            if (!Number.isSafeInteger(itemSubtotalCents) ||
                !Number.isSafeInteger(subtotalCents + itemSubtotalCents)) {
                throw createSaleError(400, "Sale total is too large");
            }

            subtotalCents += itemSubtotalCents;
            saleItems.push({
                product_id: product.id,
                product_code: product.product_code,
                product_name: product.product_name,
                quantity: requestedQuantity,
                unit_price: unitPriceCents,
                subtotal: itemSubtotalCents
            });
        }

        if (discountCents > subtotalCents) {
            throw createSaleError(400, "Discount cannot exceed the subtotal");
        }

        const taxCents = 0;
        const totalCents = subtotalCents - discountCents + taxCents;

        if (cashReceivedCents < totalCents) {
            throw createSaleError(400, "Cash received must be at least the sale total");
        }

        const invoiceNumber = generateInvoiceNumber();
        const [saleResult] = await connection.query(
            `INSERT INTO sales
                (invoice_number, subtotal, discount, tax, total, payment_method)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                invoiceNumber,
                formatSaleAmount(subtotalCents),
                formatSaleAmount(discountCents),
                formatSaleAmount(taxCents),
                formatSaleAmount(totalCents),
                payment_method.trim()
            ]
        );

        for (const item of saleItems) {
            await connection.query(
                `INSERT INTO sale_items
                    (sale_id, product_id, quantity, unit_price, subtotal)
                 VALUES (?, ?, ?, ?, ?)`,
                [
                    saleResult.insertId,
                    item.product_id,
                    item.quantity,
                    formatSaleAmount(item.unit_price),
                    formatSaleAmount(item.subtotal)
                ]
            );
        }

        for (const item of saleItems) {
            const [updateResult] = await connection.query(
                `UPDATE products
                 SET quantity = quantity - ?
                 WHERE id = ? AND quantity >= ?`,
                [item.quantity, item.product_id, item.quantity]
            );

            if (updateResult.affectedRows !== 1) {
                throw createSaleError(409, `Insufficient stock for product ${item.product_code}`);
            }
        }

        await connection.commit();
        transactionStarted = false;

        res.status(201).json({
            id: saleResult.insertId,
            invoice_number: invoiceNumber,
            items: saleItems.map(function(item) {
                return {
                    product_id: item.product_id,
                    product_code: item.product_code,
                    product_name: item.product_name,
                    quantity: item.quantity,
                    unit_price: formatSaleAmount(item.unit_price),
                    subtotal: formatSaleAmount(item.subtotal)
                };
            }),
            subtotal: formatSaleAmount(subtotalCents),
            discount: formatSaleAmount(discountCents),
            tax: formatSaleAmount(taxCents),
            total: formatSaleAmount(totalCents),
            payment_method: payment_method.trim(),
            cash_received: formatSaleAmount(cashReceivedCents),
            change: formatSaleAmount(cashReceivedCents - totalCents)
        });
    } catch (error) {
        if (connection && transactionStarted) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Error rolling back sale transaction:", rollbackError);
            }
        }

        if (!error.statusCode) {
            console.error("Error creating sale:", error);
        }

        res.status(error.statusCode || 500).json({
            message: error.statusCode ? error.message : "Failed to create sale"
        });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// GET - Return only the product fields needed by POS
app.get("/api/pos/products", async (req, res) => {
    try {
        const [products] = await db.query(
            `SELECT product_code, product_name, barcode, price, quantity
             FROM products
             ORDER BY id DESC`
        );

        return res.status(200).json(products);
    } catch (error) {
        console.error("Error fetching POS products:", error);
        return res.status(500).json({
            message: "Failed to fetch products"
        });
    }
});

// GET All Products
app.get("/api/products", async (req, res) => {
    try {
        const [products] = await db.query(
            "SELECT * FROM products ORDER BY id DESC"
        );

        res.status(200).json(products);

    } catch (error) {
        console.error("Error fetching products:", error);

        res.status(500).json({
            message: "Failed to fetch products"
        });
    }
});

// PATCH - Adjust a product's stock without changing its other fields
app.patch("/api/products/:id/stock", async (req, res) => {
    const productId = Number(req.params.id);
    const requestBody = req.body || {};
    const { operation, quantity } = requestBody;

    if (!Number.isSafeInteger(productId) || productId <= 0) {
        return res.status(400).json({
            message: "Invalid product ID"
        });
    }

    if (operation !== "add" && operation !== "remove") {
        return res.status(400).json({
            message: "Operation must be add or remove"
        });
    }

    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
        return res.status(400).json({
            message: "Quantity must be a positive whole number"
        });
    }

    const maximumStock = 2147483647;
    let connection;
    let transactionStarted = false;

    try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        transactionStarted = true;

        const [products] = await connection.query(
            "SELECT id, quantity FROM products WHERE id = ? FOR UPDATE",
            [productId]
        );

        if (products.length === 0) {
            const error = new Error("Product not found");
            error.statusCode = 404;
            throw error;
        }

        const currentStock = Number(products[0].quantity);
        if (!Number.isSafeInteger(currentStock) || currentStock < 0) {
            const error = new Error("Product has invalid stock data");
            error.statusCode = 500;
            throw error;
        }

        const updatedQuantity = operation === "add"
            ? currentStock + quantity
            : currentStock - quantity;

        if (updatedQuantity < 0) {
            const error = new Error("Insufficient stock for this adjustment");
            error.statusCode = 409;
            throw error;
        }

        if (!Number.isSafeInteger(updatedQuantity) || updatedQuantity > maximumStock) {
            const error = new Error("Adjusted stock exceeds the maximum supported quantity");
            error.statusCode = 400;
            throw error;
        }

        const [updateResult] = await connection.query(
            "UPDATE products SET quantity = ? WHERE id = ?",
            [updatedQuantity, productId]
        );

        if (updateResult.affectedRows !== 1) {
            const error = new Error("Product stock could not be updated");
            error.statusCode = 500;
            throw error;
        }

        await connection.commit();
        transactionStarted = false;

        res.status(200).json({
            message: "Stock adjusted successfully",
            product: {
                id: productId,
                quantity: updatedQuantity
            }
        });
    } catch (error) {
        if (connection && transactionStarted) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error("Error rolling back stock adjustment:", rollbackError);
            }
        }

        if (!error.statusCode) {
            console.error("Error adjusting product stock:", error);
        }

        res.status(error.statusCode || 500).json({
            message: error.statusCode ? error.message : "Failed to adjust product stock"
        });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// POST - Add New Product
app.post("/api/products", async (req, res) => {
    try {
        const {
            product_name,
            product_code,
            barcode,
            category,
            price,
            quantity
        } = req.body;

        // Validate required fields
        if (!product_name || price === undefined || price === null) {
            return res.status(400).json({
                message: "Product name and price are required"
            });
        }

        if (
            !Number.isFinite(Number(price)) ||
            Number(price) < 0 ||
            !Number.isInteger(Number(quantity ?? 0)) ||
            Number(quantity ?? 0) < 0
        ) {
            return res.status(400).json({
                message: "Invalid price or quantity"
            });
        }

        const sql = `
            INSERT INTO products
            (product_name, product_code, barcode, category, price, quantity)
            VALUES (?, ?, ?, ?, ?, ?)
        `;

        const values = [
            product_name,
            product_code || null,
            barcode || null,
            category || null,
            Number(price),
            Number(quantity ?? 0)
        ];

        const [result] = await db.query(sql, values);

        res.status(201).json({
            message: "Product added successfully!",
            productId: result.insertId
        });

    } catch (error) {
        console.error("Error adding product:", error);

        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                message: "Product code already exists"
            });
        }

        res.status(500).json({
            message: "Failed to add product"
        });
    }
});

// PUT - Update Product
app.put("/api/products/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const {
            product_name,
            product_code,
            barcode,
            category,
            price,
            quantity
        } = req.body;

        if (
            !Number.isInteger(Number(id)) ||
            Number(id) <= 0
        ) {
            return res.status(400).json({
                message: "Invalid product ID"
            });
        }

        if (
            !product_name ||
            price === undefined ||
            price === null ||
            !Number.isFinite(Number(price)) ||
            Number(price) < 0 ||
            !Number.isInteger(Number(quantity)) ||
            Number(quantity) < 0
        ) {
            return res.status(400).json({
                message: "Invalid product details"
            });
        }

        const sql = `
            UPDATE products
            SET product_name = ?,
                product_code = ?,
                barcode = ?,
                category = ?,
                price = ?,
                quantity = ?
            WHERE id = ?
        `;

        const values = [
            product_name,
            product_code || null,
            barcode || null,
            category || null,
            Number(price),
            Number(quantity),
            Number(id)
        ];

        const [result] = await db.query(sql, values);

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Product not found"
            });
        }

        res.status(200).json({
            message: "Product updated successfully!"
        });

    } catch (error) {
        console.error("Error updating product:", error);

        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                message: "Product code already exists"
            });
        }

        res.status(500).json({
            message: "Failed to update product"
        });
    }
});

// DELETE - Delete Product
app.delete("/api/products/:id", async (req, res) => {
    try {
        const { id } = req.params;

        if (!Number.isInteger(Number(id)) || Number(id) <= 0) {
            return res.status(400).json({
                message: "Invalid product ID"
            });
        }

        const [result] = await db.query(
            "DELETE FROM products WHERE id = ?",
            [Number(id)]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Product not found"
            });
        }

        res.status(200).json({
            message: "Product deleted successfully!"
        });

    } catch (error) {
        console.error("Error deleting product:", error);

        if (error.code === "ER_ROW_IS_REFERENCED_2") {
            return res.status(409).json({
                message: "Cannot delete this product because it is used in sales records."
            });
        }

        res.status(500).json({
            message: "Failed to delete product"
        });
    }
});
// Test Route
app.get("/", (req, res) => {
    res.send("SmartPOS Backend API is Running!");
});

// Start Server
app.listen(PORT, () => {
    console.log(`SmartPOS Server running on port ${PORT}`);
});