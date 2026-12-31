# QuickKart

Single-store grocery delivery app built with Next.js 16, TypeScript, Tailwind CSS, Supabase Auth/Postgres, and Razorpay.

## Workspace audit

The supplied workspace had no application source, package manifest, or Supabase schema. This is a clean implementation based on the QuickKart specification. The SQL migration creates the schema, role controls, RLS policies, checkout functions, status history, and delivery assignment model.

## What is included

- Responsive customer storefront, search, categories, product quantities, and a persistent `quickkart-cart`.
- Email/password registration and login using cookie-backed Supabase SSR sessions.
- Address add/edit/delete/default selection and one-click GPS lookup with reverse geocoding. GPS returns a coordinate and approximate nearby address; it cannot promise an exact house number.
- COD checkout that reserves stock and writes the order plus item snapshots in one database transaction.
- Razorpay order creation, server signature and amount verification, idempotent payment updates, and a signed webhook route.
- Expiry for unpaid UPI reservations: the database releases stock during new checkouts and signed webhook reconciliation, with a protected 15-minute Vercel Schedule for background cleanup.
- Persistent order confirmation, status timeline, order history, cancellation before dispatch, and Supabase Realtime updates.
- Admin dashboard, order status management, product/inventory management, low-stock reporting, and staff assignment.
- Delivery dashboard restricted to assigned orders. Couriers can explicitly share live GPS while an active delivery is in progress; customers see the courier and destination on the order map.
- Six-digit customer handoff codes. The courier must verify the code before completing an order; codes are stored in a table with no direct browser read access and failed attempts are capped.
- The database limits delivery accounts to two slots.
- A complete first migration and seed products/settings.

## Setup

1. Install Node.js 20.9 or newer.
2. Create a Supabase project and copy `.env.example` to `.env.local`. Fill the Supabase URL and anon key. Keep the service-role and Razorpay secrets server-only.
3. In Supabase SQL Editor, run the migrations in order: `supabase/migrations/001_quickkart.sql`, `002_legacy_schema_alignment.sql`, and `003_live_delivery_tracking.sql`. Then run `supabase/seed.sql`.
4. Install and start the app:

   ```bash
   npm install
   npm run dev
   ```

5. Open `http://localhost:3000`. Create the first customer account. Confirm the email if Supabase email confirmation is enabled.
6. Promote the store owner in the Supabase SQL Editor using the documented one-time owner bootstrap function:

   ```sql
   select public.quickkart_bootstrap_admin('owner@example.com');
   ```

   The function only succeeds for the project database owner and only while there is no admin profile. It cannot be called by a browser user.
7. Add Razorpay test credentials to `.env.local` for UPI, webhook verification, and refunds. Configure the webhook URL as `/api/payments/webhook`; subscribe to `payment.captured`, `payment.failed`, `refund.processed`, and `refund.failed`.
8. Set a random `CRON_SECRET` in `.env.local` and the Vercel project settings so the schedule can expire abandoned online checkouts.
9. Run `npm run typecheck`, `npm run lint`, and `npm run build` before deployment. Add environment variables in Vercel, then deploy.

## Security model

- Browser clients use only the Supabase anon key and authenticated user cookies.
- The `profiles.role` column is not client-updatable. The SQL migration creates new users as customers; the one-time bootstrap function creates the first admin. Admins assign at most two delivery slots.
- RLS is enabled on every public table. Orders are created, cancelled, transitioned, and reconciled through narrow database functions. Client-supplied totals and status values are ignored.
- COD stock reservation, order creation, and item snapshots run in one Postgres transaction. Concurrent checkout requests lock product rows before checking/decrementing stock.
- Razorpay signatures and amounts are verified on the server. The webhook verifies the raw-body HMAC and is idempotent.

## Delivery estimates and live tracking

The estimated min/max delivery window is configurable in `store_settings` and is snapshotted on each order. Order status and courier location changes update the tracking screen through Supabase Realtime. A courier starts location sharing from the assigned delivery card and can stop it at any time; the browser must allow location access. GPS availability and precision depend on the device and network, so the written delivery address remains available as a fallback.

## Deployment checklist

- Add the environment variables in `.env.local` / Vercel project settings.
- Confirm the store address, fee, free-delivery threshold, delivery estimate, product stock, and prices in Supabase.
- Configure email redirect URLs for the deployed host in Supabase Auth.
- Add the deployed Razorpay webhook URL and secret.
- Test with Razorpay test mode and two dedicated delivery test users before accepting real payments.
- Configure Supabase backups, SMTP, monitoring, rate limits, and the store’s refund/cancellation policy before live operation.

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Grocery catalogue |
| `/cart` | Cart and checkout |
| `/login` | Sign in / register |
| `/profile` | Customer profile |
| `/addresses` | Saved delivery addresses |
| `/orders` | Order history |
| `/orders/[id]` | Persistent confirmation and tracking |
| `/admin` | Owner dashboard and inventory/orders |
| `/delivery` | Assigned delivery queue |

