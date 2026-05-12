import { z } from "zod";

export type Drafter = "jayanti" | "sadique";
export type TypeOfWork = "P&C" | "Physical" | "Other";
export type Stage = "Design" | "Q3" | "Q4" | "Q6" | "IFR" | "IFC";

export const DRAFTER_INFO: Record<Drafter, { name: string; email: string }> = {
  jayanti: { name: "Jayanti", email: "jhbaria@burnsmcd.com" },
  sadique: { name: "Sadique", email: "mashaikh@burnsmcd.com" },
};

export interface Booking {
  id: string;
  date: string; // YYYY-MM-DD
  hour: number; // 9-16
  drafter: Drafter;
  drafterEmail: string;
  projectName: string;
  typeOfWork: TypeOfWork;
  stage: Stage;
  markupsLocation: string;
  workingLocation: string;
  userEmail: string;
  cancelToken: string;
  canceledAt: string | null;
  adminNote: string | null;
  batchId: string | null;
  createdAt: string;
  updatedAt: string;
}

const WeeklySlotSchema = z.object({
  id: z.string(),
  date: z.string(),
  hour: z.number(),
  drafter: z.enum(["jayanti", "sadique"]),
  projectName: z.string(),
  userEmail: z.string(),
  typeOfWork: z.string(),
  stage: z.string(),
  batchId: z.string().nullable().optional(),
});
export type WeeklySlot = z.infer<typeof WeeklySlotSchema>;

export const BlockoutSchema = z.object({
  id: z.string(),
  drafter: z.string(),
  date: z.string(),
  reason: z.string().nullable(),
  createdAt: z.string(),
});
export type Blockout = z.infer<typeof BlockoutSchema>;

export const WeeklyDataSchema = z.object({
  bookings: z.array(WeeklySlotSchema),
  blockouts: z.array(BlockoutSchema),
});
export type WeeklyData = z.infer<typeof WeeklyDataSchema>;

export interface SlotStatus {
  date: string;
  hour: number;
  jayantiBooked: boolean;
  sadiqueBooked: boolean;
  available: boolean; // at least one drafter free
  full: boolean; // both drafters booked
}

export interface CreateBookingData {
  date: string;
  hour: number;
  drafter: Drafter;
  projectName: string;
  typeOfWork: TypeOfWork;
  stage: Stage;
  markupsLocation: string;
  workingLocation: string;
  userEmail: string;
}
