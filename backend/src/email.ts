import { env } from "./env";
import { DRAFTER_INFO } from "./types";

function formatHour(hour: number): string {
  if (hour === 12) return "12:00 PM";
  if (hour < 12) return `${hour}:00 AM`;
  return `${hour - 12}:00 PM`;
}

function formatDate(dateStr: string): string {
  const parts = dateStr.split("-").map(Number);
  const year = parts[0]!;
  const month = parts[1]!;
  const day = parts[2]!;
  const d = new Date(year, month - 1, day);
  return d.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function getPreviousDayDeadline(dateStr: string): string {
  const parts = dateStr.split("-").map(Number);
  const year = parts[0]!;
  const month = parts[1]!;
  const day = parts[2]!;
  const d = new Date(year, month - 1, day);
  d.setDate(d.getDate() - 1);
  return (
    d.toLocaleDateString("en-US", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    }) + " at 8:00 PM"
  );
}

interface EmailBooking {
  id: string;
  date: string;
  hour: number;
  drafter: string;
  drafterEmail: string;
  projectName: string;
  typeOfWork: string;
  stage: string;
  workingLocation: string;
  userEmail: string;
  cancelToken: string;
}

async function sendEmail(to: string, subject: string, html: string): Promise<void> {
  if (!env.RESEND_API_KEY) {
    console.log(`[Email] Skipping email to ${to} - no RESEND_API_KEY`);
    return;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from: env.FROM_EMAIL, to, subject, html }),
    });
    if (!res.ok) {
      const err = await res.text();
      console.error(`[Email] Failed to send to ${to}:`, err);
    } else {
      console.log(`[Email] Sent to ${to}: ${subject}`);
    }
  } catch (e) {
    console.error(`[Email] Error sending to ${to}:`, e);
  }
}

export async function sendConfirmationEmail(booking: EmailBooking): Promise<void> {
  const appUrl = env.APP_URL || "http://localhost:8000";
  const cancelUrl = `${appUrl}/cancel/${booking.cancelToken}`;
  const drafterName =
    DRAFTER_INFO[booking.drafter as keyof typeof DRAFTER_INFO]?.name || booking.drafter;
  const formattedDate = formatDate(booking.date);
  const formattedHour = formatHour(booking.hour);
  const deadline = getPreviousDayDeadline(booking.date);

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0A2540;">
      <div style="background:#0A2540;padding:24px 32px;border-radius:8px 8px 0 0;">
        <h2 style="color:#ffffff;margin:0;font-size:20px;">BMI Drafting Scheduler</h2>
        <p style="color:#94a3b8;margin:4px 0 0;">Booking Confirmation</p>
      </div>
      <div style="background:#ffffff;padding:32px;border:1px solid #E2E8F0;border-top:none;border-radius:0 0 8px 8px;">
        <p style="font-size:16px;margin-bottom:24px;">Your drafting session has been scheduled successfully.</p>
        <table style="border-collapse:collapse;width:100%;">
          <tr style="background:#F8FAFC;">
            <td style="padding:10px 16px;font-weight:600;border:1px solid #E2E8F0;width:40%;">Date</td>
            <td style="padding:10px 16px;border:1px solid #E2E8F0;">${formattedDate}</td>
          </tr>
          <tr>
            <td style="padding:10px 16px;font-weight:600;border:1px solid #E2E8F0;">Time</td>
            <td style="padding:10px 16px;border:1px solid #E2E8F0;">${formattedHour}</td>
          </tr>
          <tr style="background:#F8FAFC;">
            <td style="padding:10px 16px;font-weight:600;border:1px solid #E2E8F0;">Drafter</td>
            <td style="padding:10px 16px;border:1px solid #E2E8F0;">${drafterName}</td>
          </tr>
          <tr>
            <td style="padding:10px 16px;font-weight:600;border:1px solid #E2E8F0;">Project Name</td>
            <td style="padding:10px 16px;border:1px solid #E2E8F0;">${booking.projectName}</td>
          </tr>
          <tr style="background:#F8FAFC;">
            <td style="padding:10px 16px;font-weight:600;border:1px solid #E2E8F0;">Type of Work</td>
            <td style="padding:10px 16px;border:1px solid #E2E8F0;">${booking.typeOfWork}</td>
          </tr>
          <tr>
            <td style="padding:10px 16px;font-weight:600;border:1px solid #E2E8F0;">Stage</td>
            <td style="padding:10px 16px;border:1px solid #E2E8F0;">${booking.stage}</td>
          </tr>
        </table>
        <div style="background:#FEF9C3;border:1px solid #FDE047;border-radius:6px;padding:16px;margin:24px 0;">
          <p style="margin:0;font-weight:600;">Important Reminder</p>
          <p style="margin:8px 0 0;">Markups to be sent by <strong>8pm CST</strong> the day before your scheduled session (${deadline}).</p>
        </div>
        <p style="margin-top:24px;">
          <a href="${cancelUrl}" style="color:#EF4444;text-decoration:underline;">Cancel this booking</a>
        </p>
        <p style="color:#64748B;font-size:13px;margin-top:32px;border-top:1px solid #E2E8F0;padding-top:16px;">This is an automated message from BMI Drafting Scheduler.</p>
      </div>
    </div>
  `;

  await sendEmail(booking.userEmail, `Booking Confirmed: ${booking.projectName} on ${formattedDate}`, html);
}

export async function sendDrafterNotification(booking: EmailBooking): Promise<void> {
  const drafterName =
    DRAFTER_INFO[booking.drafter as keyof typeof DRAFTER_INFO]?.name || booking.drafter;
  const formattedDate = formatDate(booking.date);
  const formattedHour = formatHour(booking.hour);

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0A2540;">
      <div style="background:#0A2540;padding:24px 32px;border-radius:8px 8px 0 0;">
        <h2 style="color:#ffffff;margin:0;font-size:20px;">BMI Drafting Scheduler</h2>
        <p style="color:#94a3b8;margin:4px 0 0;">New Assignment</p>
      </div>
      <div style="background:#ffffff;padding:32px;border:1px solid #E2E8F0;border-top:none;border-radius:0 0 8px 8px;">
        <p>Hello ${drafterName},</p>
        <p>You have a new drafting assignment:</p>
        <table style="border-collapse:collapse;width:100%;">
          <tr style="background:#F8FAFC;">
            <td style="padding:10px 16px;font-weight:600;border:1px solid #E2E8F0;width:40%;">Date</td>
            <td style="padding:10px 16px;border:1px solid #E2E8F0;">${formattedDate}</td>
          </tr>
          <tr>
            <td style="padding:10px 16px;font-weight:600;border:1px solid #E2E8F0;">Hours</td>
            <td style="padding:10px 16px;border:1px solid #E2E8F0;">${formattedHour}</td>
          </tr>
          <tr style="background:#F8FAFC;">
            <td style="padding:10px 16px;font-weight:600;border:1px solid #E2E8F0;">Project Name</td>
            <td style="padding:10px 16px;border:1px solid #E2E8F0;">${booking.projectName}</td>
          </tr>
          <tr>
            <td style="padding:10px 16px;font-weight:600;border:1px solid #E2E8F0;">Type of Work</td>
            <td style="padding:10px 16px;border:1px solid #E2E8F0;">${booking.typeOfWork}</td>
          </tr>
          <tr style="background:#F8FAFC;">
            <td style="padding:10px 16px;font-weight:600;border:1px solid #E2E8F0;">Design</td>
            <td style="padding:10px 16px;border:1px solid #E2E8F0;">${booking.stage}</td>
          </tr>
          <tr>
            <td style="padding:10px 16px;font-weight:600;border:1px solid #E2E8F0;">Working Location</td>
            <td style="padding:10px 16px;border:1px solid #E2E8F0;">${booking.workingLocation}</td>
          </tr>
        </table>
        <p style="color:#64748B;font-size:13px;margin-top:32px;border-top:1px solid #E2E8F0;padding-top:16px;">This is an automated message from BMI Drafting Scheduler.</p>
      </div>
    </div>
  `;

  await sendEmail(booking.drafterEmail, `New Assignment: ${booking.projectName} on ${formattedDate}`, html);
}

export async function sendCancellationEmails(booking: EmailBooking): Promise<void> {
  const drafterName =
    DRAFTER_INFO[booking.drafter as keyof typeof DRAFTER_INFO]?.name || booking.drafter;
  const formattedDate = formatDate(booking.date);
  const formattedHour = formatHour(booking.hour);
  const subject = `Booking Canceled: ${booking.projectName} on ${formattedDate}`;

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0A2540;">
      <div style="background:#EF4444;padding:24px 32px;border-radius:8px 8px 0 0;">
        <h2 style="color:#ffffff;margin:0;font-size:20px;">BMI Drafting Scheduler</h2>
        <p style="color:#fecaca;margin:4px 0 0;">Booking Canceled</p>
      </div>
      <div style="background:#ffffff;padding:32px;border:1px solid #E2E8F0;border-top:none;border-radius:0 0 8px 8px;">
        <p>The following drafting session has been canceled:</p>
        <table style="border-collapse:collapse;width:100%;">
          <tr style="background:#F8FAFC;">
            <td style="padding:10px 16px;font-weight:600;border:1px solid #E2E8F0;width:40%;">Date</td>
            <td style="padding:10px 16px;border:1px solid #E2E8F0;">${formattedDate}</td>
          </tr>
          <tr>
            <td style="padding:10px 16px;font-weight:600;border:1px solid #E2E8F0;">Time</td>
            <td style="padding:10px 16px;border:1px solid #E2E8F0;">${formattedHour}</td>
          </tr>
          <tr style="background:#F8FAFC;">
            <td style="padding:10px 16px;font-weight:600;border:1px solid #E2E8F0;">Drafter</td>
            <td style="padding:10px 16px;border:1px solid #E2E8F0;">${drafterName}</td>
          </tr>
          <tr>
            <td style="padding:10px 16px;font-weight:600;border:1px solid #E2E8F0;">Project</td>
            <td style="padding:10px 16px;border:1px solid #E2E8F0;">${booking.projectName}</td>
          </tr>
        </table>
        <p style="color:#64748B;font-size:13px;margin-top:32px;border-top:1px solid #E2E8F0;padding-top:16px;">This is an automated message from BMI Drafting Scheduler.</p>
      </div>
    </div>
  `;

  await Promise.all([
    sendEmail(booking.userEmail, subject, html),
    sendEmail(booking.drafterEmail, subject, html),
  ]);
}
