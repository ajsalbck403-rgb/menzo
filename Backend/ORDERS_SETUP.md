# MENZO orders setup

## Sign-in

Both sign-in screens use an email address, not a username.

- Customer sign-in: open `/login` and enter the registered email and password. New customer accounts must complete email OTP verification. Use **Forgot password?** if the password was changed or forgotten.
- Admin sign-in: open `/admin/login`. The email must belong to a database user with the `admin` role. A customer account by itself cannot sign in as an admin.

To create or reset an admin account, open PowerShell in `Backend` and run:

```powershell
node .\createAdmin.js admin@example.com "YourNewPassword123" "Admin Name"
```

Use your own email and a new password in place of the examples. This command promotes an existing email or creates the account and sets its password. Do not paste passwords into chat.

If the login page says it cannot connect, start the backend and frontend in separate terminals:

```powershell
# Backend
cd Backend
node .\server.js
```

```powershell
# Frontend
cd Frontend
npm run dev
```

## Order prerequisites

The backend `.env` needs `MONGODB_URI`, `JWT_SECRET`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and optionally `DELIVERY_FEE` and `FREE_DELIVERY_ABOVE`. Orders do not add tax. The Razorpay values must be a matching test key pair. The frontend receives the public key ID from the backend; never place the key secret in the frontend environment.

MongoDB transactions require a replica set (MongoDB Atlas provides one). From `Backend`, run `node .\scripts\checkTransactions.js` to check transaction support before placing test orders.

Order and stock routes are mounted under `/api/orders` and `/api/admin/orders`. Customer order APIs enforce ownership. Payment retries reuse the existing order. The invoice is generated as a PDF by the backend.
