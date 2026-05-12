import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { prisma } from "../prisma";
import { UpdateBookingSchema, CreateBlockoutSchema, DRAFTER_INFO } from "../types";
import { sendCancellationEmails } from "../email";
import { env } from "../env";

const adminRouter = new Hono();

// Admin auth middleware
adminRouter.use("*", async (c, next) => {
  const password = c.req.header("X-Admin-Password");
  if (!password || password !== env.ADMIN_PASSWORD) {
    return c.json({ error: { message: "Unauthorized" } }, 403);
  }
  await next();
});

// GET /api/admin/bookings?weekStart=YYYY-MM-DD
adminRouter.get(
  "/bookings",
  zValidator("query", z.object({ weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })),
  async (c) => {
    const { weekStart } = c.req.valid("query");
    const wParts = weekStart.split("-").map(Number);
    const start = new Date(wParts[0]!, wParts[1]! - 1, wParts[2]!);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    const dates: string[] = [];
    const cur = new Date(start);
    while (cur <= end) {
      dates.push(
        `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-${String(cur.getDate()).padStart(2, "0")}`
      );
      cur.setDate(cur.getDate() + 1);
    }
    const bookings = await prisma.booking.findMany({
      where: { date: { in: dates } },
      orderBy: [{ date: "asc" }, { hour: "asc" }],
    });
    return c.json({ data: bookings });
  }
);

// PATCH /api/admin/bookings/:id
adminRouter.patch(
  "/bookings/:id",
  zValidator("json", UpdateBookingSchema),
  async (c) => {
    const { id } = c.req.param();
    const body = c.req.valid("json");
    const booking = await prisma.booking.findUnique({ where: { id } });
    if (!booking) return c.json({ error: { message: "Booking not found" } }, 404);
    // If changing drafter, update drafterEmail too
    let drafterEmail = booking.drafterEmail;
    if (body.drafter) {
      drafterEmail = DRAFTER_INFO[body.drafter as keyof typeof DRAFTER_INFO].email;
    }
    const updated = await prisma.booking.update({
      where: { id },
      data: { ...body, drafterEmail },
    });
    return c.json({ data: updated });
  }
);

// DELETE /api/admin/bookings/by-batchid/:batchId — cancel entire task request
adminRouter.delete("/bookings/by-batchid/:batchId", async (c) => {
  const { batchId } = c.req.param();
  const bookings = await prisma.booking.findMany({
    where: { batchId, canceledAt: null },
  });
  if (bookings.length === 0) {
    return c.json({ error: { message: "No active bookings found for this task" } }, 404);
  }
  let canceled = 0;
  for (const booking of bookings) {
    await prisma.booking.update({
      where: { id: booking.id },
      data: { canceledAt: new Date() },
    });
    sendCancellationEmails(booking).catch(console.error);
    canceled++;
  }
  return c.json({ data: { deleted: canceled } });
});

// DELETE /api/admin/bookings/batch — bulk cancel by IDs
adminRouter.delete(
  "/bookings/batch",
  zValidator("json", z.object({ ids: z.array(z.string()).min(1) })),
  async (c) => {
    const { ids } = c.req.valid("json");
    let canceled = 0;
    for (const id of ids) {
      const booking = await prisma.booking.findUnique({ where: { id } });
      if (!booking || booking.canceledAt) continue;
      const updated = await prisma.booking.update({
        where: { id },
        data: { canceledAt: new Date() },
      });
      sendCancellationEmails(updated).catch(console.error);
      canceled++;
    }
    return c.json({ data: { deleted: canceled } });
  }
);

// DELETE /api/admin/bookings/:id
adminRouter.delete("/bookings/:id", async (c) => {
  const { id } = c.req.param();
  const booking = await prisma.booking.findUnique({ where: { id } });
  if (!booking) return c.json({ error: { message: "Booking not found" } }, 404);
  if (booking.canceledAt) {
    return c.json({ error: { message: "Booking already canceled" } }, 400);
  }
  const updated = await prisma.booking.update({
    where: { id },
    data: { canceledAt: new Date() },
  });
  sendCancellationEmails(updated).catch(console.error);
  return c.json({ data: { success: true } });
});

// Helper: iterate weekdays between two date strings (inclusive)
function weekdaysBetween(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const sParts = startDate.split("-").map(Number);
  const eParts = endDate.split("-").map(Number);
  const cur = new Date(sParts[0]!, sParts[1]! - 1, sParts[2]!);
  const end = new Date(eParts[0]!, eParts[1]! - 1, eParts[2]!);
  let iterations = 0;
  while (cur <= end && iterations < 366) {
    iterations++;
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6) {
      dates.push(
        `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-${String(cur.getDate()).padStart(2, "0")}`
      );
    }
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

// Helper: format blockout for response
function formatBlockout(b: { id: string; drafter: string; date: string; reason: string | null; createdAt: Date }) {
  return { ...b, createdAt: b.createdAt.toISOString() };
}

// GET /api/admin/blockouts?weekStart=YYYY-MM-DD
adminRouter.get(
  "/blockouts",
  zValidator("query", z.object({ weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })),
  async (c) => {
    const { weekStart } = c.req.valid("query");
    const wParts = weekStart.split("-").map(Number);
    const start = new Date(wParts[0]!, wParts[1]! - 1, wParts[2]!);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    const weekEnd = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`;
    const blockouts = await prisma.drafterBlockout.findMany({
      where: { date: { gte: weekStart, lte: weekEnd } },
      orderBy: [{ date: "asc" }, { drafter: "asc" }],
    });
    return c.json({ data: blockouts.map(formatBlockout) });
  }
);

// POST /api/admin/blockouts
adminRouter.post(
  "/blockouts",
  zValidator("json", CreateBlockoutSchema),
  async (c) => {
    const data = c.req.valid("json");
    const dates = weekdaysBetween(data.startDate, data.endDate);
    const created: ReturnType<typeof formatBlockout>[] = [];
    for (const date of dates) {
      const blockout = await prisma.drafterBlockout.upsert({
        where: { drafter_date: { drafter: data.drafter, date } },
        update: { reason: data.reason ?? null },
        create: { drafter: data.drafter, date, reason: data.reason ?? null },
      });
      created.push(formatBlockout(blockout));
    }
    return c.json({ data: created });
  }
);

// DELETE /api/admin/blockouts/:id  — single delete
adminRouter.delete("/blockouts/:id", async (c) => {
  const { id } = c.req.param();
  const blockout = await prisma.drafterBlockout.findUnique({ where: { id } });
  if (!blockout) return c.json({ error: { message: "Blockout not found" } }, 404);
  await prisma.drafterBlockout.delete({ where: { id } });
  return c.json({ data: { success: true } });
});

// DELETE /api/admin/blockouts — bulk delete by drafter + date range
adminRouter.delete(
  "/blockouts",
  zValidator(
    "json",
    z.object({
      drafter: z.string(),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    })
  ),
  async (c) => {
    const { drafter, startDate, endDate } = c.req.valid("json");
    const result = await prisma.drafterBlockout.deleteMany({
      where: {
        drafter,
        date: { gte: startDate, lte: endDate },
      },
    });
    return c.json({ data: { deleted: result.count } });
  }
);

export { adminRouter };
