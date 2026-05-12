import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { api, ApiConflictError } from "@/lib/api";
import { Drafter, DRAFTER_INFO } from "@/types";
import { AlertCircle, Calendar, Clock, ChevronUp, ChevronDown } from "lucide-react";

const TYPE_OF_WORK_OPTIONS = ["P&C", "Physical", "Other"] as const;
const STAGE_OPTIONS = ["Design", "Q3", "Q4", "Q6", "IFR", "IFC"] as const;

const formSchema = z.object({
  totalHours: z.number().int().min(1).max(40),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD").optional(),
  drafter: z.enum(["jayanti", "sadique"]),
  projectName: z.string().min(1, "Project name is required"),
  typeOfWork: z.enum(["P&C", "Physical", "Other"]),
  stage: z.enum(["Design", "Q3", "Q4", "Q6", "IFR", "IFC"]),
  markupsLocation: z.string().min(1, "Markups location is required"),
  workingLocation: z.string().min(1, "Working location is required"),
  userEmail: z
    .string()
    .email("Must be a valid email")
    .refine(
      (e) => e.toLowerCase().endsWith("@burnsmcd.com"),
      "Must be a @burnsmcd.com email address"
    ),
});

type FormValues = z.infer<typeof formSchema>;

interface TaskRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialDate?: string;
  initialHours?: number;
}

function getNextWeekday(): string {
  const d = new Date();
  const dow = d.getDay();
  if (dow === 6) d.setDate(d.getDate() + 2);
  else if (dow === 0) d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function buildPreviewDistributed(
  startDate: string,
  endDate: string | undefined,
  totalHours: number
): Array<{ date: string; hours: number }> {
  if (!startDate || totalHours < 1) return [];

  const toDateStr = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  if (endDate) {
    const workdays: string[] = [];
    const sParts = startDate.split("-").map(Number);
    const eParts = endDate.split("-").map(Number);
    if (sParts.length < 3 || eParts.length < 3) return [];
    const cur = new Date(sParts[0]!, sParts[1]! - 1, sParts[2]!);
    const end = new Date(eParts[0]!, eParts[1]! - 1, eParts[2]!);
    let iterations = 0;
    while (cur <= end && iterations < 60) {
      iterations++;
      const dow = cur.getDay();
      if (dow !== 0 && dow !== 6) workdays.push(toDateStr(cur));
      cur.setDate(cur.getDate() + 1);
    }
    if (workdays.length === 0) return [];
    const base = Math.floor(totalHours / workdays.length);
    const remainder = totalHours % workdays.length;
    return workdays
      .map((date, i) => ({ date, hours: Math.min(8, i < remainder ? base + 1 : base) }))
      .filter((d) => d.hours > 0);
  }

  // Fallback: fill 8h/day from startDate
  const result: Array<{ date: string; hours: number }> = [];
  let remaining = totalHours;
  const parts = startDate.split("-").map(Number);
  const cur = new Date(parts[0]!, parts[1]! - 1, parts[2]!);
  let iterations = 0;
  while (remaining > 0 && iterations < 60) {
    iterations++;
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6) {
      const h = Math.min(8, remaining);
      result.push({ date: toDateStr(cur), hours: h });
      remaining -= h;
    }
    cur.setDate(cur.getDate() + 1);
  }
  return result;
}

function formatPreviewDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y!, m! - 1, d!);
  return dt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function formatHourRange(hours: number): string {
  const end = 9 + hours;
  const startStr = "9:00 AM";
  const endH = end > 12 ? end - 12 : end;
  const endStr = end >= 12 ? `${endH}:00 PM` : `${endH}:00 AM`;
  return `${startStr} – ${endStr}`;
}

export default function TaskRequestModal({ isOpen, onClose, onSuccess, initialDate, initialHours }: TaskRequestModalProps) {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hoursInput, setHoursInput] = useState<string>("8");

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      totalHours: 8,
      startDate: getNextWeekday(),
      endDate: "",
      drafter: "jayanti",
      projectName: "",
      typeOfWork: "P&C",
      stage: "Design",
      markupsLocation: "",
      workingLocation: "",
      userEmail: "",
    },
  });

  const totalHours = form.watch("totalHours");
  const startDate = form.watch("startDate");
  const endDate = form.watch("endDate");
  const currentDrafter = form.watch("drafter");
  const currentTypeOfWork = form.watch("typeOfWork");
  const currentStage = form.watch("stage");

  const preview = useMemo(
    () => buildPreviewDistributed(startDate, endDate || undefined, totalHours),
    [startDate, endDate, totalHours]
  );

  useEffect(() => {
    if (isOpen) {
      setErrorMessage(null);
      const hours = initialHours ?? 8;
      setHoursInput(String(hours));
      form.reset({
        totalHours: hours,
        startDate: initialDate ?? getNextWeekday(),
        endDate: "",
        drafter: "jayanti",
        projectName: "",
        typeOfWork: "P&C",
        stage: "Design",
        markupsLocation: "",
        workingLocation: "",
        userEmail: "",
      });
    }
  }, [isOpen]);

  const onSubmit = async (values: FormValues) => {
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      await api.post<unknown>("/api/bookings/task-request", values);
      const daysLabel = preview.length === 1 ? "1 day" : `${preview.length} days`;
      toast.success(`Task request submitted! ${values.totalHours} hours across ${daysLabel}. Check your email.`);
      onSuccess();
      onClose();
    } catch (err) {
      if (err instanceof ApiConflictError) {
        setErrorMessage(err.message || "A scheduling conflict was found. Please choose a different start date or drafter.");
      } else if (err instanceof Error) {
        setErrorMessage(err.message || "Failed to submit task request");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold flex items-center gap-2">
            <Calendar className="h-5 w-5 text-primary" />
            Task Request
          </DialogTitle>
          <p className="text-sm text-muted-foreground mt-1">
            Schedule a multi-day drafting task (max 8 hrs/day, 40 hrs total)
          </p>
        </DialogHeader>

        {/* Hours & Date Section */}
        <div className="p-3 bg-muted/40 rounded-lg border border-border space-y-4">
          {/* Total Hours */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Total Hours Needed
            </span>
            <div className="flex items-center h-9 w-32 rounded-md border border-border overflow-hidden bg-background">
              <input
                type="text"
                inputMode="numeric"
                value={hoursInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setHoursInput(raw);
                  const n = parseInt(raw, 10);
                  if (!isNaN(n) && n >= 1 && n <= 40) {
                    form.setValue("totalHours", n);
                  }
                }}
                onBlur={() => {
                  const n = parseInt(hoursInput, 10);
                  const clamped = isNaN(n) ? 1 : Math.min(40, Math.max(1, n));
                  setHoursInput(String(clamped));
                  form.setValue("totalHours", clamped);
                }}
                className="flex-1 min-w-0 h-full px-3 text-sm bg-transparent text-foreground focus:outline-none"
              />
              <div className="flex flex-col border-l border-border h-full">
                <button
                  type="button"
                  onClick={() => {
                    const next = Math.min(40, totalHours + 1);
                    form.setValue("totalHours", next);
                    setHoursInput(String(next));
                  }}
                  className="flex-1 flex items-center justify-center px-1.5 hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                >
                  <ChevronUp className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = Math.max(1, totalHours - 1);
                    form.setValue("totalHours", next);
                    setHoursInput(String(next));
                  }}
                  className="flex-1 flex items-center justify-center px-1.5 border-t border-border hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                >
                  <ChevronDown className="h-3 w-3" />
                </button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">1 – 40 hours</p>
          </div>

          {/* Date Range */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Start Date
              </span>
              <Input type="date" className="h-8 text-sm" {...form.register("startDate")} />
              {form.formState.errors.startDate ? (
                <p className="text-xs text-destructive">{form.formState.errors.startDate.message}</p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Due Date <span className="text-muted-foreground/60 normal-case">(optional)</span>
              </span>
              <Input type="date" className="h-8 text-sm" {...form.register("endDate")} />
              {form.formState.errors.endDate ? (
                <p className="text-xs text-destructive">{form.formState.errors.endDate.message}</p>
              ) : null}
            </div>
          </div>

          {/* Schedule Preview */}
          {preview.length > 0 ? (
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" />
                Schedule Preview
              </span>
              <div className="space-y-1">
                {preview.map((day) => (
                  <div
                    key={day.date}
                    className="flex items-center justify-between text-xs py-1 px-2.5 rounded-md bg-primary/5 border border-primary/10"
                  >
                    <span className="font-medium text-foreground">{formatPreviewDate(day.date)}</span>
                    <span className="text-muted-foreground">
                      {day.hours}h &middot; {formatHourRange(day.hours)}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {preview.length} day{preview.length !== 1 ? "s" : ""} &middot; {totalHours} total hours
              </p>
            </div>
          ) : null}
        </div>

        {errorMessage !== null ? (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/20">
            <AlertCircle className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
            <p className="text-sm text-destructive">{errorMessage}</p>
          </div>
        ) : null}

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            {/* Drafter */}
            <FormField
              control={form.control}
              name="drafter"
              render={() => (
                <FormItem>
                  <FormLabel>Drafter</FormLabel>
                  <div className="flex flex-wrap gap-1.5">
                    {(["jayanti", "sadique"] as Drafter[]).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => form.setValue("drafter", d)}
                        className={cn(
                          "px-3 py-1.5 text-sm rounded-md border transition-colors cursor-pointer",
                          currentDrafter === d
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background text-foreground border-border hover:bg-muted"
                        )}
                      >
                        {DRAFTER_INFO[d].name}
                      </button>
                    ))}
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Project Name */}
            <FormField
              control={form.control}
              name="projectName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Project Name</FormLabel>
                  <Input placeholder="Enter project name" {...field} />
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Type of Work */}
            <FormField
              control={form.control}
              name="typeOfWork"
              render={() => (
                <FormItem>
                  <FormLabel>Type of Work</FormLabel>
                  <div className="flex flex-wrap gap-1.5">
                    {TYPE_OF_WORK_OPTIONS.map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => form.setValue("typeOfWork", option)}
                        className={cn(
                          "px-3 py-1.5 text-sm rounded-md border transition-colors cursor-pointer",
                          currentTypeOfWork === option
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background text-foreground border-border hover:bg-muted"
                        )}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Stage */}
            <FormField
              control={form.control}
              name="stage"
              render={() => (
                <FormItem>
                  <FormLabel>Stage</FormLabel>
                  <div className="flex flex-wrap gap-1.5">
                    {STAGE_OPTIONS.map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => form.setValue("stage", option)}
                        className={cn(
                          "px-3 py-1.5 text-sm rounded-md border transition-colors cursor-pointer",
                          currentStage === option
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background text-foreground border-border hover:bg-muted"
                        )}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Markups Location */}
            <FormField
              control={form.control}
              name="markupsLocation"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Markups Location (Project-wise)</FormLabel>
                  <Input placeholder="Enter markups location" {...field} />
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Working Location */}
            <FormField
              control={form.control}
              name="workingLocation"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Working Location (Project-wise)</FormLabel>
                  <Input placeholder="Enter working location" {...field} />
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* User Email */}
            <FormField
              control={form.control}
              name="userEmail"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Your Email</FormLabel>
                  <Input type="email" placeholder="you@burnsmcd.com" {...field} />
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={onClose}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" className="flex-1" disabled={isSubmitting}>
                {isSubmitting
                  ? "Submitting..."
                  : `Submit ${totalHours}h Request`}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
