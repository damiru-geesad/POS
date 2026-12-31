const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const db = require("./db");

const router = express.Router();
const AUTH_COOKIE_NAME = "smartpos_auth";
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN;
const IS_PRODUCTION = process.env.NODE_ENV === "production";
const COOKIE_SAME_SITE = IS_PRODUCTION ? "None" : "Lax";
const BCRYPT_HASH_PATTERN = /^\$2[aby]\$(?:0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/;
const LOGIN_ATTEMPT_LIMIT = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_TRACKED_LOGIN_IPS = 10000;
const loginAttemptsByIp = new Map();

function requireFrontendOrigin(req, res, next) {
    if (!FRONTEND_ORIGIN || req.get("Origin") !== FRONTEND_ORIGIN) {
        return res.status(403).json({
            message: "Request origin is not allowed"
        });
    }

    next();
}

function getJwtSecret() {
    const secret = process.env.JWT_SECRET;

    return typeof secret === "string" && Buffer.byteLength(secret, "utf8") >= 32
        ? secret
        : null;
}

function respondAuthUnavailable(res) {
    console.error("Authentication unavailable: configure JWT_SECRET with at least 32 bytes.");
    return res.status(503).json({
        message: "Authentication service unavailable"
    });
}

function getCookieValue(req, cookieName) {
    const cookieHeader = req.headers.cookie;

    if (typeof cookieHeader !== "string") {
        return null;
    }

    for (const cookie of cookieHeader.split(";")) {
        const separator = cookie.indexOf("=");

        if (separator < 0 || cookie.slice(0, separator).trim() !== cookieName) {
            continue;
        }

        return cookie.slice(separator + 1).trim();
    }

    return null;
}

function setAuthCookie(res, token) {
    const payload = jwt.decode(token);
    const maxAge = payload && payload.exp
        ? Math.max(0, payload.exp - Math.floor(Date.now() / 1000))
        : 0;
    const cookieParts = [
        `${AUTH_COOKIE_NAME}=${token}`,
        "Path=/",
        "HttpOnly",
        `SameSite=${COOKIE_SAME_SITE}`,
        `Max-Age=${maxAge}`
    ];

    if (IS_PRODUCTION) {
        cookieParts.push("Secure");
    }

    res.append("Set-Cookie", cookieParts.join("; "));
}

function clearAuthCookie(res) {
    const cookieParts = [
        `${AUTH_COOKIE_NAME}=`,
        "Path=/",
        "HttpOnly",
        `SameSite=${COOKIE_SAME_SITE}`,
        "Max-Age=0",
        "Expires=Thu, 01 Jan 1970 00:00:00 GMT"
    ];

    if (IS_PRODUCTION) {
        cookieParts.push("Secure");
    }

    res.append("Set-Cookie", cookieParts.join("; "));
}

function limitLoginAttempts(req, res, next) {
    const now = Date.now();
    const ipAddress = req.ip || req.socket.remoteAddress || "unknown";
    let attempts = loginAttemptsByIp.get(ipAddress);

    if (!attempts || attempts.resetAt <= now) {
        if (loginAttemptsByIp.size >= MAX_TRACKED_LOGIN_IPS) {
            const oldestIp = loginAttemptsByIp.keys().next().value;
            if (oldestIp !== undefined) {
                loginAttemptsByIp.delete(oldestIp);
            }
        }

        attempts = {
            count: 0,
            resetAt: now + LOGIN_WINDOW_MS
        };
    }

    if (attempts.count >= LOGIN_ATTEMPT_LIMIT) {
        res.set("Retry-After", String(Math.ceil((attempts.resetAt - now) / 1000)));
        return res.status(429).json({
            message: "Too many login attempts. Try again later."
        });
    }

    attempts.count += 1;
    loginAttemptsByIp.set(ipAddress, attempts);
    next();
}

async function requireAuthentication(req, res, next) {
    const secret = getJwtSecret();

    if (!secret) {
        return respondAuthUnavailable(res);
    }

    const token = getCookieValue(req, AUTH_COOKIE_NAME);

    if (!token) {
        return res.status(401).json({
            message: "Authentication required"
        });
    }

    let payload;

    try {
        payload = jwt.verify(token, secret, {
            algorithms: ["HS256"]
        });
    } catch (error) {
        return res.status(401).json({
            message: "Authentication required"
        });
    }

    const userId = payload && typeof payload === "object"
        ? Number(payload.sub)
        : NaN;
    const tokenAuthVersion = payload && typeof payload === "object"
        ? payload.auth_version
        : null;

    if (
        !Number.isSafeInteger(userId) ||
        userId <= 0 ||
        !payload ||
        !Number.isSafeInteger(tokenAuthVersion) ||
        tokenAuthVersion < 0
    ) {
        return res.status(401).json({
            message: "Authentication required"
        });
    }

    let users;

    try {
        [users] = await db.execute(
            `SELECT id, role, must_change_password, auth_version
             FROM users
             WHERE id = ?
             LIMIT 1`,
            [userId]
        );
    } catch (error) {
        console.error("Authentication database lookup failed:", error.code || error.name);
        return res.status(500).json({
            message: "Unable to process authentication"
        });
    }

    const user = users[0];
    const authVersion = user ? Number(user.auth_version) : NaN;

    if (
        !user ||
        !Number.isSafeInteger(Number(user.id)) ||
        Number(user.id) <= 0 ||
        !["admin", "cashier"].includes(user.role) ||
        !Number.isSafeInteger(authVersion) ||
        authVersion < 0 ||
        tokenAuthVersion !== authVersion
    ) {
        return res.status(401).json({
            message: "Authentication required"
        });
    }

    req.auth = {
        userId: Number(user.id),
        role: user.role,
        mustChangePassword: Boolean(Number(user.must_change_password)),
        authVersion: authVersion
    };
    next();
}

function requirePasswordChangeComplete(req, res, next) {
    if (req.auth.mustChangePassword) {
        return res.status(403).json({
            message: "Password change required"
        });
    }

    next();
}

function requireBusinessAccess(req, res, next) {
    return requireAuthentication(req, res, () => {
        requirePasswordChangeComplete(req, res, next);
    });
}

function requireAdmin(req, res, next) {
    if (!req.auth) {
        return res.status(401).json({
            message: "Authentication required"
        });
    }

    if (req.auth.role !== "admin") {
        return res.status(403).json({
            message: "Admin access required"
        });
    }

    next();
}

router.post("/login", requireFrontendOrigin, limitLoginAttempts, async (req, res) => {
    const requestBody = req.body;
    const username = requestBody && typeof requestBody.username === "string"
        ? requestBody.username.trim()
        : "";
    const password = requestBody && typeof requestBody.password === "string"
        ? requestBody.password
        : "";

    if (!username || !password) {
        return res.status(400).json({
            message: "Username and password are required"
        });
    }

    const secret = getJwtSecret();

    if (!secret) {
        return respondAuthUnavailable(res);
    }

    let users;

    try {
        [users] = await db.execute(
            `SELECT id, full_name, username, password_hash, must_change_password, role, auth_version
             FROM users
             WHERE username = ?
             LIMIT 1`,
            [username]
        );
    } catch (error) {
        console.error("Login database lookup failed:", error.code || error.name);
        return res.status(500).json({
            message: "Unable to process login"
        });
    }

    const user = users[0];
    const authVersion = user ? Number(user.auth_version) : NaN;

    if (
        !user ||
        typeof user.password_hash !== "string" ||
        !BCRYPT_HASH_PATTERN.test(user.password_hash) ||
        !["admin", "cashier"].includes(user.role) ||
        !Number.isSafeInteger(Number(user.id)) ||
        Number(user.id) <= 0 ||
        !Number.isSafeInteger(authVersion) ||
        authVersion < 0
    ) {
        return res.status(401).json({
            message: "Invalid username or password"
        });
    }

    let passwordMatches = false;

    try {
        passwordMatches = await bcrypt.compare(password, user.password_hash);
    } catch (error) {
        passwordMatches = false;
    }

    if (!passwordMatches) {
        return res.status(401).json({
            message: "Invalid username or password"
        });
    }

    let token;

    try {
        token = jwt.sign(
            { role: user.role, auth_version: authVersion },
            secret,
            {
                algorithm: "HS256",
                subject: String(user.id),
                expiresIn: process.env.JWT_EXPIRES_IN || "15m"
            }
        );
    } catch (error) {
        console.error("JWT issuance failed:", error.name);
        return res.status(503).json({
            message: "Authentication service unavailable"
        });
    }

    setAuthCookie(res, token);
    return res.status(200).json({
        message: "Login successful"
    });
});

router.post("/logout", requireFrontendOrigin, requireAuthentication, async (req, res) => {
    let result;

    try {
        [result] = await db.execute(
            `UPDATE users
             SET auth_version = auth_version + 1
             WHERE id = ?`,
            [req.auth.userId]
        );
    } catch (error) {
        console.error("Logout failed:", error.code || error.name);
        clearAuthCookie(res);
        return res.status(500).json({
            message: "Unable to complete logout; server-side session revocation could not be completed"
        });
    }

    if (result.affectedRows !== 1) {
        console.error("Logout failed: authenticated user was not updated.");
        clearAuthCookie(res);
        return res.status(500).json({
            message: "Unable to complete logout; server-side session revocation could not be completed"
        });
    }

    clearAuthCookie(res);
    return res.status(200).json({
        message: "Logged out"
    });
});

router.get("/me", requireAuthentication, async (req, res) => {
    try {
        const [users] = await db.execute(
            `SELECT id, full_name, username, role, must_change_password
             FROM users
             WHERE id = ?
             LIMIT 1`,
            [req.auth.userId]
        );
        const user = users[0];

        if (!user) {
            return res.status(401).json({
                message: "Authentication required"
            });
        }

        return res.status(200).json({
            id: user.id,
            full_name: user.full_name,
            username: user.username,
            role: user.role,
            must_change_password: Boolean(Number(user.must_change_password))
        });
    } catch (error) {
        console.error("Authenticated user lookup failed:", error.code || error.name);
        return res.status(500).json({
            message: "Unable to load authenticated user"
        });
    }
});

router.post(
    "/change-password",
    requireFrontendOrigin,
    requireAuthentication,
    async (req, res) => {
        const requestBody = req.body;
        const currentPassword = requestBody && typeof requestBody.currentPassword === "string"
            ? requestBody.currentPassword
            : "";
        const newPassword = requestBody && typeof requestBody.newPassword === "string"
            ? requestBody.newPassword
            : "";

        if (!currentPassword || !newPassword) {
            return res.status(400).json({
                message: "Current and new passwords are required"
            });
        }

        if ([...newPassword].length < 12) {
            return res.status(400).json({
                message: "New password must be at least 12 characters long"
            });
        }

        if (Buffer.byteLength(newPassword, "utf8") > 72) {
            return res.status(400).json({
                message: "New password exceeds bcrypt's 72-byte limit"
            });
        }

        try {
            const [users] = await db.execute(
                "SELECT password_hash FROM users WHERE id = ? LIMIT 1",
                [req.auth.userId]
            );
            const user = users[0];

            if (
                !user ||
                typeof user.password_hash !== "string" ||
                !BCRYPT_HASH_PATTERN.test(user.password_hash)
            ) {
                return res.status(401).json({
                    message: "Current password is incorrect"
                });
            }

            let currentPasswordMatches = false;

            try {
                currentPasswordMatches = await bcrypt.compare(
                    currentPassword,
                    user.password_hash
                );
            } catch (error) {
                currentPasswordMatches = false;
            }

            if (!currentPasswordMatches) {
                return res.status(401).json({
                    message: "Current password is incorrect"
                });
            }

            const passwordHash = await bcrypt.hash(newPassword, 12);
            const [updateResult] = await db.execute(
                `UPDATE users
                 SET password_hash = ?, must_change_password = FALSE,
                     auth_version = auth_version + 1
                 WHERE id = ? AND auth_version = ?`,
                [passwordHash, req.auth.userId, req.auth.authVersion]
            );

            if (updateResult.affectedRows !== 1) {
                return res.status(401).json({
                    message: "Authentication required"
                });
            }

            const authVersion = req.auth.authVersion + 1;
            let token;

            try {
                token = jwt.sign(
                    { role: req.auth.role, auth_version: authVersion },
                    getJwtSecret(),
                    {
                        algorithm: "HS256",
                        subject: String(req.auth.userId),
                        expiresIn: process.env.JWT_EXPIRES_IN || "15m"
                    }
                );
            } catch (error) {
                console.error("JWT refresh after password change failed:", error.name);
                clearAuthCookie(res);
                return res.status(503).json({
                    message: "Authentication service unavailable"
                });
            }

            setAuthCookie(res, token);
            return res.status(200).json({
                message: "Password changed successfully"
            });
        } catch (error) {
            console.error("Password change failed:", error.code || error.name);
            return res.status(500).json({
                message: "Unable to change password"
            });
        }
    }
);

router.requireBusinessAccess = requireBusinessAccess;
router.requireAuthentication = requireAuthentication;
router.requirePasswordChangeComplete = requirePasswordChangeComplete;
router.requireFrontendOrigin = requireFrontendOrigin;
router.requireAdmin = requireAdmin;

module.exports = router;
