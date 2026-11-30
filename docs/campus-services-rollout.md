# Campus services rollout and presentation guide

## Local presentation

The migrated SQLite presentation database contains four shops and five orders. The original administrator retains the same account, password and status. Start the API and web client with `npm run demo`. To prepare a new local checkout, run `npm ci` followed by `npm run demo:setup`. Setup applies pending local migrations and seeds the named records. Re-running it preserves order progress, prices and account passwords.

Use separate browser profiles for each participant. Use your existing administrator credentials. These presentation logins are for local SQLite.

| Role | Email | Initial presentation password |
| --- | --- | --- |
| Customer | customer@uniserve.local | Customer123! |
| Courier | rider@uniserve.local | Rider123! |
| Printing entrepreneur | printing@uniserve.local | Shop123! |
| Marketplace entrepreneur | entrepreneur@uniserve.local | Shop123! |

1. In Marketplace, open Campus Print Hub using its logo. Check the highlighted pin, pickup description and landmarks. Select document printing to see the catalog image in the basket and summary. From seller settings and products, change or remove a logo or image and check the customer view.
2. Open the active field worksheets order. The printing entrepreneur can download the original worksheet. Use the courier account to reply to the customer and entrepreneur separately. Confirm the customer sees only their conversation. Have the entrepreneur mark the order ready, progress the delivery through pickup and transit, and optionally confirm receipt of payment on delivery. Both channels then become read-only.
3. Place a fresh printing order. Add multiple files, remove or replace one before checkout, select printing instructions, and choose a campus drop-off. Check the final document list as the printing entrepreneur. Copies and paper settings are instructions. The quoted total uses the selected catalog quantities. Browser uploads display byte progress and Android uses pending status.
4. Place an errand using the document collection item. Choose a configured landmark or an in-campus pin. Check that an outside pin is rejected. Claim the order as a courier and follow the existing preparation and delivery steps.
5. In Admin / Orders, search the order ID, choose a business or status, or filter by year, month, day, time and custom date range. Change the sort direction. Completed and cancelled orders remain visible. Date and clock filters apply to creation time in Manila. A page holds up to 20 orders.
6. In Admin / Approvals, allow and block a fictional entrepreneur email. For a seller with an existing session, confirm that blocking removes seller access on refresh. A customer-owner keeps their buying access. Check audit history through the admin API. For a new customer, register with an address at either supported BukSU domain and confirm the customer workspace opens immediately. Students, faculty and staff share the customer role. Courier and admin privileges follow their own approval rules.

## Configuration and migration

- `DATABASE_URL` selects the database. Local setup uses `prisma/migrations` and a SQLite file. For a PostgreSQL deployment, configure the production variables, run `npm run cloud:build` and `npm run cloud:migrate` in the deployment checkout. The cloud build generates a provider-specific client. Take a database backup before applying the migration to a live deployment.
- Customer registration accepts exactly `@buksu.edu.ph` and `@student.buksu.edu.ph`. Domain validation runs on the server. Existing accounts keep their original login and order history.
- `CAMPUS_AREA_JSON` contains a closed polygon in longitude/latitude order and a named landmark directory. Use the shape documented in `.env.example`. The app uses the selected Malaybalay Main Campus outline and its nine landmarks in development and production. Set this variable only to override the bundled area. Its ring and points derive from copyright OpenStreetMap contributors, available under the [Open Database License](https://www.openstreetmap.org/copyright). The data file records the node IDs and outline version. [Mapped campus outline](https://www.openstreetmap.org/way/179731388)
- `PRINT_FILE_MAX_MB` defaults to 5 per file, `PRINT_ORDER_MAX_MB` to 12 per order and `PRINT_RETENTION_DAYS` to 30 after recorded delivery or cancellation. Documents are private database blobs committed with the order. Cleanup runs on startup and hourly. Catalog thumbnails are public WebP assets. Printed files have no public URL.
- The migration extends existing users, shops, products, order items, orders and chat messages. New tables hold entrepreneur email rules and audit events, thumbnails and print documents. Indexed order dates and Manila minutes support history. Names captured during migration reflect the available records at migration time. Unrecorded past payment or cancellation data remains unknown.
- Chat uses persistent database messages and authenticated long polling. Reads, updates and sends are checked against the current assignment. New messages identify the channel and recipient. Closed chats are retained with their transaction. Legacy messages with ambiguous recipients stay archived. A seller block immediately restricts seller access even where orders are still active. The application has no automatic replacement seller for such orders.

## API changes

| API | Change |
| --- | --- |
| `GET /api/auth/policy`, `POST /api/auth/register`, `POST /api/auth/login` | Domain discovery, immediate registration and password sign-in. |
| `GET, POST /api/admin/entrepreneur-emails`, `DELETE /api/admin/entrepreneur-emails/:id`, `GET /api/admin/entrepreneur-emails/audit` | Admin-only email lists, reasons, revocation and audit. |
| `GET /api/admin/transactions`, `GET /api/admin/orders` | Filtered, paginated history and paginated legacy order listing. The admin workspace retrieves an active-order count and a small preview. |
| `GET /api/campus`, `GET /api/thumbnails/:id` | Configured campus geometry, landmarks and public catalog thumbnails. |
| Shop applications, profile and item creation/update | Seller eligibility, campus pickup validation, business identity and product media. |
| `POST /api/customer/orders`, order cancellation and courier delivery updates | Endpoint validation, order-time snapshots, optional print documents, cancellation timestamp and explicit payment confirmation. |
| `GET /api/print-limits`, `GET /api/print-orders/:id/documents`, `GET /api/print-orders/:id/documents/:documentId` | Limits and authorized shop-owner listing/download. |
| `GET, POST /api/chat/:orderId/:channel`, `GET .../updates`, `POST .../read` | Participant-scoped messaging, updates, unread state and read receipts. Channel values are `customer` and `shop`. Earlier customer/courier send routes use the same access checks. |

## Verification and open deployment checks

69 automated tests passed across 19 files. The frontend production build and server TypeScript build passed. Four independent Edge browser sessions covered customer, seller, courier and admin navigation at 320, 390 and 1440 pixels, including seller draft recovery and keyboard focus. The SQLite presentation has five orders, four messages, one private document and two stored thumbnails. A foreign-key check passed and the administrator account signature matched before and after migration and seeding.

Both PostgreSQL migrations were exercised with a legacy order in a disposable embedded PostgreSQL engine. The order, stored amount semantics, business name and Manila midnight conversion survived. The cloud service has not been deployed. Physical Android installation and downloads require a device check.

## Changed and added files

- `.env.example`
- `README.md`
- `docs/cloud-pilot.md`
- `package-lock.json`
- `package.json`
- `prisma/cloud/migrations/20261130000000_campus_services/migration.sql`
- `prisma/fixtures/field-observation.png`
- `prisma/fixtures/malaybalay-main-campus.json`
- `prisma/fixtures/print-hub.webp`
- `prisma/fixtures/print-sample.webp`
- `prisma/migrations/20261130000000_campus_services/migration.sql`
- `prisma/schema.prisma`
- `prisma/seed.ts`
- `render.yaml`
- `scripts/map-pilot.mjs`
- `server/src/app.ts`
- `server/src/db/public.ts`
- `server/src/middleware/authenticate.ts`
- `server/src/modules/admin/admin.routes.ts`
- `server/src/modules/admin/email.routes.ts`
- `server/src/modules/admin/transactions.test.ts`
- `server/src/modules/admin/transactions.ts`
- `server/src/modules/auth/auth.routes.ts`
- `server/src/modules/auth/auth.service.ts`
- `server/src/modules/auth/eligibility.ts`
- `server/src/modules/auth/email-access.test.ts`
- `server/src/modules/campus.ts`
- `server/src/modules/campusGeometry.ts`
- `server/src/modules/chat.test.ts`
- `server/src/modules/chat.ts`
- `server/src/modules/customer/customer.routes.ts`
- `server/src/modules/location.test.ts`
- `server/src/modules/location.ts`
- `server/src/modules/media.ts`
- `server/src/modules/printing.test.ts`
- `server/src/modules/printing.ts`
- `server/src/modules/rider/rider.routes.ts`
- `server/src/modules/shop/shop.routes.ts`
- `server/src/modules/workspace.routes.ts`
- `server/src/server.ts`
- `server/src/workspace.test.ts`
- `server/test/global-setup.ts`
- `server/test/verified-agent.ts`
- `src/App.tsx`
- `src/components/AuthScreen.tsx`
- `src/components/Media.tsx`
- `src/components/maps/CampusMap.tsx`
- `src/components/maps/campusMap.css`
- `src/components/workspace/Modal.tsx`
- `src/lib/apiClient.ts`
- `src/lib/authClient.ts`
- `src/lib/campus.ts`
- `src/lib/workspace.ts`
- `src/portals/live/AdminWorkspace.tsx`
- `src/portals/live/CustomerProfile.tsx`
- `src/portals/live/EntrepreneurEmails.tsx`
- `src/portals/live/Marketplace.tsx`
- `src/portals/live/OrderDetails.tsx`
- `src/portals/live/PrintDocuments.tsx`
- `src/portals/live/SellerWorkspace.tsx`
- `src/portals/live/TransactionChat.tsx`
- `src/portals/live/TransactionHistory.tsx`
- `src/portals/live/marketplace.css`
- `src/styles.css`
- `docs/campus-services-rollout.md`
