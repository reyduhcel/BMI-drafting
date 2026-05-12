import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { prisma } from "../prisma";
import { CreateBookingSchema, TaskRequestSchema, DRAFTER_INFO } from "../types";
import {
  sendConfirmationEmail,
  sendDrafterNotification,
  sendCancellationEmails,
} from "../email";

const bookingsRouter = new Hono();

// Helper: Check if date is a weekday
function isWeekday(dateStr: string): boolean {
  const parts = dateStr.split("-").map(Number);
  const year = parts[0]!;
  const month = parts[1]!;
  const day = parts[2]!;
  const d = new Date(year, month - 1, day);
  const dow = d.getDay();
  return dow !== 0 && dow !== 6;
}

// Helper: Add N working hours starting after a given slot
function addWorkingHours(
  startDate: string,
  startHour: number,
  count: number
): Array<{ date: string; hour: number }> {
  const slots: Array<{ date: string; hour: number }> = [];
  const startParts = startDate.split("-").map(Number);
  let year = startParts[0]!;
  let month = startParts[1]!;
  let day = startParts[2]!;
  let d = new Date(year, month - 1, day);
  let h = startHour + 1;
  if (h > 16) {
    d.setDate(d.getDate() + 1);
    h = 9;
  }
  let iterations = 0;
  while (slots.length < count && iterations < 200) {
    iterations++;
    const dow = d.getDay();
    if (dow === 0) {
      d.setDate(d.getDate() + 1);
      h = 9;
      continue;
    }
    if (dow === 6) {
      d.setDate(d.getDate() + 2);
      h = 9;
      continue;
    }
    if (h >= 9 && h <= 16) {
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      slots.push({ date: dateStr, hour: h });
    }
    h++;
    if (h > 16) {
      d.setDate(d.getDate() + 1);
      h = 9;
    }
  }
  return slots;
}

// Helper: Find next available slot for a drafter
async function findNextAvailable(
  startDate: string,
  startHour: number,
  drafter: string
): Promise<{ date: string; hour: number } | null> {
  const candidates = addWorkingHours(startDate, startHour, 100);
  const candidateDates = [...new Set(candidates.map((c) => c.date))];
  const booked = await prisma.booking.findMany({
    where: {
      date: { in: candidateDates },
      drafter,
      canceledAt: null,
    },
    select: { date: true, hour: true },
  });
  const bookedSet = new Set(booked.map((b) => `${b.date}:${b.hour}`));
  for (const slot of candidates) {
    if (!bookedSet.has(`${slot.date}:${slot.hour}`)) {
      return slot;
    }
  }
  return null;
}

// GET /api/bookings/week?weekStart=YYYY-MM-DD
bookingsRouter.get(
  "/week",
  zValidator("query", z.object({ weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })),
  async (c) => {
    const { weekStart } = c.req.valid("query");
    const wParts = weekStart.split("-").map(Number);
    const start = new Date(wParts[0]!, wParts[1]! - 1, wParts[2]!);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    const weekEnd = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`;
    const dates: string[] = [];
    const cur = new Date(start);
    while (cur <= end) {
      dates.push(
        `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-${String(cur.getDate()).padStart(2, "0")}`
      );
      cur.setDate(cur.getDate() + 1);
    }
    const [bookings, blockouts] = await Promise.all([
      prisma.booking.findMany({
        where: { date: { in: dates }, canceledAt: null },
        select: { id: true, date: true, hour: true, drafter: true, projectName: true, userEmail: true, typeOfWork: true, stage: true, batchId: true },
        orderBy: [{ date: "asc" }, { hour: "asc" }],
      }),
      prisma.drafterBlockout.findMany({
        where: { date: { gte: weekStart, lte: weekEnd } },
        orderBy: { date: "asc" },
      }),
    ]);
    const blockoutsForResponse = blockouts.map((b) => ({
      ...b,
      createdAt: b.createdAt.toISOString(),
    }));
    return c.json({ data: { bookings, blockouts: blockoutsForResponse } });
  }
);

// GET /api/bookings/next-available?date=&hour=&drafter=
// Must be defined BEFORE /info/:cancelToken to avoid route conflict
bookingsRouter.get(
  "/next-available",
  zValidator(
    "query",
    z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      hour: z.string().transform(Number),
      drafter: z.enum(["jayanti", "sadique"]),
    })
  ),
  async (c) => {
    const { date, hour, drafter } = c.req.valid("query");
    const nextAvailable = await findNextAvailable(date, hour, drafter);
    return c.json({ data: nextAvailable });
  }
);

// GET /api/bookings/info/:cancelToken - public booking info for cancel page
bookingsRouter.get("/info/:cancelToken", async (c) => {
  const { cancelToken } = c.req.param();
  const booking = await prisma.booking.findUnique({
    where: { cancelToken },
    select: {
      id: true,
      date: true,
      hour: true,
      drafter: true,
      projectName: true,
      userEmail: true,
      canceledAt: true,
    },
  });
  if (!booking) return c.json({ error: { message: "Booking not found" } }, 404);
  return c.json({ data: booking });
});

// POST /api/bookings - create booking
bookingsRouter.post(
  "/",
  zValidator("json", CreateBookingSchema),
  async (c) => {
    const body = c.req.valid("json");
    if (!isWeekday(body.date)) {
      return c.json({ error: { message: "Cannot book on weekends" } }, 400);
    }
    // Check if drafter has a blockout on this date
    const blockout = await prisma.drafterBlockout.findUnique({
      where: { drafter_date: { drafter: body.drafter, date: body.date } },
    });
    if (blockout) {
      return c.json(
        { error: { message: `${body.drafter} is out of office on ${body.date}`, code: "DRAFTER_BLOCKED" } },
        409
      );
    }
    // Check for conflict
    const existing = await prisma.booking.findFirst({
      where: { date: body.date, hour: body.hour, drafter: body.drafter, canceledAt: null },
    });
    if (existing) {
      const nextAvailable = await findNextAvailable(body.date, body.hour, body.drafter);
      return c.json(
        { error: { message: "Slot already taken", nextAvailable } },
        409
      );
    }
    const drafterInfo = DRAFTER_INFO[body.drafter as keyof typeof DRAFTER_INFO];
    const booking = await prisma.booking.create({
      data: {
        ...body,
        drafterEmail: drafterInfo.email,
      },
    });
    // Fire emails async
    Promise.all([
      sendConfirmationEmail(booking),
      sendDrafterNotification(booking),
    ]).catch(console.error);
    return c.json({ data: booking }, 201);
  }
);

// DELETE /api/bookings/cancel/:cancelToken
bookingsRouter.delete("/cancel/:cancelToken", async (c) => {
  const { cancelToken } = c.req.param();
  const booking = await prisma.booking.findUnique({ where: { cancelToken } });
  if (!booking) return c.json({ error: { message: "Booking not found" } }, 404);
  if (booking.canceledAt) return c.json({ error: { message: "Booking already canceled" } }, 400);
  const updated = await prisma.booking.update({
    where: { id: booking.id },
    data: { canceledAt: new Date() },
  });
  sendCancellationEmails(updated).catch(console.error);
  return c.json({ data: { success: true } });
});

// POST /batch - create multiple hour bookings atomically
bookingsRouter.post(
  "/batch",
  zValidator(
    "json",
    z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      hours: z.array(z.number().int().min(9).max(16)).min(1).max(8),
      drafter: z.enum(["jayanti", "sadique"]),
      projectName: z.string().min(1),
      typeOfWork: z.enum(["P&C", "Physical"]),
      stage: z.enum(["Design", "Q3", "Q4", "Q6", "IFR", "IFC"]),
      markupsLocation: z.string().min(1),
      workingLocation: z.string().min(1),
      userEmail: z
        .string()
        .email()
        .refine((e) => e.toLowerCase().endsWith("@burnsmcd.com"), {
          message: "Must be a @burnsmcd.com email address",
        }),
    })
  ),
  async (c) => {
    const body = c.req.valid("json");
    const { date, hours, drafter, ...rest } = body;

    if (!isWeekday(date)) {
      return c.json({ error: { message: "Cannot book on weekends" } }, 400);
    }

    // Check if drafter has a blockout on this date
    const blockout = await prisma.drafterBlockout.findUnique({
      where: { drafter_date: { drafter, date } },
    });
    if (blockout) {
      return c.json(
        { error: { message: `${drafter} is out of office on ${date}`, code: "DRAFTER_BLOCKED" } },
        409
      );
    }

    // Check all hours for conflicts
    const conflicting = await prisma.booking.findMany({
      where: {
        date,
        hour: { in: hours },
        drafter,
        canceledAt: null,
      },
      select: { hour: true },
    });

    if (conflicting.length > 0) {
      const conflictingHours = conflicting.map((b) => b.hour);
      // Find next available for the first conflicting hour
      const firstConflict = Math.min(...conflictingHours);
      const nextAvailable = await findNextAvailable(date, firstConflict, drafter);
      return c.json(
        {
          error: {
            message: "Some hours are already booked",
            conflictingHours,
            nextAvailable,
          },
        },
        409
      );
    }

    const drafterInfo = DRAFTER_INFO[drafter as keyof typeof DRAFTER_INFO];
    const batchId = `batch_${Date.now()}_${Math.random().toString(36).slice(2)}`;

    // Create all bookings in parallel
    const bookings = await Promise.all(
      hours.map((hour) =>
        prisma.booking.create({
          data: {
            ...rest,
            date,
            hour,
            drafter,
            drafterEmail: drafterInfo.email,
            batchId,
          },
        })
      )
    );

    // Send emails for the first booking only (representative)
    const firstBooking = bookings[0];
    if (firstBooking) {
      Promise.all([
        sendConfirmationEmail(firstBooking as any),
        sendDrafterNotification(firstBooking as any),
      ]).catch(console.error);
    }

    return c.json({ data: bookings }, 201);
  }
);

const ALL_DAY_HOURS = [9, 10, 11, 12, 13, 14, 15, 16];

// Collect workdays starting from startDate. If endDate given, use that range;
// otherwise generate enough days to potentially fit totalHours (up to 30 workdays).
function getCandidateWorkdays(startDate: string, totalHours: number, endDate?: string): string[] {
  const toStr = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const days: string[] = [];
  const sParts = startDate.split("-").map(Number);
  const cur = new Date(sParts[0]!, sParts[1]! - 1, sParts[2]!);
  const endD = endDate ? (() => { const p = endDate.split("-").map(Number); return new Date(p[0]!, p[1]! - 1, p[2]!); })() : null;
  const maxDays = endD ? 60 : Math.max(30, Math.ceil(totalHours / 1) + 10);
  let iterations = 0;
  while (iterations < maxDays * 2) {
    iterations++;
    if (endD && cur > endD) break;
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6) {
      days.push(toStr(cur));
      if (!endD && days.length >= maxDays) break;
    }
    cur.setDate(cur.getDate() + 1);
  }
  return days;
}

// POST /task-request - multi-day task request with smart availability-aware fill
bookingsRouter.post(
  "/task-request",
  zValidator("json", TaskRequestSchema),
  async (c) => {
    const body = c.req.valid("json");
    const { totalHours, startDate, endDate, drafter, ...rest } = body;

    const candidateDates = getCandidateWorkdays(startDate, totalHours, endDate);
    if (candidateDates.length === 0) {
      return c.json({ error: { message: "No valid weekdays found in selected range" } }, 400);
    }

    // Fetch blockouts and existing bookings for the drafter on candidate dates
    const [blockouts, existingBookings] = await Promise.all([
      prisma.drafterBlockout.findMany({
        where: { drafter, date: { in: candidateDates } },
        select: { date: true },
      }),
      prisma.booking.findMany({
        where: { date: { in: candidateDates }, drafter, canceledAt: null },
        select: { date: true, hour: true },
      }),
    ]);

    const blockedDates = new Set(blockouts.map((b) => b.date));
    const bookedSet = new Set(existingBookings.map((b) => `${b.date}:${b.hour}`));

    // For each non-blocked day compute the sorted list of available hours
    const availablePerDay = candidateDates
      .filter((d) => !blockedDates.has(d))
      .map((date) => ({
        date,
        availableHours: ALL_DAY_HOURS.filter((h) => !bookedSet.has(`${date}:${h}`)),
      }))
      .filter((d) => d.availableHours.length > 0);

    if (availablePerDay.length === 0) {
      return c.json({ error: { message: "No available hours found. The drafter may be fully booked or out of office." } }, 409);
    }

    // Distribute totalHours across the available days
    let daySlots: Array<{ date: string; hours: number[] }>;

    if (endDate) {
      // Even distribution across all available days in the range
      const numDays = availablePerDay.length;
      const base = Math.floor(totalHours / numDays);
      const remainder = totalHours % numDays;
      daySlots = availablePerDay
        .map((day, i) => {
          const target = Math.min(day.availableHours.length, i < remainder ? base + 1 : base);
          return { date: day.date, hours: day.availableHours.slice(0, target) };
        })
        .filter((d) => d.hours.length > 0);
    } else {
      // Fill-forward: take hours from each day in order until totalHours met
      let remaining = totalHours;
      daySlots = [];
      for (const day of availablePerDay) {
        if (remaining <= 0) break;
        const take = Math.min(day.availableHours.length, remaining, 8);
        daySlots.push({ date: day.date, hours: day.availableHours.slice(0, take) });
        remaining -= take;
      }
    }

    const scheduledHours = daySlots.reduce((sum, d) => sum + d.hours.length, 0);
    if (scheduledHours < totalHours) {
      return c.json(
        {
          error: {
            message: `Only ${scheduledHours} of ${totalHours} hours are available in the selected range. Try a wider date range or a different drafter.`,
            code: "INSUFFICIENT_AVAILABILITY",
            scheduledHours,
            requestedHours: totalHours,
          },
        },
        409
      );
    }

    const drafterInfo = DRAFTER_INFO[drafter as keyof typeof DRAFTER_INFO];
    const batchId = `task_${Date.now()}_${Math.random().toString(36).slice(2)}`;

    const allHourPairs = daySlots.flatMap((d) => d.hours.map((h) => ({ date: d.date, hour: h })));

    // Create all bookings
    const bookings = await Promise.all(
      allHourPairs.map((slot) =>
        prisma.booking.create({
          data: {
            ...rest,
            date: slot.date,
            hour: slot.hour,
            drafter,
            drafterEmail: drafterInfo.email,
            batchId,
          },
        })
      )
    );

    // Send one confirmation email
    const firstBooking = bookings[0];
    if (firstBooking) {
      Promise.all([
        sendConfirmationEmail(firstBooking as any),
        sendDrafterNotification(firstBooking as any),
      ]).catch(console.error);
    }

    return c.json({ data: { bookings, batchId, daySlots } }, 201);
  }
);

export { bookingsRouter };
