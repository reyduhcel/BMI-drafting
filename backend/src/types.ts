import { z } from "zod";

export const DrafterEnum = z.enum(["jayanti", "sadique"]);
export const TypeOfWorkEnum = z.enum(["P&C", "Physical", "Other"]);
export const StageEnum = z.enum(["Design", "Q3", "Q4", "Q6", "IFR", "IFC"]);

export const DRAFTER_INFO = {
  jayanti: { name: "Jayanti", email: "jhbaria@burnsmcd.com" },
  sadique: { name: "Sadique", email: "mashaikh@burnsmcd.com" },
} as const;

export const CreateBookingSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  hour: z.number().int().min(9).max(16),
  drafter: DrafterEnum,
  projectName: z.string().min(1, "Project name required"),
  typeOfWork: TypeOfWorkEnum,
  stage: StageEnum,
  markupsLocation: z.string().min(1, "Markups location required"),
  workingLocation: z.string().min(1, "Working location required"),
  userEmail: z
    .string()
    .email("Must be a valid email")
    .refine((e) => e.toLowerCase().endsWith("@burnsmcd.com"), {
      message: "Must be a @burnsmcd.com email address",
    }),
});
export type CreateBooking = z.infer<typeof CreateBookingSchema>;

export const UpdateBookingSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  hour: z.number().int().min(9).max(16).optional(),
  drafter: DrafterEnum.optional(),
  projectName: z.string().min(1).optional(),
  typeOfWork: TypeOfWorkEnum.optional(),
  stage: StageEnum.optional(),
  markupsLocation: z.string().optional(),
  workingLocation: z.string().optional(),
  adminNote: z.string().optional(),
});
export type UpdateBooking = z.infer<typeof UpdateBookingSchema>;

export interface BookingRecord {
  id: string;
  date: string;
  hour: number;
  drafter: string;
  drafterEmail: string;
  projectName: string;
  typeOfWork: string;
  stage: string;
  markupsLocation: string;
  workingLocation: string;
  userEmail: string;
  cancelToken: string;
  canceledAt: Date | null;
  adminNote: string | null;
  batchId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export const TaskRequestSchema = z.object({
  totalHours: z.number().int().min(1).max(40),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD").optional(),
  drafter: DrafterEnum,
  projectName: z.string().min(1, "Project name required"),
  typeOfWork: TypeOfWorkEnum,
  stage: StageEnum,
  markupsLocation: z.string().min(1, "Markups location required"),
  workingLocation: z.string().min(1, "Working location required"),
  userEmail: z
    .string()
    .email("Must be a valid email")
    .refine((e) => e.toLowerCase().endsWith("@burnsmcd.com"), {
      message: "Must be a @burnsmcd.com email address",
    }),
});
export type TaskRequest = z.infer<typeof TaskRequestSchema>;

export const CreateBlockoutSchema = z.object({
  drafter: DrafterEnum,
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date format"),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date format"),
  reason: z.string().optional(),
});
export type CreateBlockout = z.infer<typeof CreateBlockoutSchema>;

export const BlockoutSchema = z.object({
  id: z.string(),
  drafter: z.string(),
  date: z.string(),
  reason: z.string().nullable(),
  createdAt: z.string(),
});
export type Blockout = z.infer<typeof BlockoutSchema>;

export const WeeklySlotSchema = z.object({
  id: z.string(),
  date: z.string(),
  hour: z.number(),
  drafter: z.string(),
  projectName: z.string(),
  userEmail: z.string(),
  typeOfWork: z.string(),
  stage: z.string(),
  batchId: z.string().nullable().optional(),
});
export type WeeklySlot = z.infer<typeof WeeklySlotSchema>;

export const WeeklyDataSchema = z.object({
  bookings: z.array(WeeklySlotSchema),
  blockouts: z.array(BlockoutSchema),
});
export type WeeklyData = z.infer<typeof WeeklyDataSchema>;
