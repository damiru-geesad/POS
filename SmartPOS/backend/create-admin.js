const readline = require("node:readline");
const bcrypt = require("bcrypt");
const db = require("./db");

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

    const terminal = readline.createInterface({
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
    const [existingAdmins] = await db.execute(
        "SELECT 1 FROM users WHERE role = ? LIMIT 1",
        ["admin"]
    );

    if (existingAdmins.length > 0) {
        throw new Error("An Admin account already exists; no account was created.");
    }

    const passwordHash = await bcrypt.hash(admin.password, 12);

    await db.execute(
        `INSERT INTO users
            (full_name, username, password_hash, role, must_change_password)
         VALUES (?, ?, ?, ?, ?)`,
        [admin.fullName, admin.username, passwordHash, "admin", true]
    );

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
