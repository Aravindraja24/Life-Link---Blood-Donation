# LifeLink — Blood Donor Portal

A starter full-stack donor registration website with a protected admin dashboard.

## Features
- Public donor registration: name, blood group, city, address, phone number and consent.
- SQLite database persistence (`data/donors.db`).
- Admin login and dashboard with total donor count.
- Breakdown by blood group and city.
- Filter donor records by city and blood group.
- Delete donor records and export records as CSV.
- Donor details are not exposed through public endpoints.

## Requirements
- Node.js 18 or newer
- npm

## Run locally
1. Extract this project.
2. Open a terminal in the project folder.
3. Install dependencies:
   ```bash
   npm install
   ```
4. Copy `.env.example` to `.env`.
5. Change `SESSION_SECRET` to a long random value and set a strong `ADMIN_PASSWORD`.
6. Start the server:
   ```bash
   npm start
   ```
7. Open `http://localhost:3000` for donor registration.
8. Open `http://localhost:3000/admin.html` for the admin dashboard.

Default username in `.env.example` is `admin`. Change the password before running.

## Important production checklist
This is a starter project, not a fully audited production deployment. Before collecting real donor data:
- Deploy only over HTTPS and set `NODE_ENV=production`.
- Replace Express's default in-memory session store with a persistent production session store.
- Add a proper CSRF protection strategy and operational monitoring.
- Restrict admin access further (strong password policy, MFA, least-privilege accounts).
- Define a privacy notice, retention/deletion policy and process for donor consent withdrawal.
- Back up and encrypt the database and backups; restrict filesystem access.
- Confirm applicable privacy/data-protection and healthcare-related requirements in your jurisdiction.
- Do not use this site to determine medical eligibility or promise a match; a qualified blood bank/medical team must verify eligibility and compatibility.

The app stores phone numbers and addresses, so treat the database and CSV exports as sensitive personal information.
