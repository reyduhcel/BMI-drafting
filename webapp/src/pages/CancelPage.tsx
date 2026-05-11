import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery, useMutation } from "@tanstack/react-query";
import { ArrowLeft, Calendar, Clock, User, CheckCircle, AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { Booking, DRAFTER_INFO } from "@/types";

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

export default function CancelPage() {
  const { cancelToken } = useParams<{ cancelToken: string }>();
  const [confirmed, setConfirmed] = useState<boolean>(false);

  const {
    data: booking,
    isLoading,
    error,
  } = useQuery<Booking>({
    queryKey: ["booking-info", cancelToken],
    queryFn: () => api.get<Booking>(`/api/bookings/info/${cancelToken}`),
    enabled: !!cancelToken,
    retry: false,
  });

  const cancelMutation = useMutation({
    mutationFn: () => api.delete<{ success: boolean }>(`/api/bookings/cancel/${cancelToken}`),
    onSuccess: () => {
      setConfirmed(true);
    },
  });

  if (isLoading) {
    return (
      <PageWrapper>
        <Card className="max-w-md w-full">
          <CardContent className="pt-8 pb-8 flex flex-col items-center gap-4">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Loading booking details...</p>
          </CardContent>
        </Card>
      </PageWrapper>
    );
  }

  if (error || !booking) {
    return (
      <PageWrapper>
        <Card className="max-w-md w-full">
          <CardContent className="pt-8 pb-8 flex flex-col items-center gap-4">
            <AlertCircle className="h-10 w-10 text-destructive" />
            <div className="text-center">
              <h2 className="font-semibold text-lg">Booking Not Found</h2>
              <p className="text-sm text-muted-foreground mt-1">
                This booking link is invalid or has expired.
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to="/">
                <ArrowLeft className="h-4 w-4 mr-1.5" />
                Return to Scheduler
              </Link>
            </Button>
          </CardContent>
        </Card>
      </PageWrapper>
    );
  }

  if (booking.canceledAt) {
    return (
      <PageWrapper>
        <Card className="max-w-md w-full">
          <CardContent className="pt-8 pb-8 flex flex-col items-center gap-4">
            <AlertCircle className="h-10 w-10 text-muted-foreground" />
            <div className="text-center">
              <h2 className="font-semibold text-lg">Already Canceled</h2>
              <p className="text-sm text-muted-foreground mt-1">
                This booking has already been canceled.
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to="/">
                <ArrowLeft className="h-4 w-4 mr-1.5" />
                Return to Scheduler
              </Link>
            </Button>
          </CardContent>
        </Card>
      </PageWrapper>
    );
  }

  if (confirmed) {
    return (
      <PageWrapper>
        <Card className="max-w-md w-full">
          <CardContent className="pt-8 pb-8 flex flex-col items-center gap-4">
            <CheckCircle className="h-12 w-12 text-green-500" />
            <div className="text-center">
              <h2 className="font-semibold text-lg">Booking Canceled</h2>
              <p className="text-sm text-muted-foreground mt-1">
                Your booking has been successfully canceled. The drafter has been notified.
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to="/">
                <ArrowLeft className="h-4 w-4 mr-1.5" />
                Return to Scheduler
              </Link>
            </Button>
          </CardContent>
        </Card>
      </PageWrapper>
    );
  }

  const drafterInfo = DRAFTER_INFO[booking.drafter];

  return (
    <PageWrapper>
      <Card className="max-w-md w-full">
        <CardHeader className="pb-2">
          <CardTitle className="text-lg">Cancel Booking</CardTitle>
          <p className="text-sm text-muted-foreground">
            Please review your booking details before canceling.
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Booking details */}
          <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-3">
            <div className="flex items-start gap-3">
              <Calendar className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
              <div>
                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">Date</p>
                <p className="text-sm font-medium">{formatDisplayDate(booking.date)}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Clock className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
              <div>
                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">Time</p>
                <p className="text-sm font-medium">{formatHour(booking.hour)}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <User className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
              <div>
                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">Drafter</p>
                <p className="text-sm font-medium">{drafterInfo.name}</p>
              </div>
            </div>
            <div className="border-t border-border pt-3">
              <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">Project</p>
              <p className="text-sm font-medium mt-0.5">{booking.projectName}</p>
            </div>
          </div>

          {cancelMutation.isError && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/20">
              <AlertCircle className="h-4 w-4 text-destructive shrink-0" />
              <p className="text-sm text-destructive">
                Failed to cancel booking. Please try again.
              </p>
            </div>
          )}

          <div className="flex gap-3">
            <Button asChild variant="outline" className="flex-1">
              <Link to="/">
                Keep Booking
              </Link>
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              onClick={() => cancelMutation.mutate()}
              disabled={cancelMutation.isPending}
            >
              {cancelMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                  Canceling...
                </>
              ) : (
                "Cancel Booking"
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    </PageWrapper>
  );
}

function PageWrapper({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="bg-primary text-primary-foreground shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5">
          <div className="flex items-center gap-3">
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="text-primary-foreground/80 hover:text-primary-foreground hover:bg-primary-foreground/10"
            >
              <Link to="/">
                <ArrowLeft className="h-4 w-4 mr-1.5" />
                Back
              </Link>
            </Button>
            <div>
              <h1 className="text-xl font-bold tracking-tight">BMI Drafting Scheduler</h1>
            </div>
          </div>
        </div>
      </header>
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        {children}
      </main>
    </div>
  );
}
