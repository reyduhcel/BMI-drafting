# BMI Drafting Scheduler

A scheduling tool for Burns & McDonnell drafting sessions. Project engineers book time with drafters Jayanti or Sadique across a weekly calendar view.

## Features

- **Weekly Calendar** – Mon–Fri, 9 AM–5 PM, with live slot availability
- **Booking Form** – Select drafter, project details, stage, locations, and @burnsmcd.com email
- **Conflict Detection** – If a slot is taken, suggests the next available time
- **Email Notifications** – Confirmation to engineer + assignment to drafter (via Resend)
- **Cancellation Flow** – Cancel link in email → `/cancel/:token` page
- **Admin Panel** – `/admin` with password-protected full booking management

## Project Structure

```
webapp/   React + Vite frontend (port 8000)
backend/  Hono + Bun + Prisma backend (port 3000)
```

## Backend API

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/bookings/week?weekStart=YYYY-MM-DD` | Active bookings for the week |
| GET | `/api/bookings/info/:cancelToken` | Public booking info for cancel page |
| GET | `/api/bookings/next-available?date=&hour=&drafter=` | Next open slot |
| POST | `/api/bookings` | Create booking |
| DELETE | `/api/bookings/cancel/:cancelToken` | Cancel booking (self-service) |
| GET | `/api/admin/bookings?weekStart=` | All bookings (admin) |
| PATCH | `/api/admin/bookings/:id` | Edit booking (admin) |
| DELETE | `/api/admin/bookings/:id` | Cancel booking (admin) |

Admin routes require `X-Admin-Password` header.

## Environment Variables

### Backend (`backend/.env`)
| Variable | Description | Default |
|----------|-------------|---------|
| `DATABASE_URL` | SQLite file path | `file:./prisma/dev.db` |
| `RESEND_API_KEY` | Resend API key for emails | (optional) |
| `ADMIN_PASSWORD` | Admin panel password | `bmi-admin-2024` |
| `APP_URL` | Public app URL for cancel links | (optional) |
| `FROM_EMAIL` | Sender address for emails | `BMI Drafting <noreply@example.com>` |

## Email Setup

Add a `RESEND_API_KEY` via the ENV tab to enable email notifications. Without it, the app works fully but skips emails (logged to console).

Emails sent:
1. **Confirmation** to engineer: includes booking details, markups deadline (day before at 8 PM), and cancel link
2. **Assignment** to drafter: date, time, project name, working location, engineer email
3. **Cancellation** to both: when engineer or admin cancels

## Drafters

- **Jayanti** – jhbaria@burnsmcd.com
- **Sadique** – mashaikh@burnsmcd.com

## Admin Access

Navigate to `/admin` and enter the admin password (`bmi-admin-2024` by default, configurable via `ADMIN_PASSWORD` env var).

Admin can: view all bookings for any week, edit any booking field, add admin notes, and cancel bookings.
# BMI-drafting
