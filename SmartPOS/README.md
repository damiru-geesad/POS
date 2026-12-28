# 🛒 SmartPOS – Point of Sale System

A web-based Point of Sale (POS) system designed for general shops to manage products, inventory, sales, transactions, and business reports efficiently.

## 📌 About the Project

SmartPOS is a learning project developed to simplify daily shop operations through a user-friendly web application.

The system provides essential features for managing shop products, processing sales, monitoring inventory, printing receipts, and viewing sales reports.

## ✨ Features

- **Dashboard** – View sales summaries, recent transactions, top-selling products, and stock alerts.
- **Point of Sale (POS)** – Search products, manage cart items, calculate totals, and process payments.
- **Product Management** – Add, edit, delete, and search products.
- **Inventory Management** – Monitor stock levels, identify low-stock products, and add or remove stock quantities directly in MySQL.
- **Sales Reports** – View revenue, transactions, products sold, and sales charts.
- **Transaction Management** – View and filter sales history.
- **Receipt Printing** – Generate and print customer receipts.
- **Settings** – Manage shop information, currency, tax, receipt preferences, and appearance.

## 🛠️ Technologies Used

### Frontend
- HTML5
- CSS3
- JavaScript
- Font Awesome

### Backend
- Node.js
- Express.js

### Database
- MySQL 8.0
- MySQL2
- dotenv

## 📂 Project Structure

```text
SmartPOS/
│
├── frontend/
│   ├── index.html
│   ├── pages/
│   ├── css/
│   └── js/
│
├── backend/
│   ├── server.js
│   ├── db.js
│   ├── test-db.js
│   ├── .env
│   ├── .env.example
│   ├── .gitignore
│   └── package.json
│
└── README.md
```

*Note: Adjust the folder names above to match your actual project structure.*

## ⚙️ Installation and Setup

### 1. Clone the Repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
```

### 2. Navigate to the Project

```bash
cd SmartPOS
```

### 3. Install Backend Dependencies

```bash
cd backend
npm install
```

### 4. Configure Environment Variables

Create a `.env` file inside the backend folder.

```env
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=YOUR_MYSQL_PASSWORD
DB_NAME=smartpos_db
DB_PORT=3306
```

Replace `YOUR_MYSQL_PASSWORD` with your local MySQL password.

**Important:** Never upload your `.env` file or database credentials to GitHub.

### 5. Create the MySQL Database

Open MySQL and execute:

```sql
CREATE DATABASE smartpos_db;

USE smartpos_db;
```

Create the required tables:

- products
- sales
- sale_items
- users

### 6. Test Database Connection

```bash
node test-db.js
```

If the connection is successful, you should see:

```text
MySQL Database Connected Successfully!
Connected Database: smartpos_db
```

### 7. Start the Backend Server

```bash
npm run dev
```

If a development script is not configured yet, use:

```bash
node server.js
```

## 🔐 Environment Variables

| Variable | Description |
|---|---|
| DB_HOST | MySQL server host |
| DB_USER | MySQL username |
| DB_PASSWORD | MySQL password |
| DB_NAME | Database name |
| DB_PORT | MySQL port |

## 🚀 Future Improvements

- Barcode scanner integration
- Receipt printer hardware integration
- Customer management
- User authentication and authorization
- Advanced sales analytics
- Database-backed frontend API integration
- Backup and restore functionality

## 🎯 Project Purpose

This project is developed for educational purposes to gain practical experience in web development, JavaScript, backend development, database management, and software engineering.

## 👨‍💻 Author

**Damiru Geesad**

Computer Science Undergraduate

---

⭐ If you find this project interesting, feel free to explore the repository!