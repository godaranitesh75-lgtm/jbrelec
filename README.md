# JBR Electrical

Product catalogue and ordering website built with React, Vite, Express, Prisma, and PostgreSQL.

## Run locally

1. Install frontend dependencies with `npm install` and start the storefront with `npm run dev`.
2. Install backend dependencies from `backend` with `npm install`.
3. Configure the backend environment (`DATABASE_URL`, `JWT_SECRET`, and `CORS_ORIGIN`). Run `npm run setup` from `backend` only for a new, disposable local database; its seed deletes existing records and requires `ALLOW_DESTRUCTIVE_SEED=true`.
4. Start the API from `backend` with `npm run dev`.

The storefront reads products from the backend API. Customers can register, sign in, save a delivery address during checkout, place an order, and view its status in their account. WhatsApp and email order requests remain available as enquiry options.

See [SETUP_GUIDE.md](./docs/SETUP_GUIDE.md), [DATABASE_SETUP.md](./docs/DATABASE_SETUP.md),
and [PROFESSIONAL_DEPLOYMENT.md](./docs/PROFESSIONAL_DEPLOYMENT.md) for deployment and database details.
