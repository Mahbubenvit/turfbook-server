# TurfBook API (server)

REST API for **TurfBook**, a turf booking app where players book hourly slots on football, cricket, basketball, tennis and badminton turfs, pay online, and turf owners approve the bookings.

- **Client repo:** `https://github.com/Mahbubenvit/turfbook-client`
- **Live client:** `https://turfbook-mahbub.vercel.app`
- **Live API:** `https://turfbook-server-7p85.onrender.com`

## The problem

Booking a turf usually means phone calls and chat messages, double bookings, and cash handling. TurfBook lets a player see which hours are free, pay online, and lets the owner confirm, while the server guarantees a slot can never be booked twice.

## Roles

| Role | What they can do |
|---|---|
| **Player** | Browse turfs, book an hour, pay with Stripe, see their booking history and payment status, cancel (paid bookings are refunded), edit or delete only their own bookings. |
| **Turf owner** | Create, edit and delete their own turfs, see bookings on their turfs, approve, complete or cancel them (cancelling refunds), see revenue stats. |
| **Admin** | See all users, change a user's role, block or unblock users, see every booking and payment, see platform-wide stats. |

Each role lands on its own dashboard with its own menu and data. The role is enforced by middleware on the server, not only hidden in the UI.

## Demo logins

| Role | Email | Password |
|---|---|---|
| Admin | `admin.demo@turf.com` | see `scripts/seed.js` |
| Turf owner | `owner@turf.com` | see `scripts/seed.js` |
| Player | `player@turf.com` | see `scripts/seed.js` |

Payments run in **Stripe test mode**. Use card `4242 4242 4242 4242`, any future expiry, any CVC. Declined card: `4000 0000 0000 0002`.

## Features

- Email and password registration and login, plus Google login (the Google token is verified on the server).
- JWT auth. `verifyToken` runs on every private route and `verifyRole(...)` blocks calls outside a user's role, even with a valid token.
- Full CRUD on **turfs** and **bookings**. Ownership is checked on the server: owners change only their own turfs, players change only their own bookings.
- Turf listing with **server-side search, filter (sport, area, price), sort and pagination**.
- Booking flow: browse, open details, pick a slot, pay with Stripe Checkout, save to the database.
- **Payment is verified on the server** by asking Stripe for the session before a booking is marked Paid. The browser is never trusted.
- Status flow: `Pending -> Paid -> Approved -> Completed`, or `Cancelled`. Players and owners can only make the transitions their role allows.
- Cancelling a paid booking refunds it (idempotent, so a repeated request cannot refund twice).
- Role-based stats endpoint (`/api/stats`) with totals, status counts and a 7-day series for the dashboard charts.
- Input validated with zod on every write endpoint.

## Business rules enforced on the server

1. **No double booking.** A unique partial index on `(turf, date, hour)` where `active: true` lets the database reject a second booking even when two users click at the same instant.
2. **Price comes from the database**, never from the request.
3. **Past slots and hours outside opening times are rejected.**
4. A `Pending` booking that was never paid frees its slot after the Stripe session expires.
5. A turf with running bookings cannot be deleted.
6. An admin cannot change their own role or block themselves. Only `player` and `owner` can be chosen at registration.

## Tech stack

Node.js, Express 5, MongoDB with Mongoose 9, zod 4, jsonwebtoken, bcryptjs, google-auth-library, Stripe (test mode), cookie-parser, cors.

## API

| Method | Path | Who |
|---|---|---|
| POST | `/api/auth/register`, `/login`, `/google`, `/logout` | Public |
| GET | `/api/auth/me` | Logged in |
| GET | `/api/turfs` (`search`, `sport`, `minPrice`, `maxPrice`, `sort`, `page`, `limit`) | Public |
| GET | `/api/turfs/meta`, `/api/turfs/:id` | Public |
| GET | `/api/turfs/mine` | Owner |
| POST | `/api/turfs` | Owner |
| PATCH, DELETE | `/api/turfs/:id` | Owner of that turf, or admin |
| GET | `/api/bookings/slots?turfId=&date=` | Public |
| POST | `/api/bookings`, `/api/bookings/confirm` | Player |
| GET | `/api/bookings/mine` | Player |
| PATCH | `/api/bookings/:id`, `/api/bookings/:id/cancel` | Player (own booking) |
| DELETE | `/api/bookings/:id` | Player (own, cancelled and unpaid only) |
| GET | `/api/bookings/owner` | Owner |
| PATCH | `/api/bookings/:id/status` | Owner of that turf |
| GET | `/api/bookings` | Admin |
| GET | `/api/admin/users` | Admin |
| PATCH | `/api/admin/users/:id` | Admin |
| GET | `/api/stats` | Logged in (data depends on role) |

## Where the token is stored, and why

The JWT is stored in an **httpOnly cookie** (`SameSite=Lax`, `Secure` in production, 7 days). It is not kept in `localStorage`.

- JavaScript on the page cannot read an httpOnly cookie, so an XSS bug cannot steal the token. `localStorage` can be read by any script on the page.
- The browser sends the cookie automatically, so the frontend never touches the token.
- `SameSite=Lax` stops other sites from sending authenticated requests on the user's behalf.

## Design decision: the token carries only the user id

The JWT holds just the user id. The role and the blocked flag are read from the database on every request.

**Why:** if the role were inside the token, a blocked user, or a user whose role was just changed, would keep their old powers until the token expired (7 days). Reading from the database costs one small query per request, and in return an admin's block or role change takes effect on the very next request. For an app where admins manage users, that trade is worth it.

A second decision goes with it: the Next.js client proxies `/api/*` to this server, so the browser sees one origin. The cookie stays first-party and cross-site cookie problems never come up.

## Run locally

```bash
npm install
cp .env.example .env     # then fill in the values
npm run create-admin     # creates the admin from ADMIN_EMAIL / ADMIN_PASSWORD
npm run seed             # optional: demo owner + 14 sample turfs across 6 cities
npm run dev              # http://localhost:5050 (or your PORT)
```

### Environment variables

| Name | Purpose |
|---|---|
| `PORT` | Server port |
| `MONGODB_URI` | MongoDB connection string |
| `JWT_SECRET` | Long random string used to sign tokens |
| `GOOGLE_CLIENT_ID` | Same client ID the frontend uses, to verify Google tokens |
| `CLIENT_URL` | Frontend origin (CORS) and Stripe return URLs |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Used by `npm run create-admin` |
| `STRIPE_SECRET_KEY` | Stripe **test** secret key (`sk_test_...`) |
| `DEMO_LOGINS` | Optional. Set to `off` to disable the one-click demo login endpoint (`POST /api/auth/demo`). It only logs in the three seeded demo accounts, and those accounts are protected from role changes and blocking. |

Secrets live only in environment variables. `.env` is git-ignored.

## Known limitations

No image upload (turfs use an image link), no email notifications, and no automated tests yet.
