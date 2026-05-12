import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Loader2,
  Pencil,
  Trash2,
  Lock,
  AlertCircle,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/api";
import { Booking, Blockout, Drafter, DRAFTER_INFO, TypeOfWork, Stage } from "@/types";
import { toast } from "sonner";

function getMonday(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatHour(hour: number): string {
  if (hour === 12) return "12:00 PM";
  if (hour < 12) return `${hour}:00 AM`;
  return `${hour - 12}:00 PM`;
}

function formatDisplayDate(dateStr: string): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  const d = new Date(year, month - 1, day);
  return d.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatDate(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatHourRange(startHour: number, endHour: number, totalHours: number): string {
  const start = formatHour(startHour);
  if (totalHours === 1) return start;
  const end = formatHour(endHour + 1);
  return `${start} – ${end}`;
}

// ---- Entry grouping ----
interface BookingEntry {
  ids: string[];
  date: string;
  drafter: Drafter;
  startHour: number;
  endHour: number;
  totalHours: number;
  userEmail: string;
  projectName: string;
  typeOfWork: TypeOfWork;
  stage: Stage;
  markupsLocation: string;
  workingLocation: string;
  adminNote: string | null;
  batchId: string | null;
  bookings: Booking[];
}

function groupIntoEntries(bookings: Booking[]): BookingEntry[] {
  const sorted = [...bookings].sort((a, b) => {
    if (a.drafter !== b.drafter) return a.drafter.localeCompare(b.drafter);
    return a.hour - b.hour;
  });

  const entries: BookingEntry[] = [];

  for (const booking of sorted) {
    const last = entries[entries.length - 1];
    if (
      last &&
      last.drafter === booking.drafter &&
      last.userEmail === booking.userEmail &&
      last.projectName === booking.projectName &&
      last.endHour + 1 === booking.hour
    ) {
      last.ids.push(booking.id);
      last.endHour = booking.hour;
      last.totalHours += 1;
      last.bookings.push(booking);
    } else {
      entries.push({
        ids: [booking.id],
        date: booking.date,
        drafter: booking.drafter,
        startHour: booking.hour,
        endHour: booking.hour,
        totalHours: 1,
        userEmail: booking.userEmail,
        projectName: booking.projectName,
        typeOfWork: booking.typeOfWork,
        stage: booking.stage,
        markupsLocation: booking.markupsLocation,
        workingLocation: booking.workingLocation,
        adminNote: booking.adminNote,
        batchId: booking.batchId ?? null,
        bookings: [booking],
      });
    }
  }

  return entries;
}

// ---- Edit booking form schema ----
const editSchema = z.object({
  date: z.string().min(1, "Date is required"),
  hour: z.number().min(9).max(16),
  drafter: z.enum(["jayanti", "sadique"]),
  projectName: z.string().min(1, "Project name is required"),
  typeOfWork: z.enum(["P&C", "Physical", "Other"]),
  stage: z.enum(["Design", "Q3", "Q4", "Q6", "IFR", "IFC"]),
  markupsLocation: z.string().min(1),
  workingLocation: z.string().min(1),
  adminNote: z.string().optional(),
});

type EditFormValues = z.infer<typeof editSchema>;

interface EditBookingModalProps {
  booking: Booking | null;
  adminHeaders: Record<string, string>;
  onClose: () => void;
  onSuccess: () => void;
}

function EditBookingModal({ booking, adminHeaders, onClose, onSuccess }: EditBookingModalProps) {
  const form = useForm<EditFormValues>({
    resolver: zodResolver(editSchema),
    defaultValues: {
      date: booking?.date ?? "",
      hour: booking?.hour ?? 9,
      drafter: booking?.drafter ?? "jayanti",
      projectName: booking?.projectName ?? "",
      typeOfWork: booking?.typeOfWork ?? "P&C",
      stage: booking?.stage ?? "Design",
      markupsLocation: booking?.markupsLocation ?? "",
      workingLocation: booking?.workingLocation ?? "",
      adminNote: booking?.adminNote ?? "",
    },
  });

  useEffect(() => {
    if (booking) {
      form.reset({
        date: booking.date,
        hour: booking.hour,
        drafter: booking.drafter,
        projectName: booking.projectName,
        typeOfWork: booking.typeOfWork,
        stage: booking.stage,
        markupsLocation: booking.markupsLocation,
        workingLocation: booking.workingLocation,
        adminNote: booking.adminNote ?? "",
      });
    }
  }, [booking, form]);

  const [isSubmitting, setIsSubmitting] = useState(false);

  const onSubmit = async (values: EditFormValues) => {
    if (!booking) return;
    setIsSubmitting(true);
    try {
      await api.patch<Booking>(
        `/api/admin/bookings/${booking.id}`,
        values,
        adminHeaders
      );
      toast.success("Booking updated successfully");
      onSuccess();
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to update booking";
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={!!booking} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Booking</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="date"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Date</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="hour"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Hour</FormLabel>
                    <Select
                      onValueChange={(v) => field.onChange(Number(v))}
                      value={String(field.value)}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {[9, 10, 11, 12, 13, 14, 15, 16].map((h) => (
                          <SelectItem key={h} value={String(h)}>
                            {formatHour(h)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="drafter"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Drafter</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="jayanti">Jayanti</SelectItem>
                      <SelectItem value="sadique">Sadique</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="projectName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Project Name</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="typeOfWork"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Type of Work</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="P&C">P&C</SelectItem>
                        <SelectItem value="Physical">Physical</SelectItem>
                        <SelectItem value="Other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="stage"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Stage</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {(["Design", "Q3", "Q4", "Q6", "IFR", "IFC"] as const).map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="markupsLocation"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Markups Location</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="workingLocation"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Working Location</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="adminNote"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Admin Note</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Optional note..."
                      {...field}
                      value={field.value ?? ""}
                    />
                  </FormControl>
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
                {isSubmitting ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// ---- Main AdminPage component ----
export default function AdminPage() {
  const [password, setPassword] = useState<string>(
    () => sessionStorage.getItem("adminPass") ?? ""
  );
  const [passwordInput, setPasswordInput] = useState<string>("");
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState<boolean>(false);
  const [weekStart, setWeekStart] = useState<Date>(() => getMonday(new Date()));
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);

  const queryClient = useQueryClient();
  const adminHeaders = { "X-Admin-Password": password };

  const { data: bookings = [], isLoading, refetch } = useQuery<Booking[]>({
    queryKey: ["admin-bookings", toDateStr(weekStart)],
    queryFn: () => api.get<Booking[]>(`/api/admin/bookings?weekStart=${toDateStr(weekStart)}`, adminHeaders),
    enabled: isAuthenticated,
    retry: false,
  });

  const { data: blockouts = [], refetch: refetchBlockouts } = useQuery<Blockout[]>({
    queryKey: ["admin-blockouts", toDateStr(weekStart)],
    queryFn: () => api.get<Blockout[]>(`/api/admin/blockouts?weekStart=${toDateStr(weekStart)}`, adminHeaders),
    enabled: isAuthenticated,
    retry: false,
  });

  // OOO form state
  const [oooOpen, setOooOpen] = useState<boolean>(false);
  const [oooDrafter, setOooDrafter] = useState<string>("jayanti");
  const [oooStartDate, setOooStartDate] = useState<string>("");
  const [oooEndDate, setOooEndDate] = useState<string>("");
  const [oooReason, setOooReason] = useState<string>("");
  const [oooSubmitting, setOooSubmitting] = useState<boolean>(false);

  const handleAddBlockout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oooStartDate || !oooEndDate) return;
    setOooSubmitting(true);
    try {
      await api.post("/api/admin/blockouts", {
        drafter: oooDrafter,
        startDate: oooStartDate,
        endDate: oooEndDate,
        reason: oooReason || undefined,
      }, adminHeaders);
      toast.success("Days blocked out successfully");
      setOooStartDate("");
      setOooEndDate("");
      setOooReason("");
      void refetchBlockouts();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to add blockout";
      toast.error(message);
    } finally {
      setOooSubmitting(false);
    }
  };

  const deleteBlockoutMutation = useMutation({
    mutationFn: (id: string) =>
      api.delete<{ success: boolean }>(`/api/admin/blockouts/${id}`, adminHeaders),
    onSuccess: () => {
      toast.success("Blockout removed");
      void refetchBlockouts();
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : "Failed to remove blockout";
      toast.error(message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async ({ batchId, ids }: { batchId: string | null; ids: string[] }): Promise<unknown> => {
      if (batchId) {
        return api.delete<{ deleted: number }>(
          `/api/admin/bookings/by-batchid/${batchId}`,
          adminHeaders
        );
      }
      const res = await api.raw(`/api/admin/bookings/batch`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json", ...adminHeaders },
        body: JSON.stringify({ ids }),
        credentials: "include",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null) as { error?: { message?: string } } | null;
        throw new Error(json?.error?.message ?? "Failed to delete");
      }
      return res.json();
    },
    onSuccess: () => {
      toast.success("Task deleted");
      void refetch();
    },
    onError: (err) => {
      const message = err instanceof Error ? err.message : "Failed to delete";
      toast.error(message);
    },
  });

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsAuthenticating(true);
    setAuthError(null);
    try {
      await api.get<Booking[]>(
        `/api/admin/bookings?weekStart=${toDateStr(weekStart)}`,
        { "X-Admin-Password": passwordInput }
      );
      setPassword(passwordInput);
      sessionStorage.setItem("adminPass", passwordInput);
      setIsAuthenticated(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setAuthError("Incorrect admin password");
      } else {
        setAuthError("Authentication failed. Please try again.");
      }
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleWeekChange = (delta: -1 | 1) => {
    setWeekStart((prev) => {
      const next = new Date(prev);
      next.setDate(next.getDate() + delta * 7);
      return next;
    });
  };

  const handleGoToToday = () => {
    setWeekStart(getMonday(new Date()));
  };

  // Group bookings by date, then into consecutive entries
  const groupedByDate = bookings
    .filter((b) => !b.canceledAt)
    .reduce<Record<string, Booking[]>>((acc, booking) => {
      const acc2 = { ...acc };
      if (!acc2[booking.date]) acc2[booking.date] = [];
      acc2[booking.date].push(booking);
      return acc2;
    }, {});

  const groupedBookings = Object.fromEntries(
    Object.entries(groupedByDate).map(([date, bks]) => [date, groupIntoEntries(bks)])
  );

  const sortedDates = Object.keys(groupedBookings).sort();

  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 4);
  const weekRange = `${formatDate(weekStart)} – ${formatDate(weekEnd)}, ${weekStart.getFullYear()}`;

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <AdminHeader />
        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <Card className="max-w-sm w-full">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Lock className="h-5 w-5 text-muted-foreground" />
                <CardTitle className="text-lg">Admin Access</CardTitle>
              </div>
              <p className="text-sm text-muted-foreground">
                Enter the admin password to continue.
              </p>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium" htmlFor="admin-password">
                    Password
                  </label>
                  <Input
                    id="admin-password"
                    type="password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter admin password"
                    autoFocus
                  />
                </div>
                {authError && (
                  <div className="flex items-center gap-2 text-destructive text-sm">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    {authError}
                  </div>
                )}
                <Button type="submit" className="w-full" disabled={isAuthenticating || !passwordInput}>
                  {isAuthenticating ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                      Verifying...
                    </>
                  ) : (
                    "Sign In"
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <AdminHeader />

      <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6">
        {/* Week navigation */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => handleWeekChange(-1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="sm" onClick={() => handleWeekChange(1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="sm" onClick={handleGoToToday} className="text-xs font-medium">
              <Calendar className="h-3.5 w-3.5 mr-1.5" />
              Today
            </Button>
          </div>
          <span className="text-sm font-semibold">{weekRange}</span>
        </div>

        {/* Out of Office section */}
        <div className="mb-6 border border-border rounded-xl overflow-hidden">
          <button
            type="button"
            className="w-full flex items-center justify-between px-4 py-3 bg-muted/40 hover:bg-muted/60 transition-colors text-left"
            onClick={() => setOooOpen((v) => !v)}
          >
            <span className="text-sm font-semibold flex items-center gap-2">
              <X className="h-4 w-4 text-muted-foreground" />
              Out of Office
            </span>
            <span className="text-xs text-muted-foreground">{oooOpen ? "Hide" : "Manage"}</span>
          </button>

          {oooOpen ? (
            <div className="px-4 py-4 space-y-4">
              {/* Add blockout form */}
              <form onSubmit={handleAddBlockout} className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Drafter</label>
                  <Select value={oooDrafter} onValueChange={setOooDrafter}>
                    <SelectTrigger className="h-8 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="jayanti">Jayanti</SelectItem>
                      <SelectItem value="sadique">Sadique</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Start Date</label>
                  <Input
                    type="date"
                    className="h-8 text-sm"
                    value={oooStartDate}
                    onChange={(e) => setOooStartDate(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">End Date</label>
                  <Input
                    type="date"
                    className="h-8 text-sm"
                    value={oooEndDate}
                    min={oooStartDate}
                    onChange={(e) => setOooEndDate(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">Reason (optional)</label>
                  <Input
                    className="h-8 text-sm"
                    placeholder="Out of Office"
                    value={oooReason}
                    onChange={(e) => setOooReason(e.target.value)}
                  />
                </div>
                <div className="col-span-2 sm:col-span-4">
                  <Button type="submit" size="sm" disabled={oooSubmitting || !oooStartDate || !oooEndDate}>
                    {oooSubmitting ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : null}
                    Block Days
                  </Button>
                </div>
              </form>

              {/* Current blockouts list */}
              {blockouts.length === 0 ? (
                <p className="text-xs text-muted-foreground">No blockouts for this week.</p>
              ) : (
                <div className="space-y-2">
                  {blockouts.map((b) => (
                    <div key={b.id} className="flex items-center justify-between gap-3 text-sm py-1.5 px-3 rounded-lg bg-muted/30 border border-border">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${b.drafter === "jayanti" ? "bg-blue-100 text-blue-700" : "bg-emerald-100 text-emerald-700"}`}>
                          {DRAFTER_INFO[b.drafter as Drafter]?.name ?? b.drafter}
                        </span>
                        <span className="text-xs text-foreground font-medium">{b.date}</span>
                        {b.reason ? (
                          <span className="text-xs text-muted-foreground truncate">{b.reason}</span>
                        ) : null}
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive shrink-0"
                        onClick={() => deleteBlockoutMutation.mutate(b.id)}
                        disabled={deleteBlockoutMutation.isPending}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center h-48">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : sortedDates.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground">
            <Calendar className="h-10 w-10 mx-auto mb-3 opacity-40" />
            <p className="text-sm font-medium">No bookings this week</p>
          </div>
        ) : (
          <div className="space-y-6">
            {sortedDates.map((date) => (
              <div key={date}>
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">
                  {formatDisplayDate(date)}
                </h3>
                <div className="space-y-3">
                  {groupedBookings[date].map((entry) => (
                    <EntryCard
                      key={entry.ids[0]}
                      entry={entry}
                      onEdit={() => setEditingBooking(entry.bookings[0])}
                      onDelete={() => {
                        const label = entry.batchId
                          ? `Delete entire task request (${entry.projectName}) across all days?`
                          : `Delete ${entry.totalHours} hour${entry.totalHours > 1 ? "s" : ""} for ${entry.projectName}?`;
                        if (window.confirm(label)) {
                          deleteMutation.mutate({ batchId: entry.batchId, ids: entry.ids });
                        }
                      }}
                      isDeleting={deleteMutation.isPending}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <EditBookingModal
        booking={editingBooking}
        adminHeaders={adminHeaders}
        onClose={() => setEditingBooking(null)}
        onSuccess={() => {
          void refetch();
          void queryClient.invalidateQueries({ queryKey: ["admin-bookings"] });
        }}
      />
    </div>
  );
}

function AdminHeader() {
  return (
    <header className="bg-primary text-primary-foreground shadow-sm">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight">
              BMI Drafting Scheduler — Admin
            </h1>
            <p className="text-sm text-primary-foreground/70 mt-0.5 font-light">
              Manage all bookings
            </p>
          </div>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="border-primary-foreground/30 text-primary-foreground bg-transparent hover:bg-primary-foreground/10 hover:text-primary-foreground"
          >
            <Link to="/">
              <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
              Back to Calendar
            </Link>
          </Button>
        </div>
      </div>
    </header>
  );
}

interface EntryCardProps {
  entry: BookingEntry;
  onEdit: () => void;
  onDelete: () => void;
  isDeleting: boolean;
}

function EntryCard({ entry, onEdit, onDelete, isDeleting }: EntryCardProps) {
  const drafterInfo = DRAFTER_INFO[entry.drafter];

  return (
    <Card className="border border-border">
      <CardContent className="pt-4 pb-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1 min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-semibold truncate">{entry.projectName}</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-accent/10 text-accent font-medium">
                {formatHourRange(entry.startHour, entry.endHour, entry.totalHours)}
              </span>
              {entry.totalHours > 1 && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-medium">
                  {entry.totalHours}h
                </span>
              )}
              <span className="text-xs px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground font-medium">
                {entry.stage}
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground font-medium">
                {entry.typeOfWork}
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
              <span>Drafter: <span className="text-foreground font-medium">{drafterInfo.name}</span></span>
              <span>Booked by: <span className="text-foreground font-medium">{entry.userEmail}</span></span>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
              <span>Markups: {entry.markupsLocation}</span>
              <span>Working: {entry.workingLocation}</span>
            </div>
            {entry.adminNote ? (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded px-2 py-1 mt-1">
                Note: {entry.adminNote}
              </p>
            ) : null}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={onEdit}
              className="h-8 px-2.5"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={onDelete}
              disabled={isDeleting}
              className="h-8 px-2.5 text-destructive hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
