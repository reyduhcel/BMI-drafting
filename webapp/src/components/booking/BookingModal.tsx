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
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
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

function formatTimeRange(hours: number[]): string {
  if (hours.length === 0) return "";
  if (hours.length === 1) return formatHour(hours[0]!);
  const sorted = [...hours].sort((a, b) => a - b);
  // End time = last hour + 1 (e.g. hour 11 slot ends at 12:00)
  const endHour = sorted[sorted.length - 1]! + 1;
  return `${formatHour(sorted[0]!)} – ${formatHour(endHour)} (${hours.length} hour${hours.length > 1 ? "s" : ""})`;
}

function formatDisplayDate(dateStr: string): string {
  const parts = dateStr.split("-").map(Number);
  const d = new Date(parts[0]!, parts[1]! - 1, parts[2]!);
  return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

const ALL_HOURS = [9, 10, 11, 12, 13, 14, 15, 16];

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
  const [fromHour, setFromHour] = useState<number>(selectedHours[0] ?? 9);
  const [toHour, setToHour] = useState<number>(selectedHours[selectedHours.length - 1] ?? 9);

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

  const handleFromChange = (val: string) => {
    const h = Number(val);
    setFromHour(h);
    if (toHour < h) setToHour(h);
  };

  const computedHours: number[] = [];
  for (let h = fromHour; h <= toHour; h++) computedHours.push(h);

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
      const initFrom = selectedHours[0] ?? 9;
      const initTo = selectedHours[selectedHours.length - 1] ?? 9;
      setFromHour(initFrom);
      setToHour(initTo);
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

        {/* Time range + drafter row */}
        <div className="flex flex-wrap gap-3 p-3 bg-muted/40 rounded-lg border border-border">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">From</span>
            <Select value={String(fromHour)} onValueChange={handleFromChange}>
              <SelectTrigger className="h-8 w-28 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ALL_HOURS.map((h) => (
                  <SelectItem key={h} value={String(h)}>{formatHour(h)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">To</span>
            <Select value={String(toHour)} onValueChange={(v) => setToHour(Number(v))}>
              <SelectTrigger className="h-8 w-28 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ALL_HOURS.filter((h) => h >= fromHour).map((h) => (
                  <SelectItem key={h} value={String(h)}>{formatHour(h)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end pb-0.5">
            <span className="text-xs text-muted-foreground">
              {computedHours.length === 1 ? "1 hour" : `${computedHours.length} hours`}
              {" · ends "}{formatHour(toHour + 1)}
            </span>
          </div>
        </div>

        {conflictMessage !== null ? (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/20">
            <AlertCircle className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
            <p className="text-sm text-destructive">{conflictMessage}</p>
          </div>
        ) : null}

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="drafter"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Drafter</FormLabel>
                  <Select
                    onValueChange={(v) => { field.onChange(v); onDrafterChange?.(v as Drafter); }}
                    value={field.value}
                  >
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {availableDrafters.includes("jayanti") ? (
                        <SelectItem value="jayanti">Jayanti (jhbaria@burnsmcd.com)</SelectItem>
                      ) : null}
                      {availableDrafters.includes("sadique") ? (
                        <SelectItem value="sadique">Sadique (mashaikh@burnsmcd.com)</SelectItem>
                      ) : null}
                      {availableDrafters.length === 0 ? (
                        <SelectItem value="none" disabled>No drafters available</SelectItem>
                      ) : null}
                    </SelectContent>
                  </Select>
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
                  <FormControl>
                    <Input placeholder="Enter project name" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Type of Work */}
            <FormField
              control={form.control}
              name="typeOfWork"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Type of Work</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select type" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="P&C">P&amp;C</SelectItem>
                      <SelectItem value="Physical">Physical</SelectItem>
                      <SelectItem value="Other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Stage */}
            <FormField
              control={form.control}
              name="stage"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Stage</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select stage" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="Design">Design</SelectItem>
                      <SelectItem value="Q3">Q3</SelectItem>
                      <SelectItem value="Q4">Q4</SelectItem>
                      <SelectItem value="Q6">Q6</SelectItem>
                      <SelectItem value="IFR">IFR</SelectItem>
                      <SelectItem value="IFC">IFC</SelectItem>
                    </SelectContent>
                  </Select>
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
                  <FormControl>
                    <Input placeholder="Enter markups location" {...field} />
                  </FormControl>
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
                  <FormControl>
                    <Input placeholder="Enter working location" {...field} />
                  </FormControl>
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
                  <FormControl>
                    <Input type="email" placeholder="you@burnsmcd.com" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex gap-3 pt-2">
              <Button type="button" variant="outline" className="flex-1" onClick={onClose} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button type="submit" className="flex-1" disabled={isSubmitting}>
                {isSubmitting ? "Booking..." : `Confirm ${computedHours.length > 1 ? `${computedHours.length} Hours` : "Booking"}`}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
