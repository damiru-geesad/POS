const express = require("express");
const bcrypt = require("bcrypt");
const db = require("./db");
const authRouter = require("./auth");

const router = express.Router();
const MAX_FULL_NAME_LENGTH = 100;
const MAX_USERNAME_LENGTH = 50;
const MIN_PASSWORD_LENGTH = 12;
const MAX_BCRYPT_PASSWORD_BYTES = 72;

router.use(
    authRouter.requireAuthentication,
    authRouter.requirePasswordChangeComplete,
    authRouter.requireAdmin
);

router.get("/", async (req, res) => {
    try {
        const [users] = await db.execute(
            `SELECT id, full_name, username, role, created_at
             FROM users
             ORDER BY created_at DESC, id DESC`
        );

        return res.status(200).json(users);
    } catch (error) {
        console.error("User list lookup failed:", error.code || error.name);
        return res.status(500).json({
            message: "Unable to load users"
        });
    }
});

router.post("/cashiers", authRouter.requireFrontendOrigin, async (req, res) => {
    const body = req.body;
    const allowedFields = new Set(["full_name", "username", "password"]);

    if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        Object.keys(body).some((field) => !allowedFields.has(field))
    ) {
        return res.status(400).json({
            message: "Only full_name, username, and password are allowed"
        });
    }

    const fullName = typeof body.full_name === "string" ? body.full_name.trim() : "";
    const username = typeof body.username === "string" ? body.username.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!fullName || !username || !password) {
        return res.status(400).json({
            message: "Full name, username, and password are required"
        });
    }

    if (
        [...fullName].length > MAX_FULL_NAME_LENGTH ||
        [...username].length > MAX_USERNAME_LENGTH ||
        /[\u0000-\u001f\u007f]/.test(fullName) ||
        /[\u0000-\u001f\u007f]/.test(username)
    ) {
        return res.status(400).json({
            message: "Full name or username is invalid or too long"
        });
    }

    if ([...password].length < MIN_PASSWORD_LENGTH) {
        return res.status(400).json({
            message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`
        });
    }

    if (Buffer.byteLength(password, "utf8") > MAX_BCRYPT_PASSWORD_BYTES) {
        return res.status(400).json({
            message: "Password exceeds bcrypt's 72-byte limit"
        });
    }

    try {
        const [existingUsers] = await db.execute(
            "SELECT 1 FROM users WHERE username = ? LIMIT 1",
            [username]
        );

        if (existingUsers.length > 0) {
            return res.status(409).json({
                message: "Username already exists"
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);
        const [result] = await db.execute(
            `INSERT INTO users
                (full_name, username, password_hash, role, must_change_password)
             VALUES (?, ?, ?, ?, ?)`,
            [fullName, username, passwordHash, "cashier", true]
        );

        return res.status(201).json({
            id: result.insertId,
            full_name: fullName,
            username,
            role: "cashier"
        });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                message: "Username already exists"
            });
        }

        console.error("Cashier creation failed:", error.code || error.name);
        return res.status(500).json({
            message: "Unable to create cashier"
        });
    }
});

module.exports = router;
