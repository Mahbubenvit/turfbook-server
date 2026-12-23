# Turf Booking API

## Run locally
1. `npm install`
2. `cp .env.example .env` and fill in the values
3. `npm run create-admin`
4. `npm run dev`

## API so far
| Method | Path | Who |
|---|---|---|
| POST | /api/auth/register, /login, /google, /logout | Public |
| GET | /api/auth/me | Logged in |
| GET | /api/admin/users | Admin |
| PATCH | /api/admin/users/:id | Admin |
| GET | /api/turfs, /api/turfs/:id | Public |
| GET | /api/turfs/mine | Owner |
| POST | /api/turfs | Owner |
| PATCH, DELETE | /api/turfs/:id | Owner (own turf) / Admin |
| GET | /api/bookings/slots | Logged in |
| POST | /api/bookings, /api/bookings/confirm | Player |
| GET | /api/bookings/mine | Player |
| GET | /api/bookings/owner | Owner |
| GET | /api/bookings | Admin |
| PATCH | /api/bookings/:id, /:id/cancel | Player (own booking) |
| PATCH | /api/bookings/:id/status | Owner |
| DELETE | /api/bookings/:id | Player (own booking) |

Payments use Stripe Checkout; set `STRIPE_SECRET_KEY` in `.env`.

## Design decision
The JWT is stored in an httpOnly cookie so page JavaScript cannot read it.
The token holds only the user id. Role and block status are read from the
database on each request, so an admin's change applies immediately.
