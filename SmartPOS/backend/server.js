const express = require("express");
const cors = require("cors");
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = 5000;

// Middleware
app.use(express.json());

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

const db = require("./db");