# Trinatra – Retail Billing Management System

A full-stack billing and inventory app built for small retail and grocery shops. I made this to practice building real REST APIs with FastAPI, SQLite, authentication, and a responsive frontend that works on both laptop and phone screens.

## What It Does

- **User login & roles:** Accounts use salted `PBKDF2-HMAC-SHA256` password hashing and signed Bearer tokens. The first account registered becomes `admin`; anyone signing up later gets the `staff` role and can create bills or restock items, while deleting products is restricted to `admin` (`403 Forbidden` for staff).
- **Product management:** Add, search, and delete products with category, price, unit (`kg`, `L`, `pcs`, `packet`), barcode, and low-stock threshold. Duplicate barcodes are rejected.
- **Billing (POS):** Build a multi-item cart with live totals. When a bill is saved, the backend generates an invoice number (`INV-0001`, `INV-0002`, ...), computes totals on the server, and deducts stock in the same transaction.
- **Inventory tracking:** Shows current stock value, flags items at or below their alert threshold, and supports quick restocking or manual stock adjustments.
- **Billing history & receipts:** Search past invoices by number or customer name, filter by payment method (`UPI`, `Cash`, `Card`), and open a printable receipt modal.
- **Sales reports:** Pulls overall revenue, average bill value, daily/monthly totals by date picker, and a payment-method breakdown.

## Tech Stack

- **Backend:** Python 3.12, FastAPI, SQLAlchemy, SQLite, Pydantic, Uvicorn
- **Frontend:** HTML, CSS (responsive desktop sidebar + mobile bottom nav), Vanilla JavaScript
- **Testing:** Postman collection (`postman/trinatra_collection.json`) with 18 passing assertions

## Folder Structure

```text
trinatra-billing-api/
├── backend/
│   ├── routers/
│   │   ├── auth.py        # register, login, /auth/me
│   │   ├── billing.py     # create bill & invoice history
│   │   ├── inventory.py   # stock list, low-stock, restock, adjust
│   │   ├── products.py    # CRUD + search/barcode lookup
│   │   └── reports.py     # summary, daily & monthly sales
│   ├── auth.py            # password hashing, token helpers & RBAC
│   ├── database.py        # SQLAlchemy + SQLite setup
│   ├── main.py            # FastAPI app, CORS & route protection
│   ├── models.py          # User, Product, Bill, BillItem tables
│   ├── schemas.py         # Pydantic request/response models
│   └── requirements.txt
├── frontend/
│   ├── css/styles.css
│   ├── js/app.js
│   └── index.html
└── postman/
    └── trinatra_collection.json