import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Settings, ClipboardList } from "lucide-react";
import { Button } from "@/components/ui/button";
import WeeklyCalendar from "@/components/calendar/WeeklyCalendar";
import TaskRequestModal from "@/components/booking/TaskRequestModal";
import { api } from "@/lib/api";
import { WeeklyData, WeeklySlot, Blockout } from "@/types";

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

export default function Index() {
  const [weekStart, setWeekStart] = useState<Date>(() => getMonday(new Date()));
  const [taskRequestOpen, setTaskRequestOpen] = useState<boolean>(false);
  const [initialDate, setInitialDate] = useState<string | undefined>(undefined);
  const [initialHours, setInitialHours] = useState<number | undefined>(undefined);

  const { data: weeklyData, isLoading, refetch } = useQuery<WeeklyData>({
    queryKey: ["bookings", toDateStr(weekStart)],
    queryFn: () => api.get<WeeklyData>(`/api/bookings/week?weekStart=${toDateStr(weekStart)}`),
  });

  const bookedSlots: WeeklySlot[] = weeklyData?.bookings ?? [];
  const blockouts: Blockout[] = weeklyData?.blockouts ?? [];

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

  const handleSlotClick = (date: string, hours: number[]) => {
    setInitialDate(date);
    setInitialHours(hours.length > 0 ? hours.length : undefined);
    setTaskRequestOpen(true);
  };

  const handleClose = () => {
    setTaskRequestOpen(false);
    setInitialDate(undefined);
    setInitialHours(undefined);
  };

  const handleSuccess = () => {
    void refetch();
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="bg-primary text-primary-foreground shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5">
          <div className="flex items-center justify-between">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              BMI Drafting Scheduler
            </h1>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="border-primary-foreground/30 text-primary-foreground bg-transparent hover:bg-primary-foreground/10 hover:text-primary-foreground"
            >
              <Link to="/admin">
                <Settings className="h-3.5 w-3.5 mr-1.5" />
                Admin
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6">
        <WeeklyCalendar
          weekStart={weekStart}
          onWeekChange={handleWeekChange}
          onGoToToday={handleGoToToday}
          bookedSlots={bookedSlots}
          blockouts={blockouts}
          onSlotClick={handleSlotClick}
          highlightDrafter={null}
          isLoading={isLoading}
        />
      </main>

      {/* Floating Task Request Button */}
      <button
        type="button"
        onClick={() => {
          setInitialDate(undefined);
          setInitialHours(undefined);
          setTaskRequestOpen(true);
        }}
        className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 bg-primary text-primary-foreground rounded-full shadow-lg hover:bg-primary/90 transition-all hover:scale-105 active:scale-95 font-medium text-sm"
      >
        <ClipboardList className="h-4 w-4" />
        Task Request
      </button>

      <TaskRequestModal
        isOpen={taskRequestOpen}
        onClose={handleClose}
        onSuccess={handleSuccess}
        initialDate={initialDate}
        initialHours={initialHours}
      />
    </div>
  );
}
