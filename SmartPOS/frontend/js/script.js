
//Product page (Add , Edit, Delete Btns)

const productTableBody = document.getElementById("productTableBody");

if (productTableBody) {
const addProductBtn = document.getElementById("addProductBtn");
const productModal = document.getElementById("productModal");
const closeModalBtn = document.getElementById("closeModalBtn");



addProductBtn.addEventListener("click", function() {

    editingRow = null;

    productForm.reset();

    saveProductBtn.textContent = "Add Product";

    productModal.style.display = "flex";

});




closeModalBtn.addEventListener("click", function() {

    productModal.style.display = "none";

    productForm.reset();

    editingRow = null;

    saveProductBtn.textContent = "Add Product";

});


const productForm = document.getElementById("productForm");

const saveProductBtn = document.getElementById("saveProductBtn");
let editingRow = null;


productForm.addEventListener("submit",function(event){

    event.preventDefault();

    const name = document.getElementById("productName").value;
    const code = document.getElementById("productCode").value;
    const barcode = document.getElementById("productBarcode").value.trim();
    const category = document.getElementById("productCategory").value;
    const price = document.getElementById("productPrice").value;
    const quantity = document.getElementById("productQuantity").value;


    if(editingRow){

        const cells = editingRow.querySelectorAll("td");

        cells[0].textContent = code;
        cells[1].textContent = name;
        cells[2].textContent = barcode;
        cells[3].textContent = category;
        cells[4].textContent = "Rs. " + Number(price).toFixed(2);
        cells[5].textContent = quantity;

}   else {

        const newRow = document.createElement("tr");

        newRow.innerHTML = `
            <td>${code}</td>
            <td>${name}</td>
            <td>${barcode}</td>
            <td>${category}</td>
            <td>Rs. ${Number(price).toFixed(2)}</td>
            <td>${quantity}</td>
            <td>
                <button class="edit-btn" title="Edit Product">
                    <i class="fa-solid fa-pen"></i>
                </button>

                <button class="delete-btn" title="Delete Product">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </td>
        `;

        productTableBody.appendChild(newRow);
}

    saveProducts();

    productForm.reset();

    editingRow = null;

    saveProductBtn.textContent = "Add Product";

    productModal.style.display = "none";

    filterProducts();

});

productTableBody.addEventListener("click",function(event){
    const deleteBtn = event.target.closest(".delete-btn");

    if(deleteBtn){

        const row = deleteBtn.closest("tr");

        const confirmDelete = confirm("Are you sure you want to delete this product?");

        if (confirmDelete) {
            row.remove();
            saveProducts();
        }
    }
});

productTableBody.addEventListener("click",function(event){
    const editBtn = event.target.closest(".edit-btn");

    if(editBtn){
        editingRow = editBtn.closest("tr");

        const cells = editingRow.querySelectorAll("td");

        document.getElementById("productCode").value = cells[0].textContent;
        document.getElementById("productName").value = cells[1].textContent;
        document.getElementById("productBarcode").value = cells[2].textContent;
        document.getElementById("productCategory").value = cells[3].textContent;
        document.getElementById("productPrice").value = cells[4].textContent.replace("Rs.", "").trim();
        document.getElementById("productQuantity").value = cells[5].textContent;

        saveProductBtn.textContent = "Update Product";

        productModal.style.display = "flex";
    }
});

//Products page Search and Filter


const productSearch = document.getElementById("productSearch");
const categoryFilter = document.getElementById("categoryFilter");

if (productSearch && categoryFilter) {

    productSearch.addEventListener("input", filterProducts);

    categoryFilter.addEventListener("change", filterProducts);

}

function filterProducts() {

    const searchValue = productSearch.value.toLowerCase();
    const selectedCategory = categoryFilter.value;
    const rows = productTableBody.querySelectorAll("tr");

    rows.forEach(function(row) {

        const productCode = row.cells[0].textContent.toLowerCase();
        const productName = row.cells[1].textContent.toLowerCase();
        const productCategory = row.cells[3].textContent;

        const productBarcode = row.cells[2].textContent.toLowerCase();

        const matchesSearch =
            productName.includes(searchValue) ||
            productCode.includes(searchValue) ||
            productBarcode.includes(searchValue);

        const matchesCategory =
            selectedCategory === "" ||
            productCategory === selectedCategory;

        if (matchesSearch && matchesCategory) {
            row.style.display = "";
        } else {
            row.style.display = "none";
        }

    });
}


// Save Products to Local Storage

function saveProducts() {

    const rows = productTableBody.querySelectorAll("tr");
    const products = [];

    rows.forEach(function(row) {

        const cells = row.querySelectorAll("td");

        const product = {
            code: cells[0].textContent,
            name: cells[1].textContent,
            barcode: cells[2].textContent,
            category: cells[3].textContent,
            price: cells[4].textContent,
            quantity: cells[5].textContent
        };

        products.push(product);

    });

    localStorage.setItem("products", JSON.stringify(products));

}




// Load Products from Local Storage

function loadProducts() {

    const savedProducts = localStorage.getItem("products");

    // First time loading
    if (!savedProducts) {

        saveProducts();

        return;
    }

    productTableBody.innerHTML = "";

    const products = JSON.parse(savedProducts);

    products.forEach(function(product) {

        const newRow = document.createElement("tr");

        newRow.innerHTML = `
            <td>${product.code}</td>
            <td>${product.name}</td>
            <td>${product.barcode || ""}</td>
            <td>${product.category}</td>
            <td>${product.price}</td>
            <td>${product.quantity}</td>

            <td>
                <button class="edit-btn" title="Edit Product">
                    <i class="fa-solid fa-pen"></i>
                </button>

                <button class="delete-btn" title="Delete Product">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </td>
        `;

        productTableBody.appendChild(newRow);

    });

}


loadProducts();

const barcodeInput = document.getElementById("barcodeInput");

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
}

const posProductList = document.getElementById("posProductList");

if(posProductList){
    function loadPOSProducts(){
        const savedProducts = localStorage.getItem("products");

        posProductList.innerHTML = "";

        if(!savedProducts){
            posProductList.innerHTML = "<p>No products available.</p>";
            return;
        }

        const products = JSON.parse(savedProducts);

        if(products.length === 0){
            posProductList.innerHTML = "<p>No products available.</p>";
            return;
        }

        products.forEach(function(product){
            const productCard = document.createElement("div");

            productCard.classList.add("pos-product-card");
            productCard.dataset.code = product.code;

            productCard.innerHTML = `
                <h4>${product.name}</h4>
                <p>${product.code}</p>
                <h3>${product.price}</h3>
                <p>Stock: ${product.quantity}</p>
                <button class="add-to-cart-btn">
                    <i class="fa-solid fa-plus"></i>
                    Add to Cart
                </button>
            `;

            posProductList.appendChild(productCard);
        });
    }
      loadPOSProducts();

}

const posSearch = document.getElementById("posSearch");
if(posSearch && posProductList){
    posSearch.addEventListener("input",function(){
        const searchValue = posSearch.value.toLowerCase();
        const productCards = posProductList.querySelectorAll(".pos-product-card");

        productCards.forEach(function(card){
            const productName =card.querySelector("h4").textContent.toLocaleLowerCase();
            const productCode = card.querySelector("p").textContent.toLocaleLowerCase();

            if(
                productName.includes(searchValue) || productCode.includes(searchValue)
            ){
                card.style.display ="";
            }else{
                card.style.display ="none";
            }
        });
    });
}


// POS Page - shopping cart

if (posProductList){
    let cart = [];

    const cartItems = document.getElementById("cartItems");
    const cartCount = document.getElementById("cartCount");
    const cartSubtotal = document.getElementById("cartSubtotal");
    const cartTotal = document.getElementById("cartTotal");
    const discountInput = document.getElementById("discountInput");
    const checkoutBtn = document.getElementById("checkoutBtn");
    const checkoutModal = document.getElementById("checkoutModal");
    const closeCheckoutBtn = document.getElementById("closeCheckoutBtn");

    const checkoutTotal = document.getElementById("checkoutTotal");
    const cashReceived = document.getElementById("cashReceived");
    const cashBalance = document.getElementById("cashBalance");

    posProductList.addEventListener("click", function(event){

        const addButton = event.target.closest(".add-to-cart-btn");
        if(!addButton) return;

        const productCard = addButton.closest(".pos-product-card");
        const productCode = productCard.dataset.code;
        const savedProducts = JSON.parse(
            localStorage.getItem("products") || "[]"
        );

        const product = savedProducts.find(function(items){
            return items.code === productCode;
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
                code: product.code,
                name: product.name,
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

            cartRow.innerHTML = `
             <div>
                    <h4>${item.name}</h4>
                    <p>Rs. ${item.price.toFixed(2)}</p>
                </div>

                <div class="cart-item-quantity">
                    <button class="quantity-btn decrease-btn" data-code="${item.code}">−</button>
                    <span>${item.quantity}</span>

                    <button class="quantity-btn increase-btn" data-code="${item.code}">+</button>
                </div>
                <button class="remove-cart-btn" data-code="${item.code}">
                    <i class="fa-solid fa-trash"></i>
                </button>

                <strong>Rs. ${itemTotal.toFixed(2)}</strong>
            `;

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
    confirmPaymentBtn.addEventListener("click", function() {

        const total = Number(
            checkoutTotal.textContent
                .replace("Rs.", "")
                .replace(/,/g, "")
                .trim()
        );

        const received = Number(cashReceived.value);

        if (
            cashReceived.value.trim() === "" ||
            !Number.isFinite(received) ||
            received < 0
        ) {
            alert("Please enter a valid cash amount!");
            return;
        }

        if (received < total) {
            alert("Insufficient payment! Please enter the correct amount.");
            return;
        }

        // Get latest products
        const products = JSON.parse(
            localStorage.getItem("products") || "[]"
        );

        // Check stock availability
        for (const item of cart) {

            const product = products.find(function(p) {
                return p.code === item.code;
            });

            if (!product || Number(product.quantity) < item.quantity) {
                alert("Insufficient stock for " + item.name);
                return;
            }
        }

        // Reduce product stock
        cart.forEach(function(item) {

            const product = products.find(function(p) {
                return p.code === item.code;
            });

            product.quantity = Number(product.quantity) - item.quantity;

        });

        // Save updated stock
        localStorage.setItem("products", JSON.stringify(products));
        // Save Sale History

const subtotal = Number(
    cartSubtotal.textContent
        .replace("Rs.", "")
        .replace(/,/g, "")
        .trim()
);

const discount = subtotal - total;

const sale = {
    invoiceId: "INV" + Date.now(),

    date: new Date().toISOString(),

    customer: "Walk-in Customer",

    paymentMethod: "Cash",

    items: cart.map(function(item) {
        return {
            code: item.code,
            name: item.name,
            price: item.price,
            quantity: item.quantity
        };
    }),

    subtotal: subtotal,
    discount: discount,
    total: total,
    cashReceived: received,
    change: received - total,
    status: "Completed"
};

const sales = JSON.parse(
    localStorage.getItem("sales") || "[]"
);

sales.push(sale);

localStorage.setItem("sales", JSON.stringify(sales));
        // Clear cart
        cart = [];

        if (discountInput) {
            discountInput.value = 0;
        }

        displayCart();

        checkoutModal.style.display = "none";

        alert("Payment Successful!");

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
                const products = JSON.parse(localStorage.getItem("products") || "[]");
                const product = products.find(function(p){
                    return p.code === code;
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

// Transactions Page - Load Sales History

const transactionTableBody = document.getElementById("transactionTableBody");

if (transactionTableBody) {

    function loadTransactions() {

        const sales = JSON.parse(
            localStorage.getItem("sales") || "[]"
        );

        transactionTableBody.innerHTML = "";

        sales.forEach(function(sale) {

            const row = document.createElement("tr");

            const saleDate = new Date(sale.date);

            row.innerHTML = `
                <td>#${sale.invoiceId}</td>
                <td>${saleDate.toLocaleDateString()}</td>
                <td>${sale.customer}</td>
                <td>${sale.paymentMethod}</td>
                <td>Rs. ${sale.total.toFixed(2)}</td>
                <td><span class="completed">${sale.status}</span></td>
                <td>
                    <button class="view-btn">
                        <i class="fa-solid fa-eye"></i>
                    </button>
                </td>
            `;

            transactionTableBody.appendChild(row);

        });

    }

    loadTransactions();

    // Update Transaction Statistics

const sales = JSON.parse(
    localStorage.getItem("sales") || "[]"
);

document.getElementById("totalTransactions").textContent =
    sales.length;

document.getElementById("completedTransactions").textContent =
    sales.filter(sale => sale.status === "Completed").length;

document.getElementById("pendingTransactions").textContent =
    sales.filter(sale => sale.status === "Pending").length;

document.getElementById("cancelledTransactions").textContent =
    sales.filter(sale => sale.status === "Cancelled").length;

}
