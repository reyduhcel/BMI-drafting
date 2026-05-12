import React, { useEffect, useMemo, useState } from "react";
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
import { Booking, Blockout, Drafter, DRAFTER_INFO, WeeklySlot } from "@/types";
import { AlertCircle } from "lucide-react";

const formSchema = z.object({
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

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedDate: string | null;
  selectedHours: number[];
  onSuccess: () => void;
  onDrafterChange?: (drafter: Drafter | null) => void;
  bookedSlots: WeeklySlot[];
  blockouts: Blockout[];
}

function formatHour(hour: number): string {
  if (hour === 12) return "12:00 PM";
  if (hour < 12) return `${hour}:00 AM`;
  return `${hour - 12}:00 PM`;
}

function formatHourShort(hour: number): string {
  if (hour === 12) return "12 PM";
  if (hour < 12) return `${hour} AM`;
  return `${hour - 12} PM`;
}

function formatDisplayDate(dateStr: string): string {
  const parts = dateStr.split("-").map(Number);
  const d = new Date(parts[0]!, parts[1]! - 1, parts[2]!);
  return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

const ALL_HOURS = [9, 10, 11, 12, 13, 14, 15, 16];

const TYPE_OF_WORK_OPTIONS = ["P&C", "Physical", "Other"] as const;
const STAGE_OPTIONS = ["Design", "Q3", "Q4", "Q6", "IFR", "IFC"] as const;

export default function BookingModal({
  isOpen,
  onClose,
  selectedDate,
  selectedHours,
  onSuccess,
  onDrafterChange,
  bookedSlots,
  blockouts,
}: BookingModalProps) {
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [startHour, setStartHour] = useState<number>(selectedHours[0] ?? 9);
  const [duration, setDuration] = useState<number>(selectedHours.length > 0 ? selectedHours.length : 1);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      drafter: "jayanti",
      projectName: "",
      typeOfWork: "P&C",
      stage: "Design",
      markupsLocation: "",
      workingLocation: "",
      userEmail: "",
    },
  });

  const currentDrafter = form.watch("drafter");
  const currentTypeOfWork = form.watch("typeOfWork");
  const currentStage = form.watch("stage");

  const maxDuration = 17 - startHour;
  const computedHours = useMemo(
    () => Array.from({ length: duration }, (_, i) => startHour + i),
    [startHour, duration]
  );

  const availableDrafters = useMemo((): Drafter[] => {
    if (!selectedDate) return ["jayanti", "sadique"];
    return (["jayanti", "sadique"] as Drafter[]).filter((d) => {
      const blocked = blockouts.some((b) => b.date === selectedDate && b.drafter === d);
      const hasConflict = computedHours.some((h) =>
        bookedSlots.some((s) => s.date === selectedDate && s.hour === h && s.drafter === d)
      );
      return !blocked && !hasConflict;
    });
  }, [selectedDate, computedHours, bookedSlots, blockouts]);

  useEffect(() => {
    if (isOpen) {
      setConflictMessage(null);
      const initStart = selectedHours[0] ?? 9;
      const initDuration = selectedHours.length > 0 ? selectedHours.length : 1;
      setStartHour(initStart);
      setDuration(Math.min(initDuration, 17 - initStart));
      form.reset({
        drafter: "jayanti",
        projectName: "",
        typeOfWork: "P&C",
        stage: "Design",
        markupsLocation: "",
        workingLocation: "",
        userEmail: "",
      });
      onDrafterChange?.("jayanti");
    } else {
      onDrafterChange?.(null);
    }
  }, [isOpen, selectedHours]);

  // Auto-select first available drafter when availability changes
  useEffect(() => {
    if (!isOpen) return;
    const current = form.getValues("drafter");
    if (!availableDrafters.includes(current)) {
      const next = availableDrafters[0] ?? null;
      if (next) {
        form.setValue("drafter", next);
        onDrafterChange?.(next);
      }
    }
  }, [availableDrafters, isOpen]);

  const handleStartHourChange = (hour: number) => {
    setStartHour(hour);
    const newMax = 17 - hour;
    if (duration > newMax) setDuration(newMax);
  };

  const onSubmit = async (values: FormValues) => {
    if (!selectedDate || computedHours.length === 0) return;
    setIsSubmitting(true);
    setConflictMessage(null);
    try {
      await api.post<Booking[]>("/api/bookings/batch", {
        ...values,
        date: selectedDate,
        hours: computedHours,
      });
      const hoursLabel = computedHours.length === 1 ? "1 hour" : `${computedHours.length} hours`;
      toast.success(`Booking confirmed for ${hoursLabel}! Check your email.`);
      onSuccess();
      onClose();
    } catch (err) {
      if (err instanceof ApiConflictError) {
        if (err.code === "DRAFTER_BLOCKED") {
          setConflictMessage("This drafter is out of office on that date.");
        } else {
          const conflicting = err.conflictingHours;
          if (conflicting && conflicting.length > 0) {
            const times = conflicting.map(formatHour).join(", ");
            setConflictMessage(`Some hours are already taken: ${times}. Please choose different hours.`);
          } else {
            setConflictMessage("This slot is already taken. Please choose a different time.");
          }
        }
      } else if (err instanceof Error) {
        toast.error(err.message || "Failed to create booking");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!selectedDate) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">Book a Drafting Session</DialogTitle>
          <p className="text-sm text-muted-foreground mt-1">{formatDisplayDate(selectedDate)}</p>
        </DialogHeader>

        {/* Start Time */}
        <div className="p-3 bg-muted/40 rounded-lg border border-border space-y-3">
          <div className="space-y-2">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Start Time</span>
            <div className="flex flex-wrap gap-1.5">
              {ALL_HOURS.map((hour) => (
                <button
                  key={hour}
                  type="button"
                  onClick={() => handleStartHourChange(hour)}
                  className={cn(
                    "px-3 py-1.5 text-sm rounded-md border transition-colors cursor-pointer",
                    startHour === hour
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background text-foreground border-border hover:bg-muted"
                  )}
                >
                  {formatHourShort(hour)}
                </button>
              ))}
            </div>
          </div>

          {/* Duration */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">How Many Hours?</span>
            <div className="flex flex-wrap gap-1.5">
              {Array.from({ length: maxDuration }, (_, i) => i + 1).map((hrs) => (
                <button
                  key={hrs}
                  type="button"
                  onClick={() => setDuration(hrs)}
                  className={cn(
                    "px-3 py-1.5 text-sm rounded-md border transition-colors cursor-pointer",
                    duration === hrs
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background text-foreground border-border hover:bg-muted"
                  )}
                >
                  {hrs}h
                </button>
              ))}
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            {formatHour(startHour)} – {formatHour(startHour + duration)}
            {" · "}{duration === 1 ? "1 hour" : `${duration} hours`}
          </p>
        </div>

        {conflictMessage !== null ? (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/20">
            <AlertCircle className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
            <p className="text-sm text-destructive">{conflictMessage}</p>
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
                    {(["jayanti", "sadique"] as Drafter[]).map((d) => {
                      const available = availableDrafters.includes(d);
                      const selected = currentDrafter === d;
                      return (
                        <button
                          key={d}
                          type="button"
                          disabled={!available}
                          onClick={() => {
                            if (!available) return;
                            form.setValue("drafter", d);
                            onDrafterChange?.(d);
                          }}
                          className={cn(
                            "px-3 py-1.5 text-sm rounded-md border transition-colors",
                            selected
                              ? "bg-primary text-primary-foreground border-primary cursor-pointer"
                              : available
                              ? "bg-background text-foreground border-border hover:bg-muted cursor-pointer"
                              : "opacity-40 cursor-not-allowed bg-background text-foreground border-border"
                          )}
                        >
                          {DRAFTER_INFO[d].name}
                        </button>
                      );
                    })}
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
                    {TYPE_OF_WORK_OPTIONS.map((option) => {
                      const selected = currentTypeOfWork === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => form.setValue("typeOfWork", option)}
                          className={cn(
                            "px-3 py-1.5 text-sm rounded-md border transition-colors cursor-pointer",
                            selected
                              ? "bg-primary text-primary-foreground border-primary"
                              : "bg-background text-foreground border-border hover:bg-muted"
                          )}
                        >
                          {option}
                        </button>
                      );
                    })}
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
                    {STAGE_OPTIONS.map((option) => {
                      const selected = currentStage === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => form.setValue("stage", option)}
                          className={cn(
                            "px-3 py-1.5 text-sm rounded-md border transition-colors cursor-pointer",
                            selected
                              ? "bg-primary text-primary-foreground border-primary"
                              : "bg-background text-foreground border-border hover:bg-muted"
                          )}
                        >
                          {option}
                        </button>
                      );
                    })}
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
              <Button type="button" variant="outline" className="flex-1" onClick={onClose} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button type="submit" className="flex-1" disabled={isSubmitting || computedHours.length === 0}>
                {isSubmitting ? "Booking..." : `Confirm ${computedHours.length > 1 ? `${computedHours.length} Hours` : "Booking"}`}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
