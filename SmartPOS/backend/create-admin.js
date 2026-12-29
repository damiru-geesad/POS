const readline = require("node:readline");
const readlinePromises = require("node:readline/promises");
const bcrypt = require("bcrypt");
const db = require("./db");

const ADMIN_BOOTSTRAP_LOCK = "smartpos:create-admin";

async function promptHidden(prompt) {
    const input = process.stdin;
    const output = process.stdout;

    readline.emitKeypressEvents(input);
    input.setRawMode(true);
    input.resume();
    output.write(prompt);

    return new Promise((resolve, reject) => {
        let value = "";

        function cleanup() {
            input.removeListener("keypress", onKeypress);
            input.removeListener("end", onEnd);
            input.setRawMode(false);
            output.write("\n");
        }

        function onEnd() {
            cleanup();
            reject(new Error("Terminal input ended before the password was entered."));
        }

        function onKeypress(sequence, key) {
            if (key && key.ctrl && key.name === "c") {
                cleanup();
                reject(new Error("Admin creation was cancelled."));
                return;
            }

            if (key && (key.name === "return" || key.name === "enter")) {
                cleanup();
                resolve(value);
                return;
            }

            if (key && key.name === "backspace") {
                value = Array.from(value).slice(0, -1).join("");
                return;
            }

            if (
                sequence &&
                (!key || (!key.ctrl && !key.meta)) &&
                !/[\u0000-\u001f\u007f]/.test(sequence)
            ) {
                value += sequence;
            }
        }

        input.on("keypress", onKeypress);
        input.once("end", onEnd);
    });
}

async function promptForAdmin() {
    if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") {
        throw new Error("Run this command from an interactive terminal.");
    }

    const terminal = readlinePromises.createInterface({
        input: process.stdin,
        output: process.stdout
    });

    let fullName;
    let username;

    try {
        fullName = await terminal.question("Admin full name: ");
        username = await terminal.question("Admin username: ");
    } finally {
        terminal.close();
    }

    const password = await promptHidden("Admin password (input hidden): ");
    const normalizedName = fullName.trim();
    const normalizedUsername = username.trim();

    if (!normalizedName || !normalizedUsername || !password) {
        throw new Error("Full name, username, and password are required.");
    }

    if ([...password].length < 12) {
        throw new Error("Password must be at least 12 characters long.");
    }

    return {
        fullName: normalizedName,
        username: normalizedUsername,
        password
    };
}

async function createAdmin() {
    const admin = await promptForAdmin();
    const connection = await db.getConnection();
    let lockAcquired = false;
    let lockAcquisitionPending = false;
    let connectionDestroyed = false;

    try {
        lockAcquisitionPending = true;
        const [lockRows] = await connection.execute(
            "SELECT GET_LOCK(?, ?) AS lock_acquired",
            [ADMIN_BOOTSTRAP_LOCK, 30]
        );
        lockAcquisitionPending = false;
        lockAcquired = Number(lockRows[0].lock_acquired) === 1;

        if (!lockAcquired) {
            throw new Error("Could not acquire the Admin bootstrap lock.");
        }

        const [existingAdmins] = await connection.execute(
            "SELECT 1 FROM users WHERE role = ? LIMIT 1",
            ["admin"]
        );

        if (existingAdmins.length > 0) {
            throw new Error("An Admin account already exists; no account was created.");
        }

        const passwordHash = await bcrypt.hash(admin.password, 12);

        await connection.execute(
            `INSERT INTO users
                (full_name, username, password_hash, role, must_change_password)
             VALUES (?, ?, ?, ?, ?)`,
            [admin.fullName, admin.username, passwordHash, "admin", true]
        );
    } finally {
        try {
            if (lockAcquired || lockAcquisitionPending) {
                const [releaseRows] = await connection.execute(
                    "SELECT RELEASE_LOCK(?) AS lock_released",
                    [ADMIN_BOOTSTRAP_LOCK]
                );

                if (lockAcquired && Number(releaseRows[0].lock_released) !== 1) {
                    throw new Error("Could not release the Admin bootstrap lock.");
                }
            }
        } catch (error) {
            connection.destroy();
            connectionDestroyed = true;
            throw error;
        } finally {
            if (!connectionDestroyed) {
                connection.release();
            }
        }
    }

    console.log("Admin account created. Change the password at first sign-in.");
}

createAdmin()
    .catch((error) => {
        console.error(`Admin bootstrap failed: ${error.message}`);
        process.exitCode = 1;
    })
    .finally(async () => {
        await db.end();
    });
