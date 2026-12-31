
const SMARTPOS_API_BASE_URL = "http://localhost:5000/api";
const SMARTPOS_API_ORIGIN = new URL(SMARTPOS_API_BASE_URL).origin;
const smartposNativeFetch = window.fetch.bind(window);
let smartposAuthReady = Promise.resolve();

window.fetch = function(resource, options) {
    let requestUrl;

    try {
        requestUrl = new URL(
            typeof resource === "string" ? resource : resource.url,
            window.location.href
        );
    } catch (error) {
        return smartposNativeFetch(resource, options);
    }

    if (requestUrl.origin !== SMARTPOS_API_ORIGIN) {
        return smartposNativeFetch(resource, options);
    }

    const requestOptions = Object.assign({}, options || {}, {
        credentials: "include"
    });

    return smartposAuthReady.then(function() {
        return smartposNativeFetch(resource, requestOptions);
    });
};

function createSmartPOSAuthOverlay() {
    const overlay = document.createElement("div");
    overlay.className = "smartpos-auth-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "smartposAuthTitle");
    document.body.appendChild(overlay);
    return overlay;
}

function promptForSmartPOSAuth(overlay, mode, message) {
    const isPasswordChange = mode === "password-change";
    const fields = isPasswordChange
        ? `<label>Current password<input name="currentPassword" type="password" autocomplete="current-password" required></label>
            <label>New password<input name="newPassword" type="password" autocomplete="new-password" required></label>
            <label>Confirm new password<input name="confirmPassword" type="password" autocomplete="new-password" required></label>`
        : `<label>Username<input name="username" type="text" autocomplete="username" required></label>
            <label>Password<input name="password" type="password" autocomplete="current-password" required></label>`;
    const title = isPasswordChange ? "Change your password" : "Sign in to SmartPOS";
    const buttonText = isPasswordChange ? "Change password" : "Sign in";

    overlay.innerHTML = `
        <section class="smartpos-auth-card">
            <h1 id="smartposAuthTitle">${title}</h1>
            <p class="smartpos-auth-message" role="alert"></p>
            <form class="smartpos-auth-form">
                ${fields}
                <button type="submit">${buttonText}</button>
            </form>
        </section>
    `;
    overlay.querySelector(".smartpos-auth-message").textContent = message || "";

    const form = overlay.querySelector("form");
    const firstInput = form.querySelector("input");
    firstInput.focus();

    return new Promise(function(resolve) {
        form.addEventListener("submit", function(event) {
            event.preventDefault();
            overlay.querySelector(".smartpos-auth-message").textContent = "";
            const formData = new FormData(form);
            resolve({
                username: formData.get("username"),
                password: formData.get("password"),
                currentPassword: formData.get("currentPassword"),
                newPassword: formData.get("newPassword"),
                confirmPassword: formData.get("confirmPassword")
            });
        }, { once: true });
    });
}

async function getSmartPOSResponseMessage(response, fallback) {
    try {
        const body = await response.json();
        return body && typeof body.message === "string" ? body.message : fallback;
    } catch (error) {
        return fallback;
    }
}

async function loadSmartPOSAuthUser() {
    const response = await smartposNativeFetch(
        `${SMARTPOS_API_BASE_URL}/auth/me`,
        { credentials: "include" }
    );

    if (response.status === 401) {
        return null;
    }

    if (!response.ok) {
        throw new Error(await getSmartPOSResponseMessage(
            response,
            "Unable to verify your SmartPOS session."
        ));
    }

    return response.json();
}

async function authenticateSmartPOS(overlay) {
    let message = "";

    while (true) {
        let user = null;

        try {
            user = await loadSmartPOSAuthUser();
        } catch (error) {
            if (!message) {
                message = error.message;
            }
        }

        if (!user) {
            const credentials = await promptForSmartPOSAuth(overlay, "login", message);
            message = "";
            let response;

            try {
                response = await smartposNativeFetch(
                    `${SMARTPOS_API_BASE_URL}/auth/login`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        credentials: "include",
                        body: JSON.stringify({
                            username: credentials.username,
                            password: credentials.password
                        })
                    }
                );
            } catch (error) {
                message = "Unable to connect to the SmartPOS authentication service.";
                continue;
            }

            if (!response.ok) {
                message = await getSmartPOSResponseMessage(
                    response,
                    "Unable to sign in."
                );
            } else {
                message = "";
            }

            continue;
        }

        if (!user.must_change_password) {
            return user;
        }

        const passwordChange = await promptForSmartPOSAuth(
            overlay,
            "password-change",
            message
        );
        message = "";

        if (passwordChange.newPassword !== passwordChange.confirmPassword) {
            message = "The new passwords do not match.";
            continue;
        }

        try {
            const response = await smartposNativeFetch(
                `${SMARTPOS_API_BASE_URL}/auth/change-password`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "include",
                    body: JSON.stringify({
                        currentPassword: passwordChange.currentPassword,
                        newPassword: passwordChange.newPassword
                    })
                }
            );

            if (!response.ok) {
                message = await getSmartPOSResponseMessage(
                    response,
                    "Unable to change your password."
                );
            } else {
                message = "";
            }
        } catch (error) {
            message = "Unable to connect to the SmartPOS authentication service.";
        }
    }
}

function applySmartPOSUser(user) {
    const isAdmin = user.role === "admin";
    const adminPages = new Set([
        "index.html",
        "products.html",
        "inventory.html",
        "reports.html",
        "transactions.html",
        "settings.html",
        "users.html"
    ]);
    const currentPage = window.location.pathname.split("/").pop().toLowerCase() || "index.html";

    document.querySelectorAll(".profile").forEach(function(profile) {
        const displayName = user.full_name || user.username;
        const name = profile.querySelector("span");
        const avatar = profile.querySelector(".avatar");
        const logoutButton = document.createElement("button");

        if (name) {
            name.textContent = `${displayName} (${user.role})`;
        }

        if (avatar) {
            avatar.textContent = String(displayName || "U").charAt(0).toUpperCase();
        }

        logoutButton.className = "smartpos-logout-button";
        logoutButton.type = "button";
        logoutButton.textContent = "Log out";
        logoutButton.addEventListener("click", async function() {
            logoutButton.disabled = true;

            try {
                const response = await smartposNativeFetch(
                    `${SMARTPOS_API_BASE_URL}/auth/logout`,
                    {
                        method: "POST",
                        credentials: "include"
                    }
                );

                if (!response.ok) {
                    window.alert(await getSmartPOSResponseMessage(
                        response,
                        "Unable to complete logout."
                    ));
                }

                window.location.reload();
            } catch (error) {
                logoutButton.disabled = false;
                window.alert("Unable to connect to the SmartPOS authentication service.");
            }
        });
        profile.appendChild(logoutButton);
    });

    if (isAdmin) {
        const menu = document.querySelector(".sidebar > .menu");
        const settingsLink = document.querySelector(".sidebar a[href$='settings.html']");

        if (menu && settingsLink) {
            const usersMenuItem = document.createElement("li");
            const usersLink = document.createElement("a");
            const usersIcon = document.createElement("i");
            const usersLabel = document.createElement("span");
            const usersUrl = new URL(settingsLink.href);

            usersUrl.pathname = usersUrl.pathname.replace(/settings\.html$/i, "users.html");
            usersLink.href = usersUrl.href;
            usersIcon.className = "fa-solid fa-users";
            usersLabel.textContent = "User Management";
            usersLink.append(usersIcon, usersLabel);

            if (currentPage === "users.html") {
                usersMenuItem.classList.add("active");
            }

            usersMenuItem.appendChild(usersLink);
            menu.appendChild(usersMenuItem);
        }

        return;
    }

    document.querySelectorAll(".menu a").forEach(function(link) {
        const pageName = new URL(link.href, window.location.href)
            .pathname
            .split("/")
            .pop()
            .toLowerCase();

        if (adminPages.has(pageName)) {
            const menuItem = link.closest("li");
            if (menuItem) {
                menuItem.hidden = true;
            }
        }
    });

    if (adminPages.has(currentPage)) {
        const posLink = Array.from(document.querySelectorAll(".menu a")).find(function(link) {
            return new URL(link.href, window.location.href)
                .pathname
                .split("/")
                .pop()
                .toLowerCase() === "pos.html";
        });

        if (posLink) {
            window.location.replace(posLink.href);
        }
    }
}

const smartposAuthOverlay = createSmartPOSAuthOverlay();
smartposAuthReady = authenticateSmartPOS(smartposAuthOverlay).then(function(user) {
    applySmartPOSUser(user);
    smartposAuthOverlay.remove();
    return user;
});

const SMARTPOS_DEFAULT_SETTINGS = {
    shopName: "SmartPOS General Shop",
    address: "",
    phone: "",
    email: "",
    currency: "LKR",
    taxRate: 0,
    lowStockAlertLevel: 10,
    receiptHeader: "Sales Receipt",
    receiptFooter: "Thank you for shopping with us!",
    showShopDetailsOnReceipt: true,
    theme: "light"
};

function getSmartPOSSettings() {
    let savedSettings;

    try {
        const storedSettings = localStorage.getItem("settings");
        savedSettings = storedSettings ? JSON.parse(storedSettings) : {};
    } catch (error) {
        console.error('Unable to parse the "settings" item in localStorage.', error);
        return Object.assign({}, SMARTPOS_DEFAULT_SETTINGS);
    }

    if (!savedSettings || typeof savedSettings !== "object" || Array.isArray(savedSettings)) {
        console.error('The "settings" item in localStorage must contain an object.');
        return Object.assign({}, SMARTPOS_DEFAULT_SETTINGS);
    }

    const settings = Object.assign({}, SMARTPOS_DEFAULT_SETTINGS, savedSettings);
    const taxRate = Number(settings.taxRate);
    const lowStockAlertLevel = Number(settings.lowStockAlertLevel);

    settings.shopName = typeof settings.shopName === "string"
        ? settings.shopName
        : SMARTPOS_DEFAULT_SETTINGS.shopName;
    settings.address = typeof settings.address === "string" ? settings.address : "";
    settings.phone = typeof settings.phone === "string" ? settings.phone : "";
    settings.email = typeof settings.email === "string" ? settings.email : "";
    settings.currency = ["LKR", "USD"].includes(settings.currency) ? settings.currency : "LKR";
    settings.taxRate = Number.isFinite(taxRate) && taxRate >= 0 && taxRate <= 100
        ? taxRate
        : SMARTPOS_DEFAULT_SETTINGS.taxRate;
    settings.lowStockAlertLevel = Number.isInteger(lowStockAlertLevel) && lowStockAlertLevel >= 0
        ? lowStockAlertLevel
        : SMARTPOS_DEFAULT_SETTINGS.lowStockAlertLevel;
    settings.receiptHeader = typeof settings.receiptHeader === "string"
        ? settings.receiptHeader
        : SMARTPOS_DEFAULT_SETTINGS.receiptHeader;
    settings.receiptFooter = typeof settings.receiptFooter === "string"
        ? settings.receiptFooter
        : SMARTPOS_DEFAULT_SETTINGS.receiptFooter;
    settings.showShopDetailsOnReceipt = typeof settings.showShopDetailsOnReceipt === "boolean"
        ? settings.showShopDetailsOnReceipt
        : SMARTPOS_DEFAULT_SETTINGS.showShopDetailsOnReceipt;
    settings.theme = ["light", "dark"].includes(settings.theme) ? settings.theme : "light";

    return settings;
}

function getSmartPOSLowStockThreshold() {
    return getSmartPOSSettings().lowStockAlertLevel;
}

function applySmartPOSTheme() {
    document.body.classList.toggle("dark-mode", getSmartPOSSettings().theme === "dark");
}

applySmartPOSTheme();

window.addEventListener("storage", function(event) {
    if (event.key === "settings" || event.key === null) {
        applySmartPOSTheme();
    }
});


// Product Page - Database API

const productTableBody = document.getElementById("productTableBody");

if (productTableBody) {

    const API_URL = "http://localhost:5000/api/products";

    const addProductBtn = document.getElementById("addProductBtn");
    const productModal = document.getElementById("productModal");
    const closeModalBtn = document.getElementById("closeModalBtn");
    const productForm = document.getElementById("productForm");
    const saveProductBtn = document.getElementById("saveProductBtn");

    const productSearch = document.getElementById("productSearch");
    const categoryFilter = document.getElementById("categoryFilter");
    const barcodeInput = document.getElementById("barcodeInput");

    let editingRow = null;


    // Load Products from Database

    async function loadProducts() {

        try {

            const response = await fetch(API_URL);

            if (!response.ok) {
                throw new Error("Failed to load products");
            }

            const products = await response.json();

            productTableBody.innerHTML = "";

            products.forEach(function(product) {

                const newRow = document.createElement("tr");

                newRow.dataset.id = product.id;

                const values = [
                    product.product_code || "",
                    product.product_name || "",
                    product.barcode || "",
                    product.category || "",
                    "Rs. " + Number(product.price).toFixed(2),
                    product.quantity
                ];

                values.forEach(function(value) {

                    const cell = document.createElement("td");

                    cell.textContent = value;

                    newRow.appendChild(cell);

                });

                const actionCell = document.createElement("td");

                actionCell.innerHTML = `
                    <button class="edit-btn" title="Edit Product">
                        <i class="fa-solid fa-pen"></i>
                    </button>

                    <button class="delete-btn" title="Delete Product">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                `;

                newRow.appendChild(actionCell);

                productTableBody.appendChild(newRow);

            });

            filterProducts();

        } catch (error) {

            console.error("Error loading products:", error);

            alert("Unable to load products from database.");

        }

    }


    // Open Add Product Modal

    addProductBtn.addEventListener("click", function() {

        editingRow = null;

        productForm.reset();

        saveProductBtn.textContent = "Add Product";

        productModal.style.display = "flex";

    });


    // Close Product Modal

    closeModalBtn.addEventListener("click", function() {

        productModal.style.display = "none";

        productForm.reset();

        editingRow = null;

        saveProductBtn.textContent = "Add Product";

    });


    // Add / Update Product

    productForm.addEventListener("submit", async function(event) {

        event.preventDefault();

        const name = document.getElementById("productName").value.trim();
        const code = document.getElementById("productCode").value.trim();
        const barcode = document.getElementById("productBarcode").value.trim();
        const category = document.getElementById("productCategory").value;

        const price = Number(document.getElementById("productPrice").value);

        const quantity = Number(document.getElementById("productQuantity").value);


        const productData = {

            product_name: name,
            product_code: code,
            barcode: barcode,
            category: category,
            price: price,
            quantity: quantity

        };


        try {

            let response;

            if (editingRow) {

                const productId = editingRow.dataset.id;

                response = await fetch(`${API_URL}/${productId}`, {

                    method: "PUT",

                    headers: {
                        "Content-Type": "application/json"
                    },

                    body: JSON.stringify(productData)

                });

            } else {

                response = await fetch(API_URL, {

                    method: "POST",

                    headers: {
                        "Content-Type": "application/json"
                    },

                    body: JSON.stringify(productData)

                });

            }


            const result = await response.json();

            if (!response.ok) {

                throw new Error(result.message || "Product operation failed");

            }


            alert(result.message);

            productForm.reset();

            editingRow = null;

            saveProductBtn.textContent = "Add Product";

            productModal.style.display = "none";

            await loadProducts();

        } catch (error) {

            console.error("Error saving product:", error);

            alert(error.message);

        }

    });


    // Delete Product

    productTableBody.addEventListener("click", async function(event) {

        const deleteBtn = event.target.closest(".delete-btn");

        if (!deleteBtn) return;

        const row = deleteBtn.closest("tr");

        const productId = row.dataset.id;

        const confirmDelete = confirm(
            "Are you sure you want to delete this product?"
        );

        if (!confirmDelete) return;


        try {

            const response = await fetch(`${API_URL}/${productId}`, {

                method: "DELETE"

            });

            const result = await response.json();

            if (!response.ok) {

                throw new Error(result.message || "Failed to delete product");

            }

            alert(result.message);

            await loadProducts();

        } catch (error) {

            console.error("Error deleting product:", error);

            alert(error.message);

        }

    });


    // Edit Product

    productTableBody.addEventListener("click", function(event) {

        const editBtn = event.target.closest(".edit-btn");

        if (!editBtn) return;

        editingRow = editBtn.closest("tr");

        const cells = editingRow.querySelectorAll("td");

        document.getElementById("productCode").value = cells[0].textContent;

        document.getElementById("productName").value = cells[1].textContent;

        document.getElementById("productBarcode").value = cells[2].textContent;

        document.getElementById("productCategory").value = cells[3].textContent;

        document.getElementById("productPrice").value =
            cells[4].textContent.replace("Rs.", "").trim();

        document.getElementById("productQuantity").value = cells[5].textContent;


        saveProductBtn.textContent = "Update Product";

        productModal.style.display = "flex";

    });


    // Search and Category Filter

    function filterProducts() {

        const searchValue = productSearch.value.toLowerCase();

        const selectedCategory = categoryFilter.value;

        const rows = productTableBody.querySelectorAll("tr");

        rows.forEach(function(row) {

            const productCode = row.cells[0].textContent.toLowerCase();

            const productName = row.cells[1].textContent.toLowerCase();

            const productBarcode = row.cells[2].textContent.toLowerCase();

            const productCategory = row.cells[3].textContent;


            const matchesSearch =

                productName.includes(searchValue) ||

                productCode.includes(searchValue) ||

                productBarcode.includes(searchValue);


            const matchesCategory =

                selectedCategory === "" ||

                productCategory === selectedCategory;


            row.style.display =

                matchesSearch && matchesCategory ? "" : "none";

        });

    }


    productSearch.addEventListener("input", filterProducts);

    categoryFilter.addEventListener("change", filterProducts);


    // Barcode Search

    if (barcodeInput) {

        barcodeInput.addEventListener("keydown", function(event) {

            if (event.key === "Enter") {

                event.preventDefault();

                const barcode = barcodeInput.value.trim();

                const rows = productTableBody.querySelectorAll("tr");

                let productFound = false;


                rows.forEach(function(row) {

                    const productBarcode = row.cells[2].textContent.trim();

                    if (productBarcode === barcode) {

                        productFound = true;

                        const productName = row.cells[1].textContent;

                        const productPrice = row.cells[4].textContent;

                        alert(
                            "Product Found!\n" +
                            "Name: " + productName + "\n" +
                            "Price: " + productPrice
                        );

                    }

                });


                if (!productFound) {

                    alert("Product Not Found!");

                }

                barcodeInput.value = "";

            }

        });

    }


    // Initial Load

    loadProducts();

}



// POS Page - Load Products from MySQL Database

const posProductList = document.getElementById("posProductList");
const posSearch = document.getElementById("posSearch");
let posProducts = [];

function filterPOSProducts() {
    if (!posSearch || !posProductList) {
        return;
    }

    const searchValue = posSearch.value.toLowerCase();
    const productCards = posProductList.querySelectorAll(".pos-product-card");

    productCards.forEach(function(card) {
        const productName = card.querySelector("h4").textContent.toLocaleLowerCase();
        const productCode = card.querySelector("p").textContent.toLocaleLowerCase();

        card.style.display = productName.includes(searchValue) ||
            productCode.includes(searchValue)
            ? ""
            : "none";
    });
}

async function loadPOSProducts() {
    if (!posProductList) {
        return false;
    }

    try {
        const response = await fetch("http://localhost:5000/api/pos/products");

        if (!response.ok) {
            throw new Error("Failed to load products");
        }

        const products = await response.json();
        posProducts = products;
        posProductList.innerHTML = "";

        if (products.length === 0) {
            posProductList.innerHTML = "<p>No products available.</p>";
            return true;
        }

        products.forEach(function(product) {
            const productCard = document.createElement("div");
            productCard.classList.add("pos-product-card");
            productCard.dataset.code = product.product_code;

            const productName = document.createElement("h4");
            productName.textContent = product.product_name;

            const productCode = document.createElement("p");
            productCode.textContent = product.product_code;

            const productPrice = document.createElement("h3");
            productPrice.textContent = `Rs. ${Number(product.price).toFixed(2)}`;

            const productStock = document.createElement("p");
            productStock.textContent = `Stock: ${product.quantity}`;

            const addButton = document.createElement("button");
            addButton.type = "button";
            addButton.className = "add-to-cart-btn";

            const addIcon = document.createElement("i");
            addIcon.className = "fa-solid fa-plus";
            addIcon.setAttribute("aria-hidden", "true");
            addButton.append(addIcon, document.createTextNode(" Add to Cart"));

            productCard.append(
                productName,
                productCode,
                productPrice,
                productStock,
                addButton
            );

            posProductList.appendChild(productCard);
        });

        filterPOSProducts();
        return true;
    } catch (error) {
        console.error("Error loading POS products:", error);
        posProductList.innerHTML = "<p>Unable to load products.</p>";
        return false;
    }
}

if (posProductList) {
    loadPOSProducts();
}

if(posSearch && posProductList){
    posSearch.addEventListener("input", filterPOSProducts);
}


// POS Page - shopping cart

if (posProductList){
    let cart = [];
    let paymentInProgress = false;

    const cartItems = document.getElementById("cartItems");
    const cartCount = document.getElementById("cartCount");
    const cartSubtotal = document.getElementById("cartSubtotal");
    const cartTotal = document.getElementById("cartTotal");
    const discountInput = document.getElementById("discountInput");
    const checkoutBtn = document.getElementById("checkoutBtn");
    const checkoutModal = document.getElementById("checkoutModal");
    const closeCheckoutBtn = document.getElementById("closeCheckoutBtn");
    const receiptModal = document.getElementById("receiptModal");
    const receiptContent = document.getElementById("receiptContent");
    const printReceiptBtn = document.getElementById("printReceiptBtn");
    const closeReceiptBtn = document.getElementById("closeReceiptBtn");

    const checkoutTotal = document.getElementById("checkoutTotal");
    const cashReceived = document.getElementById("cashReceived");
    const cashBalance = document.getElementById("cashBalance");

    function formatReceiptMoney(amount, currency) {
        const value = Number(amount);
        const currencyPrefix = currency === "USD" ? "$" : "Rs. ";
        return currencyPrefix + (Number.isFinite(value) ? value : 0).toFixed(2);
    }

    function addReceiptInfoRow(container, label, value) {
        const row = document.createElement("div");
        row.className = "receipt-info-row";

        const labelElement = document.createElement("span");
        labelElement.textContent = label;

        const valueElement = document.createElement("strong");
        valueElement.textContent = value;

        row.appendChild(labelElement);
        row.appendChild(valueElement);
        container.appendChild(row);
    }

    function renderReceipt(sale) {
        const settings = getSmartPOSSettings();
        const showShopDetails = settings.showShopDetailsOnReceipt;
        receiptContent.innerHTML = "";

        const shopHeader = document.createElement("header");
        shopHeader.className = "receipt-shop-header";

        const shopName = document.createElement("h1");
        shopName.id = "receiptShopName";
        shopName.textContent = settings.shopName.trim() || SMARTPOS_DEFAULT_SETTINGS.shopName;
        shopName.hidden = !showShopDetails;

        const receiptLabel = document.createElement("p");
        receiptLabel.textContent = settings.receiptHeader.trim() || "Sales Receipt";

        shopHeader.appendChild(shopName);
        shopHeader.appendChild(receiptLabel);

        if (showShopDetails) {
            const shopDetails = [settings.address, settings.phone, settings.email]
                .map(function(value) {
                    return value.trim();
                })
                .filter(Boolean);

            if (shopDetails.length > 0) {
                const detailsElement = document.createElement("p");
                detailsElement.className = "receipt-shop-details";
                detailsElement.textContent = shopDetails.join(" | ");
                shopHeader.appendChild(detailsElement);
            }
        }

        receiptContent.appendChild(shopHeader);
        if (showShopDetails) {
            receiptContent.setAttribute("aria-labelledby", "receiptShopName");
            receiptContent.removeAttribute("aria-label");
        } else {
            receiptContent.removeAttribute("aria-labelledby");
            receiptContent.setAttribute("aria-label", receiptLabel.textContent);
        }

        const receiptInfo = document.createElement("div");
        receiptInfo.className = "receipt-info";
        const receiptDate = new Date(sale.created_at || sale.date);

        addReceiptInfoRow(receiptInfo, "Invoice", "#" + sale.invoiceId);
        addReceiptInfoRow(
            receiptInfo,
            "Date & time",
            Number.isNaN(receiptDate.getTime()) ? "Unknown date" : receiptDate.toLocaleString()
        );
        receiptContent.appendChild(receiptInfo);

        const itemsTable = document.createElement("table");
        itemsTable.className = "receipt-items";

        const tableHead = document.createElement("thead");
        const headingRow = document.createElement("tr");
        ["Product", "Qty", "Unit price", "Amount"].forEach(function(heading) {
            const cell = document.createElement("th");
            cell.textContent = heading;
            headingRow.appendChild(cell);
        });
        tableHead.appendChild(headingRow);
        itemsTable.appendChild(tableHead);

        const tableBody = document.createElement("tbody");
        sale.items.forEach(function(item) {
            const itemRow = document.createElement("tr");
            const productName = document.createElement("td");
            productName.textContent = item.name || item.code || "Product";
            itemRow.appendChild(productName);

            const quantity = document.createElement("td");
            quantity.textContent = String(item.quantity);
            itemRow.appendChild(quantity);

            const unitPrice = document.createElement("td");
            unitPrice.textContent = formatReceiptMoney(item.price, settings.currency);
            itemRow.appendChild(unitPrice);

            const lineTotal = document.createElement("td");
            lineTotal.textContent = formatReceiptMoney(
                item.subtotal !== undefined
                    ? item.subtotal
                    : Number(item.price) * Number(item.quantity),
                settings.currency
            );
            itemRow.appendChild(lineTotal);
            tableBody.appendChild(itemRow);
        });
        itemsTable.appendChild(tableBody);
        receiptContent.appendChild(itemsTable);

        const totals = document.createElement("div");
        totals.className = "receipt-totals";
        addReceiptInfoRow(totals, "Subtotal", formatReceiptMoney(sale.subtotal, settings.currency));
        addReceiptInfoRow(totals, "Discount", formatReceiptMoney(sale.discount, settings.currency));
        if (sale.tax !== undefined && sale.tax !== null) {
            addReceiptInfoRow(totals, "Tax", formatReceiptMoney(sale.tax, settings.currency));
        }
        addReceiptInfoRow(totals, "Total", formatReceiptMoney(sale.total, settings.currency));
        addReceiptInfoRow(
            totals,
            "Cash received",
            formatReceiptMoney(sale.cashReceived, settings.currency)
        );
        addReceiptInfoRow(totals, "Change", formatReceiptMoney(sale.change, settings.currency));
        receiptContent.appendChild(totals);

        if (settings.receiptFooter.trim()) {
            const receiptFooter = document.createElement("p");
            receiptFooter.className = "receipt-footer";
            receiptFooter.textContent = settings.receiptFooter;
            receiptContent.appendChild(receiptFooter);
        }
    }

    if (printReceiptBtn) {
        printReceiptBtn.addEventListener("click", function() {
            document.body.classList.add("printing-receipt");
            try {
                window.print();
            } finally {
                document.body.classList.remove("printing-receipt");
            }
        });
    }

    if (closeReceiptBtn) {
        closeReceiptBtn.addEventListener("click", function() {
            receiptModal.style.display = "none";
        });
    }

    posProductList.addEventListener("click", function(event){

        const addButton = event.target.closest(".add-to-cart-btn");
        if(!addButton) return;

        const productCard = addButton.closest(".pos-product-card");
        const productCode = productCard.dataset.code;
        const product = posProducts.find(function(items) {
    return items.product_code === productCode;
});
        if(!product) return;

        const existingItem = cart.find(function(item){
            return item.code === productCode;
        });

        const stock = Number(product.quantity);

        if(existingItem){

            if(existingItem.quantity >= stock){
                alert("Not enough stock!");
                return;
            }

            existingItem.quantity++;

        }else{

            if(stock <= 0){
                alert("Product is out of stock!");
                return;
            }
            console.log("Product Price:", product.price);
            console.log("Converted Price:", Number(String(product.price).replace(/[^0-9.]/g, "")));


            const price = Number(
                String(product.price).replace("Rs.", "").replace(/,/g, "").trim()
            );

            if (isNaN(price)) {
                alert("Invalid product price!");
                return;
            }
            console.log("Product Price:", product.price);
            console.log("Converted Price:", price);
           cart.push({
    code: product.product_code,
    name: product.product_name,
    price: price,
    quantity: 1
});
           
        }
            displayCart();
    });

    function displayCart(){
        cartItems.innerHTML = "";

        let subtotal = 0;
        let totalQuantity = 0;

        if(cart.length === 0){

            cartItems.innerHTML = `
                <div class = "empty-cart">
                    <i class="fa-solid fa-cart-shopping"></i>
                    <p>Your cart is empty</p>
                </div>
            `;
        }

        cart.forEach(function(item){

            const itemTotal = item.price * item.quantity;

            subtotal += itemTotal;
            totalQuantity +=item.quantity;

            console.log("Cart:", cart);
            console.log("Subtotal:", subtotal);
            console.log("Cart Total Element:", cartTotal);

            const cartRow = document.createElement("div");
            cartRow.classList.add("cart-item");

            const itemDetails = document.createElement("div");
            const itemName = document.createElement("h4");
            itemName.textContent = item.name;
            const itemPrice = document.createElement("p");
            itemPrice.textContent = `Rs. ${item.price.toFixed(2)}`;
            itemDetails.append(itemName, itemPrice);

            const quantityControls = document.createElement("div");
            quantityControls.className = "cart-item-quantity";

            const decreaseButton = document.createElement("button");
            decreaseButton.type = "button";
            decreaseButton.className = "quantity-btn decrease-btn";
            decreaseButton.dataset.code = item.code;
            decreaseButton.textContent = "−";

            const quantity = document.createElement("span");
            quantity.textContent = String(item.quantity);

            const increaseButton = document.createElement("button");
            increaseButton.type = "button";
            increaseButton.className = "quantity-btn increase-btn";
            increaseButton.dataset.code = item.code;
            increaseButton.textContent = "+";
            quantityControls.append(decreaseButton, quantity, increaseButton);

            const removeButton = document.createElement("button");
            removeButton.type = "button";
            removeButton.className = "remove-cart-btn";
            removeButton.dataset.code = item.code;
            const removeIcon = document.createElement("i");
            removeIcon.className = "fa-solid fa-trash";
            removeIcon.setAttribute("aria-hidden", "true");
            removeButton.appendChild(removeIcon);

            const itemTotalElement = document.createElement("strong");
            itemTotalElement.textContent = `Rs. ${itemTotal.toFixed(2)}`;

            cartRow.append(
                itemDetails,
                quantityControls,
                removeButton,
                itemTotalElement
            );

            cartItems.appendChild(cartRow);
        });

        cartCount.textContent = totalQuantity + " Items";

       // Calculate discount
        let discount = Number(discountInput.value) || 0;

        // Discount cannot be greater than subtotal
        discount = Math.min(Math.max(discount, 0), subtotal);

        // Calculate final total
        let total = subtotal - discount;

        if (cartSubtotal) {
            cartSubtotal.textContent = "Rs. " + subtotal.toFixed(2);
        }

        if (cartTotal) {
            cartTotal.textContent = "Rs. " + total.toFixed(2);
        }

    }

    // Open Checkout Modal
if (checkoutBtn) {
    checkoutBtn.addEventListener("click", function() {

        if (cart.length === 0) {
            alert("Please add products to the cart!");
            return;
        }

        checkoutTotal.textContent = cartTotal.textContent;

        cashReceived.value = "";
        cashBalance.textContent = "Rs. 0.00";

        checkoutModal.style.display = "flex";
    });
}
// Close Checkout Modal
if (closeCheckoutBtn) {
    closeCheckoutBtn.addEventListener("click", function() {
        checkoutModal.style.display = "none";
    });
}

 // Calculate Cash Balance
if (cashReceived) {
    cashReceived.addEventListener("input", function() {

        let total = Number(
            checkoutTotal.textContent
                .replace("Rs.", "")
                .replace(/,/g, "")
                .trim()
        );

        let received = Number(cashReceived.value) || 0;

        let balance = received - total;

        if (balance >= 0) {
            cashBalance.textContent = "Change: Rs. " + balance.toFixed(2);
        } else {
            cashBalance.textContent = "Due: Rs. " + Math.abs(balance).toFixed(2);
        }

    });
}


// Confirm Payment - Validation
const confirmPaymentBtn = document.getElementById("confirmPaymentBtn");

if (confirmPaymentBtn) {
    confirmPaymentBtn.addEventListener("click", async function() {
        if (paymentInProgress) {
            return;
        }

        if (cart.length === 0) {
            alert("Please add products to the cart!");
            return;
        }

        const receivedValue = cashReceived.value.trim();
        const received = Number(receivedValue);
        const discountValue = discountInput.value.trim();
        const discount = discountValue === "" ? 0 : Number(discountValue);

        if (receivedValue === "" || !Number.isFinite(received) || received < 0) {
            alert("Please enter a valid cash amount.");
            return;
        }

        if (!Number.isFinite(discount) || discount < 0) {
            alert("Please enter a valid discount amount.");
            return;
        }

        const saleRequest = {
            items: cart.map(function(item) {
                return {
                    product_code: item.code,
                    quantity: item.quantity
                };
            }),
            discount: discount,
            payment_method: "Cash",
            cash_received: received
        };

        const originalButtonText = confirmPaymentBtn.textContent;
        paymentInProgress = true;
        confirmPaymentBtn.disabled = true;
        confirmPaymentBtn.textContent = "Processing...";

        try {
            const response = await fetch("http://localhost:5000/api/sales", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(saleRequest)
            });

            let result = null;
            try {
                result = await response.json();
            } catch (parseError) {
                if (response.ok) {
                    throw new Error(
                        "The server may have saved this sale, but its response could not be read. " +
                        "Verify the sale before trying again."
                    );
                }
            }

            if (!response.ok) {
                const message = result && typeof result.message === "string"
                    ? result.message
                    : `Sale could not be completed (HTTP ${response.status}).`;
                throw new Error(message);
            }

            if (
                !result ||
                typeof result.invoice_number !== "string" ||
                !Array.isArray(result.items) ||
                !result.items.length
            ) {
                throw new Error(
                    "The server may have saved this sale, but returned incomplete sale details. " +
                    "Verify the sale before trying again."
                );
            }

            const sale = {
                invoiceId: result.invoice_number,
                date: result.created_at || new Date().toISOString(),
                created_at: result.created_at,
                customer: "Walk-in Customer",
                paymentMethod: result.payment_method,
                items: result.items.map(function(item) {
                    return {
                        code: item.product_code,
                        name: item.product_name,
                        price: Number(item.unit_price),
                        quantity: Number(item.quantity),
                        subtotal: Number(item.subtotal)
                    };
                }),
                subtotal: Number(result.subtotal),
                discount: Number(result.discount),
                tax: Number(result.tax),
                total: Number(result.total),
                cashReceived: Number(result.cash_received),
                change: Number(result.change),
                status: "Completed"
            };

            const saleAmounts = [
                sale.subtotal,
                sale.discount,
                sale.tax,
                sale.total,
                sale.cashReceived,
                sale.change
            ];
            if (
                saleAmounts.some(function(amount) {
                    return !Number.isFinite(amount);
                }) ||
                sale.items.some(function(item) {
                    return !item ||
                        typeof item !== "object" ||
                        !item.code ||
                        !Number.isFinite(item.price) ||
                        !Number.isSafeInteger(item.quantity) ||
                        item.quantity <= 0 ||
                        !Number.isFinite(item.subtotal);
                })
            ) {
                throw new Error(
                    "The server may have saved this sale, but returned invalid sale details. " +
                    "Verify the sale before trying again."
                );
            }

            try {
                const savedSales = JSON.parse(localStorage.getItem("sales") || "[]");
                if (!Array.isArray(savedSales)) {
                    throw new Error('The "sales" item in localStorage is not an array.');
                }

                const alreadySaved = savedSales.some(function(savedSale) {
                    return savedSale &&
                        (savedSale.invoiceId === sale.invoiceId ||
                            savedSale.invoice_number === sale.invoiceId);
                });
                if (!alreadySaved) {
                    savedSales.push(sale);
                    localStorage.setItem("sales", JSON.stringify(savedSales));
                }
            } catch (storageError) {
                console.error("Sale saved in MySQL, but local sales history could not be updated.", storageError);
                alert("Payment succeeded, but local transaction and report pages could not be updated.");
            }

            cart = [];
            discountInput.value = "0";
            displayCart();
            checkoutModal.style.display = "none";

            const productsRefreshed = await loadPOSProducts();
            alert(productsRefreshed
                ? "Payment Successful!"
                : "Payment succeeded, but stock could not be refreshed. Please refresh the POS page.");
            renderReceipt(sale);
            receiptModal.style.display = "flex";
        } catch (error) {
            console.error("Error processing checkout:", error);
            const message = error instanceof TypeError
                ? "Could not reach the sales API. Verify the backend is running and check the sale before retrying."
                : error.message || "Unable to complete the sale. Please try again.";
            alert(message);
        } finally {
            paymentInProgress = false;
            confirmPaymentBtn.disabled = false;
            confirmPaymentBtn.textContent = originalButtonText;
        }
    });
}

    // Update total when discount changes
    if (discountInput) {
        discountInput.addEventListener("input", function() {
            displayCart();
    });
}

    displayCart();

    cartItems.addEventListener("click",function(event){

        const increaseBtn = event.target.closest(".increase-btn");
        const decreaseBtn = event.target.closest(".decrease-btn");
        const removeBtn = event.target.closest(".remove-cart-btn");

        if(increaseBtn){
            const code = increaseBtn.dataset.code;
            const item = cart.find(function(product){
                return product.code === code;
            });
            
            if(item){
                const product = posProducts.find(function(p) {
    return p.product_code === code;
});
                if (!product) {
                    alert("Product not found!");
                    cart = cart.filter(function(item) {
                        return item.code !== code;
                });
                displayCart();
                return;
            }

                if(item.quantity < Number(product.quantity)){
                    item.quantity++;
                }else{
                    alert("Not enough stocks!");
                }
            }
        }

        if(decreaseBtn){
            const code = decreaseBtn.dataset.code;
            const item = cart.find(function(product){
                return product.code === code;
            });

            if(item){
                item.quantity--;

                if(item.quantity <= 0){
                    cart = cart.filter(function(product){
                        return product.code !== code;
                    });
                }
            }
        }

        if(removeBtn){
            const code = removeBtn.dataset.code;

            cart = cart.filter(function(product){
                return product.code !== code;
            });
        }
        displayCart();
        });
}

// Transactions Page - Load sales from the database, filter, and view details

const transactionTableBody = document.getElementById("transactionTableBody");

if (transactionTableBody) {
    const transactionSearch = document.getElementById("transactionSearch");
    const transactionDateFilter = document.getElementById("transactionDateFilter");
    const transactionStatusFilter = document.getElementById("transactionStatusFilter");
    const transactionModal = document.getElementById("transactionModal");
    const transactionDetails = document.getElementById("transactionDetails");
    const closeTransactionModal = document.getElementById("closeTransactionModal");
    let transactionSales = [];
    let transactionLoading = true;
    let transactionLoadError = "";

    function formatTransactionMoney(amount) {
        const value = Number(amount);
        return "Rs. " + (Number.isFinite(value) ? value : 0).toFixed(2);
    }

    function formatTransactionDate(dateValue) {
        const date = new Date(dateValue);
        return Number.isNaN(date.getTime()) ? "Unknown date" : date.toLocaleString();
    }

    function getLocalDateKey(dateValue) {
        const date = new Date(dateValue);
        if (Number.isNaN(date.getTime())) {
            return "";
        }

        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");
        return year + "-" + month + "-" + day;
    }

    function setTransactionStatistics(value) {
        document.getElementById("totalTransactions").textContent = value;
        document.getElementById("completedTransactions").textContent = value;
        document.getElementById("pendingTransactions").textContent = value;
        document.getElementById("cancelledTransactions").textContent = value;
    }

    function updateTransactionStatistics(sales) {
        document.getElementById("totalTransactions").textContent = sales.length;
        document.getElementById("completedTransactions").textContent =
            sales.filter(sale => sale.status === "Completed").length;
        document.getElementById("pendingTransactions").textContent =
            sales.filter(sale => sale.status === "Pending").length;
        document.getElementById("cancelledTransactions").textContent =
            sales.filter(sale => sale.status === "Cancelled").length;
    }

    function addTransactionCell(row, value) {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.appendChild(cell);
        return cell;
    }

    function renderTransactionMessage(message, allowRetry) {
        transactionTableBody.innerHTML = "";
        const row = document.createElement("tr");
        const cell = addTransactionCell(row, message);
        cell.colSpan = 7;

        if (allowRetry) {
            const retryButton = document.createElement("button");
            retryButton.type = "button";
            retryButton.className = "view-btn";
            retryButton.textContent = "Retry";
            retryButton.addEventListener("click", loadTransactions);
            cell.appendChild(document.createTextNode(" "));
            cell.appendChild(retryButton);
        }

        transactionTableBody.appendChild(row);
    }

    function renderTransactions() {
        if (transactionLoading) {
            setTransactionStatistics("—");
            renderTransactionMessage("Loading transactions...", false);
            return;
        }

        if (transactionLoadError) {
            setTransactionStatistics("—");
            renderTransactionMessage(transactionLoadError, true);
            return;
        }

        const sales = transactionSales;
        const searchValue = transactionSearch.value.trim().toLowerCase();
        const selectedDate = transactionDateFilter.value;
        const selectedStatus = transactionStatusFilter.value;

        updateTransactionStatistics(sales);
        transactionTableBody.innerHTML = "";

        const filteredSales = sales.filter(function(sale) {
            const matchesSearch =
                String(sale.invoiceId || "").toLowerCase().includes(searchValue) ||
                String(sale.customer || "").toLowerCase().includes(searchValue);
            const matchesDate = !selectedDate || getLocalDateKey(sale.date) === selectedDate;
            const matchesStatus = selectedStatus === "all" || sale.status === selectedStatus;

            return matchesSearch && matchesDate && matchesStatus;
        });

        if (filteredSales.length === 0) {
            const emptyRow = document.createElement("tr");
            const emptyCell = addTransactionCell(emptyRow, "No transactions found.");
            emptyCell.colSpan = 7;
            transactionTableBody.appendChild(emptyRow);
            return;
        }

        filteredSales.forEach(function(sale) {
            const row = document.createElement("tr");
            row.dataset.invoiceId = sale.invoiceId || "";

            addTransactionCell(row, "#" + (sale.invoiceId || "Unknown"));
            addTransactionCell(row, formatTransactionDate(sale.date));
            addTransactionCell(row, sale.customer || "Walk-in Customer");
            addTransactionCell(row, sale.paymentMethod || "Unknown");
            addTransactionCell(row, formatTransactionMoney(sale.total));

            const statusCell = document.createElement("td");
            const statusBadge = document.createElement("span");
            const statusClass = String(sale.status || "").toLowerCase();
            statusBadge.className = ["completed", "pending", "cancelled"].includes(statusClass)
                ? statusClass
                : "";
            statusBadge.textContent = sale.status || "Unknown";
            statusCell.appendChild(statusBadge);
            row.appendChild(statusCell);

            const actionCell = document.createElement("td");
            const viewButton = document.createElement("button");
            viewButton.type = "button";
            viewButton.className = "view-btn";
            viewButton.dataset.invoiceId = sale.invoiceId || "";
            viewButton.innerHTML = '<i class="fa-solid fa-eye" aria-hidden="true"></i> View';
            actionCell.appendChild(viewButton);
            row.appendChild(actionCell);

            transactionTableBody.appendChild(row);
        });
    }

    async function loadTransactions() {
        transactionLoading = true;
        transactionLoadError = "";
        renderTransactions();

        try {
            const response = await fetch("http://localhost:5000/api/sales");
            let result;

            try {
                result = await response.json();
            } catch (error) {
                throw new Error("Sales API returned an invalid response.");
            }

            if (!response.ok) {
                throw new Error(result.message || `Sales API returned HTTP ${response.status}`);
            }

            if (!Array.isArray(result)) {
                throw new Error("Sales API returned an invalid response.");
            }

            transactionSales = result.map(function(sale) {
                if (
                    !sale ||
                    typeof sale !== "object" ||
                    typeof sale.invoice_number !== "string"
                ) {
                    throw new Error("Sales API returned an invalid transaction.");
                }

                const items = Array.isArray(sale.items)
                    ? sale.items.map(function(item) {
                        return {
                            code: item.product_code,
                            name: item.product_name || item.product_code ||
                                `Product ${item.product_id || ""}`,
                            price: Number(item.unit_price),
                            quantity: Number(item.quantity),
                            subtotal: Number(item.subtotal)
                        };
                    })
                    : [];

                return {
                    invoiceId: sale.invoice_number,
                    date: sale.created_at,
                    customer: sale.customer || "Walk-in Customer",
                    paymentMethod: sale.payment_method,
                    subtotal: Number(sale.subtotal),
                    discount: Number(sale.discount),
                    tax: Number(sale.tax),
                    total: Number(sale.total),
                    cashReceived: null,
                    change: null,
                    status: sale.status || "Completed",
                    items: items
                };
            });
        } catch (error) {
            console.error("Error loading transactions:", error);
            transactionLoadError = "Unable to load transactions. " +
                (error.message || "Check the backend connection.");
        } finally {
            transactionLoading = false;
            renderTransactions();
        }
    }

    function addTransactionDetail(label, value) {
        const line = document.createElement("p");
        const labelElement = document.createElement("strong");
        labelElement.textContent = label + ": ";
        line.appendChild(labelElement);
        line.appendChild(document.createTextNode(value));
        transactionDetails.appendChild(line);
    }

    function showTransactionDetails(invoiceId) {
        const sale = transactionSales.find(function(transaction) {
            return String(transaction.invoiceId) === invoiceId;
        });

        if (!sale) {
            alert("This transaction could not be found.");
            return;
        }

        transactionDetails.innerHTML = "";
        addTransactionDetail("Invoice ID", sale.invoiceId || "Unknown");
        addTransactionDetail("Date", formatTransactionDate(sale.date));
        addTransactionDetail("Customer", sale.customer || "Walk-in Customer");
        addTransactionDetail("Payment method", sale.paymentMethod || "Unknown");

        const productsHeading = document.createElement("h3");
        productsHeading.textContent = "Purchased Products";
        transactionDetails.appendChild(productsHeading);

        const productsTable = document.createElement("table");
        const tableHead = document.createElement("thead");
        const headingRow = document.createElement("tr");
        ["Product", "Quantity", "Price", "Line Total"].forEach(function(heading) {
            const cell = document.createElement("th");
            cell.textContent = heading;
            headingRow.appendChild(cell);
        });
        tableHead.appendChild(headingRow);
        productsTable.appendChild(tableHead);

        const tableBody = document.createElement("tbody");
        (Array.isArray(sale.items) ? sale.items : []).forEach(function(item) {
            const itemRow = document.createElement("tr");
            addTransactionCell(itemRow, item.name || item.code || "Product");
            addTransactionCell(itemRow, String(Number(item.quantity) || 0));
            addTransactionCell(itemRow, formatTransactionMoney(item.price));
            addTransactionCell(
                itemRow,
                formatTransactionMoney(Number.isFinite(item.subtotal)
                    ? item.subtotal
                    : Number(item.price) * Number(item.quantity))
            );
            tableBody.appendChild(itemRow);
        });
        productsTable.appendChild(tableBody);
        transactionDetails.appendChild(productsTable);

        addTransactionDetail("Subtotal", formatTransactionMoney(sale.subtotal));
        addTransactionDetail("Discount", formatTransactionMoney(sale.discount));
        addTransactionDetail("Tax", formatTransactionMoney(sale.tax));
        addTransactionDetail("Total", formatTransactionMoney(sale.total));
        addTransactionDetail(
            "Cash received",
            sale.cashReceived === null ? "Not recorded" : formatTransactionMoney(sale.cashReceived)
        );
        addTransactionDetail(
            "Change",
            sale.change === null ? "Not recorded" : formatTransactionMoney(sale.change)
        );

        transactionModal.style.display = "flex";
        closeTransactionModal.focus();
    }

    transactionSearch.addEventListener("input", renderTransactions);
    transactionDateFilter.addEventListener("change", renderTransactions);
    transactionStatusFilter.addEventListener("change", renderTransactions);

    transactionTableBody.addEventListener("click", function(event) {
        const viewButton = event.target.closest(".view-btn");
        if (viewButton) {
            showTransactionDetails(viewButton.dataset.invoiceId);
        }
    });

    closeTransactionModal.addEventListener("click", function() {
        transactionModal.style.display = "none";
    });

    transactionModal.addEventListener("click", function(event) {
        if (event.target === transactionModal) {
            transactionModal.style.display = "none";
        }
    });

    document.addEventListener("keydown", function(event) {
        if (event.key === "Escape" && transactionModal.style.display === "flex") {
            transactionModal.style.display = "none";
        }
    });

    loadTransactions();
}

function getSmartPOSAvailableStock(product) {
    const quantity = Number(product && product.quantity);
    return Number.isFinite(quantity) && quantity > 0 ? quantity : 0;
}

// Inventory Page - Load and filter products from the database API

const inventoryTableBody = document.getElementById("inventoryTableBody");

if (inventoryTableBody) {
    const inventorySearch = document.getElementById("inventorySearch");
    const inventoryStatusFilter = document.getElementById("inventoryStatusFilter");
    const stockAdjustmentButton = document.getElementById("inventoryAdjustStockButton");
    const stockAdjustmentModal = document.getElementById("stockAdjustmentModal");
    const stockAdjustmentForm = document.getElementById("stockAdjustmentForm");
    const stockAdjustmentProduct = document.getElementById("stockAdjustmentProduct");
    const stockAdjustmentOperation = document.getElementById("stockAdjustmentOperation");
    const stockAdjustmentQuantity = document.getElementById("stockAdjustmentQuantity");
    const stockAdjustmentMessage = document.getElementById("stockAdjustmentMessage");
    const saveStockAdjustmentButton = document.getElementById("saveStockAdjustmentBtn");
    const inventoryStatElements = [
        document.getElementById("inventoryTotalProducts"),
        document.getElementById("inventoryTotalStockUnits"),
        document.getElementById("inventoryLowStockProducts"),
        document.getElementById("inventoryOutOfStockProducts")
    ];
    let inventoryProducts = [];
    let inventoryLoading = false;
    let inventoryLoadError = "";

    function getInventoryStockStatus(quantity, lowStockAlertLevel) {
        if (quantity === 0) {
            return { label: "Out of Stock", filterValue: "out-of-stock", className: "stock-out" };
        }

        if (quantity <= lowStockAlertLevel) {
            return { label: "Low Stock", filterValue: "low-stock", className: "stock-low" };
        }

        return { label: "In Stock", filterValue: "in-stock", className: "stock-in" };
    }

    function addInventoryCell(row, value) {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.appendChild(cell);
    }

    function setInventoryStats(value) {
        inventoryStatElements.forEach(function(element) {
            element.textContent = value;
        });
    }

    function renderInventoryMessage(message) {
        inventoryTableBody.innerHTML = "";
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.colSpan = 5;
        cell.textContent = message;
        row.appendChild(cell);
        inventoryTableBody.appendChild(row);
    }

    function renderInventory() {
        if (inventoryLoading) {
            return;
        }

        if (inventoryLoadError) {
            setInventoryStats("—");
            renderInventoryMessage(inventoryLoadError);
            return;
        }

        const products = inventoryProducts;
        const searchValue = inventorySearch.value.trim().toLowerCase();
        const selectedStatus = inventoryStatusFilter.value;
        const lowStockAlertLevel = getSmartPOSLowStockThreshold();

        const totalStockUnits = products.reduce(function(total, product) {
            return total + getSmartPOSAvailableStock(product);
        }, 0);

        document.getElementById("inventoryTotalProducts").textContent = products.length;
        document.getElementById("inventoryTotalStockUnits").textContent = totalStockUnits;
        document.getElementById("inventoryLowStockProducts").textContent =
            products.filter(function(product) {
                const quantity = getSmartPOSAvailableStock(product);
                return quantity > 0 && quantity <= lowStockAlertLevel;
            }).length;
        document.getElementById("inventoryOutOfStockProducts").textContent =
            products.filter(function(product) {
                return getSmartPOSAvailableStock(product) === 0;
            }).length;

        inventoryTableBody.innerHTML = "";

        const matchingProducts = products.filter(function(product) {
            const code = String(product.code || "").toLowerCase();
            const name = String(product.name || "").toLowerCase();
            const status = getInventoryStockStatus(
                getSmartPOSAvailableStock(product),
                lowStockAlertLevel
            );
            const matchesSearch = code.includes(searchValue) || name.includes(searchValue);
            const matchesStatus = selectedStatus === "all" || status.filterValue === selectedStatus;

            return matchesSearch && matchesStatus;
        });

        if (matchingProducts.length === 0) {
            renderInventoryMessage(products.length === 0
                ? "No products in inventory."
                : "No products match your search.");
            return;
        }

        matchingProducts.forEach(function(product) {
            const quantity = getSmartPOSAvailableStock(product);
            const status = getInventoryStockStatus(quantity, lowStockAlertLevel);
            const row = document.createElement("tr");
            const statusCell = document.createElement("td");
            const statusBadge = document.createElement("span");

            addInventoryCell(row, String(product.code || ""));
            addInventoryCell(row, String(product.name || "Unnamed product"));
            addInventoryCell(row, String(product.category || "Uncategorized"));
            addInventoryCell(row, String(quantity));

            statusBadge.className = status.className;
            statusBadge.textContent = status.label;
            statusCell.appendChild(statusBadge);
            row.appendChild(statusCell);
            inventoryTableBody.appendChild(row);
        });
    }

    async function loadInventoryProducts() {
        inventoryLoading = true;
        inventoryLoadError = "";
        setInventoryStats("—");
        renderInventoryMessage("Loading inventory...");

        try {
            const response = await fetch("http://localhost:5000/api/products");

            if (!response.ok) {
                throw new Error(`Products API returned HTTP ${response.status}`);
            }

            const products = await response.json();
            if (!Array.isArray(products)) {
                throw new Error("Products API returned an invalid response");
            }

            inventoryProducts = products.map(function(product) {
                if (!product || typeof product !== "object") {
                    throw new Error("Products API returned an invalid product");
                }

                const quantity = Number(product.quantity);
                if (!Number.isSafeInteger(quantity) || quantity < 0) {
                    throw new Error("Products API returned an invalid stock quantity");
                }

                return {
                    id: Number(product.id),
                    code: product.product_code == null ? "" : String(product.product_code),
                    name: product.product_name == null ? "" : String(product.product_name),
                    category: product.category == null ? "" : String(product.category),
                    quantity: quantity
                };
            });

            if (inventoryProducts.some(function(product) {
                return !Number.isSafeInteger(product.id) || product.id <= 0;
            })) {
                throw new Error("Products API returned an invalid product ID");
            }

            renderStockAdjustmentProducts();
            return true;
        } catch (error) {
            console.error("Error loading inventory products:", error);
            inventoryLoadError = "Unable to load inventory. " +
                (error.message || "Check the backend connection.") +
                " Refresh the page to try again.";
            return false;
        } finally {
            inventoryLoading = false;
            renderInventory();
        }
    }

    function renderStockAdjustmentProducts() {
        const selectedProductId = stockAdjustmentProduct.value;
        stockAdjustmentProduct.innerHTML = '<option value="">Select a product</option>';

        inventoryProducts.forEach(function(product) {
            const option = document.createElement("option");
            option.value = String(product.id);
            option.textContent = `${product.name || "Unnamed product"} (${product.code || "No code"}) - ${product.quantity} in stock`;
            stockAdjustmentProduct.appendChild(option);
        });

        if (inventoryProducts.some(function(product) {
            return String(product.id) === selectedProductId;
        })) {
            stockAdjustmentProduct.value = selectedProductId;
        }
    }

    function setStockAdjustmentMessage(message, isError) {
        stockAdjustmentMessage.textContent = message;
        stockAdjustmentMessage.className = "stock-adjustment-message " +
            (isError ? "error" : "success");
        stockAdjustmentMessage.hidden = false;
    }

    function closeStockAdjustmentModal() {
        stockAdjustmentModal.style.display = "none";
        stockAdjustmentMessage.hidden = true;
    }

    stockAdjustmentButton.addEventListener("click", function() {
        renderStockAdjustmentProducts();
        stockAdjustmentForm.reset();
        stockAdjustmentMessage.hidden = true;
        stockAdjustmentModal.style.display = "flex";
        stockAdjustmentProduct.focus();
    });

    document.getElementById("closeStockAdjustmentBtn").addEventListener(
        "click",
        closeStockAdjustmentModal
    );
    document.getElementById("cancelStockAdjustmentBtn").addEventListener(
        "click",
        closeStockAdjustmentModal
    );

    stockAdjustmentModal.addEventListener("click", function(event) {
        if (event.target === stockAdjustmentModal) {
            closeStockAdjustmentModal();
        }
    });

    document.addEventListener("keydown", function(event) {
        if (event.key === "Escape" && stockAdjustmentModal.style.display === "flex") {
            closeStockAdjustmentModal();
        }
    });

    stockAdjustmentForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        stockAdjustmentMessage.hidden = true;

        if (!stockAdjustmentForm.reportValidity()) {
            return;
        }

        const productId = Number(stockAdjustmentProduct.value);
        const quantity = Number(stockAdjustmentQuantity.value);
        const operation = stockAdjustmentOperation.value;

        if (!Number.isSafeInteger(productId) || productId <= 0) {
            setStockAdjustmentMessage("Please select a valid product.", true);
            return;
        }

        if (!Number.isSafeInteger(quantity) || quantity <= 0) {
            setStockAdjustmentMessage("Quantity must be a positive whole number.", true);
            return;
        }

        saveStockAdjustmentButton.disabled = true;

        try {
            const response = await fetch(
                `http://localhost:5000/api/products/${productId}/stock`,
                {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ operation: operation, quantity: quantity })
                }
            );
            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.message || `Stock adjustment failed (HTTP ${response.status})`);
            }

            if (
                !result.product ||
                result.product.id !== productId ||
                !Number.isSafeInteger(result.product.quantity) ||
                result.product.quantity < 0
            ) {
                throw new Error("Stock API returned an invalid updated quantity");
            }

            const refreshed = await loadInventoryProducts();
            if (!refreshed) {
                setStockAdjustmentMessage(
                    "Stock was saved, but inventory could not be refreshed. Please refresh the page.",
                    true
                );
                return;
            }

            setStockAdjustmentMessage(
                `Stock updated successfully. Available stock: ${result.product.quantity}.`,
                false
            );
        } catch (error) {
            console.error("Error adjusting inventory stock:", error);
            setStockAdjustmentMessage(error.message || "Unable to update stock.", true);
        } finally {
            saveStockAdjustmentButton.disabled = false;
        }
    });

    inventorySearch.addEventListener("input", renderInventory);
    inventoryStatusFilter.addEventListener("change", renderInventory);

    window.addEventListener("storage", function(event) {
        if (event.key === "settings" || event.key === null) {
            renderInventory();
        }
    });

    window.addEventListener("pageshow", function(event) {
        if (event.persisted) {
            loadInventoryProducts();
        }
    });

    loadInventoryProducts();
}

// Sales Reports Page - Render MySQL aggregates for the selected date range
const salesReportChartCanvas = document.getElementById("salesReportChart");

if (salesReportChartCanvas) {
    (function() {
        const totalRevenueElement = document.getElementById("reportTotalRevenue");
        const transactionCountElement = document.getElementById("reportTransactionCount");
        const productsSoldElement = document.getElementById("reportProductsSold");
        const averageTransactionElement = document.getElementById("reportAverageTransaction");
        const startDateInput = document.getElementById("reportStartDate");
        const endDateInput = document.getElementById("reportEndDate");
        const clearFilterButton = document.getElementById("clearReportFilter");
        const chartPeriodSelect = document.getElementById("reportChartPeriod");
        const reportMessage = document.getElementById("reportMessage");
        const dailyTableBody = document.getElementById("dailySalesTableBody");
        const monthlyTableBody = document.getElementById("monthlySalesTableBody");
        let salesChart = null;
        let reportData = null;
        let reportLoading = false;
        let reportLoadError = "";
        let reportRequestId = 0;

        function formatReportMoney(amount) {
            return "Rs. " + amount.toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            });
        }

        function formatReportDate(dateKey) {
            const date = new Date(dateKey + "T00:00:00");
            return date.toLocaleDateString();
        }

        function formatReportMonth(monthKey) {
            const date = new Date(monthKey + "-01T00:00:00");
            return date.toLocaleDateString(undefined, {
                year: "numeric",
                month: "long"
            });
        }

        function setReportMessage(message, allowRetry) {
            reportMessage.textContent = message;

            if (allowRetry) {
                const retryButton = document.createElement("button");
                retryButton.type = "button";
                retryButton.className = "report-clear-filter";
                retryButton.textContent = "Retry";
                retryButton.addEventListener("click", loadSalesReport);
                reportMessage.appendChild(document.createTextNode(" "));
                reportMessage.appendChild(retryButton);
            }
        }

        function setReportSummary(revenue, transactions, average, products) {
            totalRevenueElement.textContent = revenue;
            transactionCountElement.textContent = transactions;
            averageTransactionElement.textContent = average;
            productsSoldElement.textContent = products;
        }

        function renderReportTableMessage(tableBody, message) {
            tableBody.innerHTML = "";
            const row = document.createElement("tr");
            const cell = document.createElement("td");
            cell.colSpan = 3;
            cell.textContent = message;
            row.appendChild(cell);
            tableBody.appendChild(row);
        }

        function renderReportTable(tableBody, rows, formatLabel) {
            tableBody.innerHTML = "";

            if (rows.length === 0) {
                renderReportTableMessage(tableBody, "No completed sales in this period.");
                return;
            }

            rows.forEach(function(reportRow) {
                const row = document.createElement("tr");
                const dateCell = document.createElement("td");
                const transactionsCell = document.createElement("td");
                const revenueCell = document.createElement("td");

                dateCell.textContent = formatLabel(reportRow.period);
                transactionsCell.textContent = String(reportRow.transactions);
                revenueCell.textContent = formatReportMoney(reportRow.revenue);
                row.appendChild(dateCell);
                row.appendChild(transactionsCell);
                row.appendChild(revenueCell);
                tableBody.appendChild(row);
            });
        }

        function renderReportChart(rows, period) {
            if (typeof Chart === "undefined") {
                console.error("Chart.js is unavailable; the sales chart cannot be rendered.");
                return;
            }

            const labels = rows.map(function(row) {
                return period === "monthly"
                    ? formatReportMonth(row.period)
                    : formatReportDate(row.period);
            });
            const revenues = rows.map(function(row) {
                return row.revenue;
            });

            if (salesChart) {
                salesChart.destroy();
            }

            salesChart = new Chart(salesReportChartCanvas, {
                type: "bar",
                data: {
                    labels: labels,
                    datasets: [{
                        label: "Revenue",
                        data: revenues,
                        backgroundColor: "rgba(37, 99, 235, 0.7)",
                        borderColor: "#2563eb",
                        borderWidth: 1,
                        borderRadius: 5
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: {
                        y: {
                            beginAtZero: true,
                            ticks: {
                                callback: function(value) {
                                    return "Rs. " + Number(value).toLocaleString();
                                }
                            }
                        }
                    },
                    plugins: {
                        tooltip: {
                            callbacks: {
                                label: function(context) {
                                    return "Revenue: " + formatReportMoney(context.parsed.y);
                                }
                            }
                        }
                    }
                }
            });
        }

        function renderSalesReport() {
            const startDate = startDateInput.value;
            const endDate = endDateInput.value;
            const isInvalidRange = startDate && endDate && startDate > endDate;

            if (reportLoading) {
                setReportSummary("—", "—", "—", "—");
                renderReportTableMessage(dailyTableBody, "Loading report data...");
                renderReportTableMessage(monthlyTableBody, "Loading report data...");
                renderReportChart([], chartPeriodSelect.value);
                setReportMessage("Loading sales report...");
                return;
            }

            if (reportLoadError) {
                setReportSummary("—", "—", "—", "—");
                renderReportTableMessage(dailyTableBody, "Report data is unavailable.");
                renderReportTableMessage(monthlyTableBody, "Report data is unavailable.");
                renderReportChart([], chartPeriodSelect.value);
                setReportMessage(reportLoadError, true);
                return;
            }

            if (isInvalidRange) {
                setReportSummary(
                    formatReportMoney(0),
                    "0",
                    formatReportMoney(0),
                    "0"
                );
                renderReportTableMessage(dailyTableBody, "No completed sales in this period.");
                renderReportTableMessage(monthlyTableBody, "No completed sales in this period.");
                renderReportChart([], chartPeriodSelect.value);
                setReportMessage("Start date must not be after end date.");
                return;
            }

            if (!reportData) {
                return;
            }

            const summary = reportData.summary;
            setReportSummary(
                formatReportMoney(summary.total_revenue),
                String(summary.total_transactions),
                formatReportMoney(summary.average_transaction_value),
                String(summary.products_sold)
            );
            renderReportTable(dailyTableBody, reportData.daily, formatReportDate);
            renderReportTable(monthlyTableBody, reportData.monthly, formatReportMonth);
            renderReportChart(
                chartPeriodSelect.value === "monthly" ? reportData.monthly : reportData.daily,
                chartPeriodSelect.value
            );
            setReportMessage(summary.total_transactions === 0
                ? "No completed sales found for the selected period."
                : "");
        }

        function parseReportResponse(result) {
            if (
                !result ||
                !result.summary ||
                !Array.isArray(result.daily) ||
                !Array.isArray(result.monthly)
            ) {
                throw new Error("Sales report API returned an invalid response.");
            }

            const summary = {
                total_revenue: Number(result.summary.total_revenue),
                total_transactions: Number(result.summary.total_transactions),
                average_transaction_value: Number(result.summary.average_transaction_value),
                products_sold: Number(result.summary.products_sold)
            };

            if (Object.keys(summary).some(function(key) {
                return !Number.isFinite(summary[key]);
            })) {
                throw new Error("Sales report API returned invalid summary values.");
            }

            function normalizeRows(rows) {
                return rows.map(function(row) {
                    const transactions = Number(row && row.transactions);
                    const revenue = Number(row && row.revenue);

                    if (
                        !row ||
                        typeof row.period !== "string" ||
                        !Number.isSafeInteger(transactions) ||
                        transactions < 0 ||
                        !Number.isFinite(revenue)
                    ) {
                        throw new Error("Sales report API returned invalid chart data.");
                    }

                    return {
                        period: row.period,
                        transactions: transactions,
                        revenue: revenue
                    };
                });
            }

            return {
                summary: summary,
                daily: normalizeRows(result.daily),
                monthly: normalizeRows(result.monthly)
            };
        }

        async function loadSalesReport() {
            const requestId = ++reportRequestId;
            const startDate = startDateInput.value;
            const endDate = endDateInput.value;

            reportLoadError = "";
            reportData = null;

            if (startDate && endDate && startDate > endDate) {
                reportLoading = false;
                renderSalesReport();
                return;
            }

            reportLoading = true;
            renderSalesReport();

            const params = new URLSearchParams();
            if (startDate) {
                params.set("startDate", startDate);
            }
            if (endDate) {
                params.set("endDate", endDate);
            }
            const query = params.toString();
            const url = "http://localhost:5000/api/reports/sales" +
                (query ? `?${query}` : "");

            try {
                const response = await fetch(url);
                let result;

                try {
                    result = await response.json();
                } catch (error) {
                    throw new Error("Sales report API returned an invalid response.");
                }

                if (!response.ok) {
                    const message = result && typeof result.message === "string"
                        ? result.message
                        : `Sales report API returned HTTP ${response.status}`;
                    throw new Error(message);
                }

                if (requestId !== reportRequestId) {
                    return;
                }

                reportData = parseReportResponse(result);
            } catch (error) {
                if (requestId !== reportRequestId) {
                    return;
                }

                console.error("Error loading sales report:", error);
                reportLoadError = "Unable to load sales report. " +
                    (error.message || "Check the backend connection.");
            }

            if (requestId !== reportRequestId) {
                return;
            }

            reportLoading = false;
            renderSalesReport();
        }

        startDateInput.addEventListener("change", loadSalesReport);
        endDateInput.addEventListener("change", loadSalesReport);
        chartPeriodSelect.addEventListener("change", renderSalesReport);
        clearFilterButton.addEventListener("click", function() {
            startDateInput.value = "";
            endDateInput.value = "";
            loadSalesReport();
        });

        window.addEventListener("pageshow", function(event) {
            if (event.persisted) {
                loadSalesReport();
            }
        });

        loadSalesReport();
    })();
}

// Dashboard Page - Render MySQL product and sales summaries
const dashboardStats = document.getElementById("dashboardStats");

if (dashboardStats) {
    (function() {
        const totalProductsElement = document.getElementById("dashboardTotalProducts");
        const totalSalesElement = document.getElementById("dashboardTotalSales");
        const totalRevenueElement = document.getElementById("dashboardTotalRevenue");
        const lowStockElement = document.getElementById("dashboardLowStock");
        const outOfStockElement = document.getElementById("dashboardOutOfStock");
        const recentTransactionsBody = document.getElementById("dashboardRecentTransactionsBody");
        const topProductsBody = document.getElementById("dashboardTopProductsBody");
        const lowStockBody = document.getElementById("dashboardLowStockBody");
        let dashboardData = null;
        let dashboardLoading = false;
        let dashboardLoadError = "";
        let dashboardRequestId = 0;

        function formatDashboardMoney(amount) {
            const value = Number(amount);
            return "Rs. " + (Number.isFinite(value) ? value : 0).toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            });
        }

        function formatDashboardDate(dateValue) {
            const date = new Date(dateValue);
            return Number.isNaN(date.getTime()) ? "Unknown date" : date.toLocaleString();
        }

        function addDashboardCell(row, value) {
            const cell = document.createElement("td");
            cell.textContent = String(value);
            row.appendChild(cell);
            return cell;
        }

        function renderDashboardEmptyRow(tableBody, columnCount, message) {
            const row = document.createElement("tr");
            const cell = addDashboardCell(row, message);
            cell.colSpan = columnCount;
            tableBody.appendChild(row);
        }

        function renderDashboardMessage(tableBody, columnCount, message, allowRetry) {
            tableBody.innerHTML = "";
            const row = document.createElement("tr");
            const cell = addDashboardCell(row, message);
            cell.colSpan = columnCount;

            if (allowRetry) {
                const retryButton = document.createElement("button");
                retryButton.type = "button";
                retryButton.className = "view-btn";
                retryButton.textContent = "Retry";
                retryButton.addEventListener("click", loadDashboardSummary);
                cell.appendChild(document.createTextNode(" "));
                cell.appendChild(retryButton);
            }

            tableBody.appendChild(row);
        }

        function setDashboardStats(value) {
            totalProductsElement.textContent = value;
            totalSalesElement.textContent = value;
            totalRevenueElement.textContent = value;
            lowStockElement.textContent = value;
            outOfStockElement.textContent = value;
        }

        function normalizeDashboardData(result) {
            if (
                !result ||
                !result.summary ||
                !Array.isArray(result.recent_transactions) ||
                !Array.isArray(result.top_selling_products) ||
                !Array.isArray(result.stock_alerts)
            ) {
                throw new Error("Dashboard API returned an invalid response.");
            }

            const summary = {
                total_products: Number(result.summary.total_products),
                total_sales: Number(result.summary.total_sales),
                total_revenue: Number(result.summary.total_revenue),
                low_stock_products: Number(result.summary.low_stock_products),
                out_of_stock_products: Number(result.summary.out_of_stock_products)
            };

            if (Object.keys(summary).some(function(key) {
                return !Number.isFinite(summary[key]) || summary[key] < 0;
            })) {
                throw new Error("Dashboard API returned invalid summary values.");
            }

            return {
                summary: summary,
                recent_transactions: result.recent_transactions,
                top_selling_products: result.top_selling_products,
                stock_alerts: result.stock_alerts
            };
        }

        function renderDashboard() {
            if (dashboardLoading) {
                setDashboardStats("—");
                renderDashboardMessage(recentTransactionsBody, 5, "Loading dashboard...", false);
                renderDashboardMessage(topProductsBody, 3, "Loading dashboard...", false);
                renderDashboardMessage(lowStockBody, 4, "Loading dashboard...", false);
                return;
            }

            if (dashboardLoadError) {
                setDashboardStats("—");
                renderDashboardMessage(
                    recentTransactionsBody,
                    5,
                    dashboardLoadError,
                    true
                );
                renderDashboardMessage(topProductsBody, 3, "Dashboard data is unavailable.", false);
                renderDashboardMessage(lowStockBody, 4, "Dashboard data is unavailable.", false);
                return;
            }

            if (!dashboardData) {
                return;
            }

            const summary = dashboardData.summary;
            totalProductsElement.textContent = String(summary.total_products);
            totalSalesElement.textContent = String(summary.total_sales);
            totalRevenueElement.textContent = formatDashboardMoney(summary.total_revenue);
            lowStockElement.textContent = String(summary.low_stock_products);
            outOfStockElement.textContent = String(summary.out_of_stock_products);

            recentTransactionsBody.innerHTML = "";
            dashboardData.recent_transactions.forEach(function(sale) {
                const row = document.createElement("tr");
                addDashboardCell(row, "#" + String(sale.invoice_number || "Unknown"));
                addDashboardCell(row, formatDashboardDate(sale.created_at));
                addDashboardCell(row, sale.customer || "Walk-in Customer");
                addDashboardCell(row, formatDashboardMoney(sale.total));

                const statusCell = document.createElement("td");
                const statusBadge = document.createElement("span");
                statusBadge.className = "completed";
                statusBadge.textContent = sale.status || "Completed";
                statusCell.appendChild(statusBadge);
                row.appendChild(statusCell);
                recentTransactionsBody.appendChild(row);
            });

            if (dashboardData.recent_transactions.length === 0) {
                renderDashboardEmptyRow(recentTransactionsBody, 5, "No completed transactions.");
            }

            topProductsBody.innerHTML = "";
            dashboardData.top_selling_products.forEach(function(product) {
                const row = document.createElement("tr");
                addDashboardCell(row, product.product_name || "Unnamed product");
                addDashboardCell(row, product.product_code || "-");
                addDashboardCell(row, product.quantity_sold);
                topProductsBody.appendChild(row);
            });
            if (dashboardData.top_selling_products.length === 0) {
                renderDashboardEmptyRow(topProductsBody, 3, "No completed product sales.");
            }

            lowStockBody.innerHTML = "";
            dashboardData.stock_alerts.forEach(function(product) {
                const quantity = getSmartPOSAvailableStock(product);
                const row = document.createElement("tr");
                addDashboardCell(row, product.product_name || "Unnamed product");
                addDashboardCell(row, product.product_code || "-");
                addDashboardCell(row, quantity);

                const statusCell = document.createElement("td");
                const statusBadge = document.createElement("span");
                const isOutOfStock = quantity === 0;
                statusBadge.className = isOutOfStock ? "stock-out" : "stock-low";
                statusBadge.textContent = isOutOfStock ? "Out of Stock" : "Low Stock";
                statusCell.appendChild(statusBadge);
                row.appendChild(statusCell);
                lowStockBody.appendChild(row);
            });
            if (dashboardData.stock_alerts.length === 0) {
                renderDashboardEmptyRow(lowStockBody, 4, "No low or out-of-stock products.");
            }
        }

        async function loadDashboardSummary() {
            const requestId = ++dashboardRequestId;
            const lowStockThreshold = getSmartPOSLowStockThreshold();
            dashboardLoading = true;
            dashboardLoadError = "";
            dashboardData = null;
            renderDashboard();

            try {
                const response = await fetch(
                    "http://localhost:5000/api/dashboard/summary?lowStockThreshold=" +
                    encodeURIComponent(String(lowStockThreshold))
                );
                let result;

                try {
                    result = await response.json();
                } catch (error) {
                    throw new Error("Dashboard API returned an invalid response.");
                }

                if (!response.ok) {
                    const message = result && typeof result.message === "string"
                        ? result.message
                        : `Dashboard API returned HTTP ${response.status}`;
                    throw new Error(message);
                }

                if (requestId !== dashboardRequestId) {
                    return;
                }

                dashboardData = normalizeDashboardData(result);
            } catch (error) {
                if (requestId !== dashboardRequestId) {
                    return;
                }

                console.error("Error loading Dashboard summary:", error);
                dashboardLoadError = "Unable to load Dashboard data. " +
                    (error.message || "Check the backend connection.");
            }

            if (requestId !== dashboardRequestId) {
                return;
            }

            dashboardLoading = false;
            renderDashboard();
        }

        window.addEventListener("storage", function(event) {
            if (event.key === "settings" || event.key === null) {
                loadDashboardSummary();
            }
        });
        window.addEventListener("pageshow", function(event) {
            if (event.persisted) {
                loadDashboardSummary();
            }
        });
        window.addEventListener("focus", loadDashboardSummary);

        loadDashboardSummary();
    })();
}

// Settings Page - Load and save local preferences
const settingsForm = document.getElementById("settingsForm");

if (settingsForm) {
    (function() {
        const settingsMessage = document.getElementById("settingsMessage");
        const resetSettingsButton = document.getElementById("resetSettingsBtn");

        function loadSettingsIntoForm() {
            const settings = getSmartPOSSettings();
            settingsForm.elements.shopName.value = settings.shopName;
            settingsForm.elements.address.value = settings.address;
            settingsForm.elements.phone.value = settings.phone;
            settingsForm.elements.email.value = settings.email;
            settingsForm.elements.currency.value = settings.currency;
            settingsForm.elements.taxRate.value = String(settings.taxRate);
            settingsForm.elements.lowStockAlertLevel.value = String(settings.lowStockAlertLevel);
            settingsForm.elements.receiptHeader.value = settings.receiptHeader;
            settingsForm.elements.receiptFooter.value = settings.receiptFooter;
            settingsForm.elements.showShopDetailsOnReceipt.checked =
                settings.showShopDetailsOnReceipt;
            settingsForm.elements.theme.value = settings.theme;
        }

        function showSettingsMessage(message, isError) {
            settingsMessage.textContent = message;
            settingsMessage.classList.toggle("error", Boolean(isError));
        }

        function saveSettings(settings) {
            try {
                localStorage.setItem("settings", JSON.stringify(settings));
            } catch (error) {
                console.error('Unable to save the "settings" item in localStorage.', error);
                showSettingsMessage("Settings could not be saved in this browser.", true);
                return false;
            }

            applySmartPOSTheme();
            showSettingsMessage("Settings saved successfully.", false);
            return true;
        }

        settingsForm.addEventListener("submit", function(event) {
            event.preventDefault();
            if (!settingsForm.reportValidity()) {
                return;
            }

            saveSettings({
                shopName: settingsForm.elements.shopName.value.trim(),
                address: settingsForm.elements.address.value.trim(),
                phone: settingsForm.elements.phone.value.trim(),
                email: settingsForm.elements.email.value.trim(),
                currency: settingsForm.elements.currency.value,
                taxRate: Number(settingsForm.elements.taxRate.value),
                lowStockAlertLevel: Number(settingsForm.elements.lowStockAlertLevel.value),
                receiptHeader: settingsForm.elements.receiptHeader.value.trim(),
                receiptFooter: settingsForm.elements.receiptFooter.value.trim(),
                showShopDetailsOnReceipt:
                    settingsForm.elements.showShopDetailsOnReceipt.checked,
                theme: settingsForm.elements.theme.value
            });
        });

        resetSettingsButton.addEventListener("click", function() {
            if (!window.confirm("Reset all settings to their defaults?")) {
                return;
            }

            if (saveSettings(Object.assign({}, SMARTPOS_DEFAULT_SETTINGS))) {
                loadSettingsIntoForm();
            }
        });

        window.addEventListener("storage", function(event) {
            if (event.key === "settings" || event.key === null) {
                loadSettingsIntoForm();
                showSettingsMessage("", false);
            }
        });

        loadSettingsIntoForm();
    })();
}

const userTableBody = document.getElementById("userTableBody");

if (userTableBody) {
    const userManagementMessage = document.getElementById("userManagementMessage");
    const createCashierButton = document.getElementById("createCashierButton");
    const cashierModal = document.getElementById("cashierModal");
    const createCashierForm = document.getElementById("createCashierForm");
    const createCashierMessage = document.getElementById("createCashierMessage");
    const saveCashierButton = document.getElementById("saveCashierButton");
    const cashierPasswordInput = document.getElementById("cashierPassword");

    function setUserManagementMessage(message, isError) {
        userManagementMessage.textContent = message;
        userManagementMessage.classList.toggle("error", Boolean(isError));
    }

    function setCreateCashierMessage(message, isError) {
        createCashierMessage.textContent = message;
        createCashierMessage.classList.toggle("error", Boolean(isError));
    }

    function appendUserTableMessage(message) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.colSpan = 4;
        cell.textContent = message;
        row.appendChild(cell);
        userTableBody.replaceChildren(row);
    }

    function formatUserCreatedDate(value) {
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? "Not available" : date.toLocaleString();
    }

    async function loadManagedUsers() {
        setUserManagementMessage("Loading users...", false);
        userTableBody.replaceChildren();
        appendUserTableMessage("Loading users...");

        try {
            const response = await fetch(`${SMARTPOS_API_BASE_URL}/users`, {
                credentials: "include"
            });

            if (!response.ok) {
                throw new Error(await getSmartPOSResponseMessage(
                    response,
                    "Unable to load users."
                ));
            }

            const users = await response.json();
            if (!Array.isArray(users) || users.some(function(user) {
                return !user || typeof user !== "object" || Array.isArray(user);
            })) {
                throw new Error("The user list response was invalid.");
            }

            userTableBody.replaceChildren();
            if (users.length === 0) {
                appendUserTableMessage("No users found.");
            } else {
                users.forEach(function(user) {
                    const row = document.createElement("tr");
                    const values = [
                        user.full_name,
                        user.username,
                        user.role,
                        formatUserCreatedDate(user.created_at)
                    ];

                    values.forEach(function(value) {
                        const cell = document.createElement("td");
                        cell.textContent = value === null || value === undefined
                            ? ""
                            : String(value);
                        row.appendChild(cell);
                    });

                    userTableBody.appendChild(row);
                });
            }

            setUserManagementMessage("", false);
            return true;
        } catch (error) {
            console.error("User list request failed:", error);
            appendUserTableMessage("Unable to load users.");
            setUserManagementMessage(
                error.message || "Unable to load users. Please try again.",
                true
            );
            return false;
        }
    }

    function closeCashierModal() {
        cashierModal.style.display = "none";
        cashierModal.setAttribute("aria-hidden", "true");
        createCashierForm.reset();
        setCreateCashierMessage("", false);
        createCashierButton.focus();
    }

    createCashierButton.addEventListener("click", function() {
        createCashierForm.reset();
        setCreateCashierMessage("", false);
        cashierModal.style.display = "flex";
        cashierModal.setAttribute("aria-hidden", "false");
        document.getElementById("cashierFullName").focus();
    });

    document.getElementById("closeCashierModalButton").addEventListener(
        "click",
        closeCashierModal
    );
    document.getElementById("cancelCashierButton").addEventListener(
        "click",
        closeCashierModal
    );

    cashierModal.addEventListener("click", function(event) {
        if (event.target === cashierModal) {
            closeCashierModal();
        }
    });

    document.addEventListener("keydown", function(event) {
        if (event.key === "Escape" && cashierModal.style.display === "flex") {
            closeCashierModal();
        }
    });

    createCashierForm.addEventListener("submit", async function(event) {
        event.preventDefault();
        setCreateCashierMessage("", false);

        const fullName = createCashierForm.elements.full_name.value.trim();
        const username = createCashierForm.elements.username.value.trim();
        const password = createCashierForm.elements.password.value;

        if (!fullName || !username) {
            setCreateCashierMessage("Full name and username are required.", true);
            return;
        }

        saveCashierButton.disabled = true;
        saveCashierButton.textContent = "Creating...";

        try {
            const response = await fetch(`${SMARTPOS_API_BASE_URL}/users/cashiers`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                credentials: "include",
                body: JSON.stringify({
                    full_name: fullName,
                    username,
                    password
                })
            });

            if (!response.ok) {
                setCreateCashierMessage(await getSmartPOSResponseMessage(
                    response,
                    "Unable to create cashier."
                ), true);
                return;
            }

            closeCashierModal();
            const usersLoaded = await loadManagedUsers();
            setUserManagementMessage(
                usersLoaded
                    ? "Cashier account created successfully."
                    : "Cashier was created, but the user list could not be refreshed.",
                !usersLoaded
            );
        } catch (error) {
            console.error("Cashier creation request failed:", error);
            setCreateCashierMessage(
                "Unable to connect to user management. Please try again.",
                true
            );
        } finally {
            cashierPasswordInput.value = "";
            saveCashierButton.disabled = false;
            saveCashierButton.textContent = "Create Cashier";
        }
    });

    loadManagedUsers();
}
