import React, { useMemo, useState, useRef, useEffect, useCallback } from "react";
import { ChevronLeft, ChevronRight, Calendar } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WeeklySlot, Drafter, Blockout } from "@/types";
import { cn } from "@/lib/utils";

const HOURS = [9, 10, 11, 12, 13, 14, 15, 16];

function formatHour(hour: number): string {
  if (hour === 12) return "12:00 PM";
  if (hour < 12) return `${hour}:00 AM`;
  return `${hour - 12}:00 PM`;
}

function formatDate(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatDayName(d: Date): string {
  return d.toLocaleDateString("en-US", { weekday: "short" });
}

function getWeekDays(weekStart: Date): Date[] {
  return [0, 1, 2, 3, 4].map((i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return d;
  });
}

function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function isToday(d: Date): boolean {
  const today = new Date();
  return (
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate()
  );
}

interface DragState {
  date: string;
  startHour: number;
  currentHour: number;
}

interface SlotInfo {
  projectName: string;
  userEmail: string;
  typeOfWork: string;
  stage: string;
}

interface BookingGroup {
  date: string;
  drafter: string;
  startHour: number;
  totalHours: number;
  userEmail: string;
  projectName: string;
  typeOfWork: string;
  stage: string;
}

interface WeeklyCalendarProps {
  weekStart: Date;
  onWeekChange: (delta: -1 | 1) => void;
  onGoToToday: () => void;
  bookedSlots: WeeklySlot[];
  blockouts: Blockout[];
  onSlotClick: (date: string, hours: number[]) => void;
  highlightDrafter: Drafter | null;
  isLoading: boolean;
}

export default function WeeklyCalendar({
  weekStart,
  onWeekChange,
  onGoToToday,
  bookedSlots,
  blockouts,
  onSlotClick,
  highlightDrafter,
  isLoading,
}: WeeklyCalendarProps) {
  const days = useMemo(() => getWeekDays(weekStart), [weekStart]);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const isDragging = useRef(false);

  // Set of "date:drafter" keys that are blocked out
  const blockoutSet = useMemo(() => {
    const s = new Set<string>();
    for (const b of blockouts) {
      s.add(`${b.date}:${b.drafter}`);
    }
    return s;
  }, [blockouts]);

  // Map "date:hour:drafter" → SlotInfo
  const slotMap = useMemo(() => {
    const map = new Map<string, SlotInfo>();
    for (const slot of bookedSlots) {
      map.set(`${slot.date}:${slot.hour}:${slot.drafter}`, {
        projectName: slot.projectName,
        userEmail: slot.userEmail,
        typeOfWork: slot.typeOfWork ?? "",
        stage: slot.stage ?? "",
      });
    }
    return map;
  }, [bookedSlots]);

  // Precompute booking groups: consecutive hours, same user+project, same drafter+date
  // Produces two maps:
  //   groupMap:   "date:hour:drafter" → BookingGroup (the group this cell belongs to)
  //   isStartMap: "date:hour:drafter" → boolean (true if this hour is the first in its group)
  const { groupMap, isStartMap } = useMemo(() => {
    const gMap = new Map<string, BookingGroup>();
    const sMap = new Map<string, boolean>();

    // Collect all unique (date, drafter) pairs from bookedSlots
    const pairSet = new Set<string>();
    for (const slot of bookedSlots) {
      pairSet.add(`${slot.date}:${slot.drafter}`);
    }

    for (const pairKey of pairSet) {
      const [date, drafter] = pairKey.split(":");

      // Walk through hours in order; group consecutive hours with same user+project
      let groupStart: number | null = null;
      let groupEmail = "";
      let groupProject = "";
      let groupWork = "";
      let groupStage = "";
      let groupCount = 0;

      const flush = (_endHour: number) => {
        if (groupStart === null || groupCount === 0) return;
        const group: BookingGroup = {
          date: date!,
          drafter: drafter!,
          startHour: groupStart,
          totalHours: groupCount,
          userEmail: groupEmail,
          projectName: groupProject,
          typeOfWork: groupWork,
          stage: groupStage,
        };
        for (let h = groupStart; h < groupStart + groupCount; h++) {
          const key = `${date}:${h}:${drafter}`;
          gMap.set(key, group);
          sMap.set(key, h === groupStart);
        }
        groupStart = null;
        groupCount = 0;
      };

      for (const hour of HOURS) {
        const key = `${date}:${hour}:${drafter}`;
        const info = slotMap.get(key);
        if (!info) {
          flush(hour);
          continue;
        }
        const sameGroup =
          groupStart !== null &&
          info.userEmail === groupEmail &&
          info.projectName === groupProject;

        if (sameGroup) {
          groupCount++;
        } else {
          flush(hour);
          groupStart = hour;
          groupEmail = info.userEmail;
          groupProject = info.projectName;
          groupWork = info.typeOfWork;
          groupStage = info.stage;
          groupCount = 1;
        }
      }
      flush(-1);
    }

    return { groupMap: gMap, isStartMap: sMap };
  }, [bookedSlots, slotMap]);

  // Compute which date:hour cells are in the current drag selection (keyed by date:hour, no drafter)
  const selectedKeys = useMemo(() => {
    if (!dragState) return new Set<string>();
    const { date, startHour, currentHour } = dragState;
    const minH = Math.min(startHour, currentHour);
    const maxH = Math.max(startHour, currentHour);
    const keys = new Set<string>();
    for (let h = minH; h <= maxH; h++) {
      const jayB = slotMap.has(`${date}:${h}:jayanti`);
      const sadB = slotMap.has(`${date}:${h}:sadique`);
      if (!(jayB && sadB)) keys.add(`${date}:${h}`);
    }
    return keys;
  }, [dragState, slotMap]);

  const finalizeSelection = useCallback(() => {
    if (!isDragging.current || !dragState) return;
    isDragging.current = false;
    const { date, startHour, currentHour } = dragState;
    const minH = Math.min(startHour, currentHour);
    const maxH = Math.max(startHour, currentHour);
    const hours: number[] = [];
    for (let h = minH; h <= maxH; h++) {
      const jayB = slotMap.has(`${date}:${h}:jayanti`);
      const sadB = slotMap.has(`${date}:${h}:sadique`);
      if (!(jayB && sadB)) hours.push(h);
    }
    setDragState(null);
    if (hours.length > 0) onSlotClick(date, hours);
  }, [dragState, slotMap, onSlotClick]);

  // Global mouseup to handle releasing outside the grid
  useEffect(() => {
    const handler = () => { if (isDragging.current) finalizeSelection(); };
    window.addEventListener("mouseup", handler);
    return () => window.removeEventListener("mouseup", handler);
  }, [finalizeSelection]);

  const handleMouseDown = (date: string, hour: number) => {
    isDragging.current = true;
    setDragState({ date, startHour: hour, currentHour: hour });
  };

  const handleMouseEnter = (date: string, hour: number) => {
    if (!isDragging.current || !dragState) return;
    if (date !== dragState.date) return;
    setDragState((prev) => (prev ? { ...prev, currentHour: hour } : null));
  };

  const weekRange = `${formatDate(days[0])} – ${formatDate(days[4])}, ${days[0].getFullYear()}`;

  return (
    <div className="flex flex-col h-full select-none">
      {/* Navigation header */}
      <div className="flex items-center justify-between mb-4 px-1">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => onWeekChange(-1)} aria-label="Previous week">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => onWeekChange(1)} aria-label="Next week">
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="sm" onClick={onGoToToday} className="text-xs font-medium">
            <Calendar className="h-3.5 w-3.5 mr-1.5" />
            Today
          </Button>
        </div>
        <span className="text-sm font-semibold text-foreground">{weekRange}</span>
      </div>

      {/* Calendar grid — two-panel layout */}
      <div className="flex rounded-xl border border-border bg-card shadow-sm overflow-hidden">

        {/* LEFT: Time gutter */}
        <div className="w-[72px] flex-shrink-0 border-r border-border bg-card relative z-20">
          {/* Sticky placeholder matching day header height */}
          <div className="sticky top-0 bg-card border-b border-border z-20" style={{ height: 56 }} />
          {/* Time labels, absolutely positioned */}
          {!isLoading && (
            <div className="relative" style={{ height: HOURS.length * 56 }}>
              {[...HOURS, 17].map((hour, i) => (
                <div
                  key={hour}
                  className="absolute right-2 flex items-center justify-end"
                  style={{
                    top: i * 56,
                    transform: i === 0 ? "translateY(0%)" : i === HOURS.length ? "translateY(-100%)" : "translateY(-50%)",
                  }}
                >
                  <span className="text-[10px] font-medium text-muted-foreground bg-card px-0.5 whitespace-nowrap leading-none">
                    {formatHour(hour)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT: Scrollable day content */}
        <div className="flex-1 min-w-0 overflow-x-auto">
          {/* Sticky day headers */}
          <div
            className="grid sticky top-0 z-10 bg-card border-b border-border"
            style={{ gridTemplateColumns: "repeat(5, 1fr)", minWidth: 400, height: 56 }}
          >
            {days.map((day, i) => (
              <div
                key={i}
                className={cn(
                  "flex flex-col items-center justify-center border-r border-border last:border-r-0",
                  isToday(day) && "bg-blue-50/60"
                )}
              >
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{formatDayName(day)}</p>
                <p className={cn("text-sm font-semibold mt-0.5", isToday(day) ? "text-blue-600" : "text-foreground")}>
                  {formatDate(day)}
                </p>
              </div>
            ))}
          </div>

          {/* Hour rows */}
          {isLoading ? (
            <div className="flex items-center justify-center h-64">
              <div className="animate-spin rounded-full h-8 w-8 border-2 border-accent border-t-transparent" />
            </div>
          ) : (
            <>
              {HOURS.map((hour) => (
                <div
                  key={hour}
                  className="grid border-b border-border"
                  style={{ gridTemplateColumns: "repeat(5, 1fr)", minWidth: 400, height: 56 }}
                >
                  {days.map((day, dayIdx) => {
                    const dateStr = toDateStr(day);
                    const jayKey = `${dateStr}:${hour}:jayanti`;
                    const sadKey = `${dateStr}:${hour}:sadique`;
                    const jayInfo = slotMap.get(jayKey);
                    const sadInfo = slotMap.get(sadKey);
                    const jayBooked = jayInfo !== undefined;
                    const sadBooked = sadInfo !== undefined;
                    const jayBlocked = blockoutSet.has(`${dateStr}:jayanti`);
                    const sadBlocked = blockoutSet.has(`${dateStr}:sadique`);

                    const jayGroup = groupMap.get(jayKey);
                    const isJayGroupStart = isStartMap.get(jayKey) ?? false;
                    const jayGroupTotalHours = jayGroup ? jayGroup.totalHours : 1;

                    const sadGroup = groupMap.get(sadKey);
                    const isSadGroupStart = isStartMap.get(sadKey) ?? false;
                    const sadGroupTotalHours = sadGroup ? sadGroup.totalHours : 1;

                    const bothBooked = jayBooked && sadBooked;
                    const onlyJay = jayBooked && !sadBooked;
                    const onlySad = sadBooked && !jayBooked;

                    const jayCanBook = !jayBlocked && !jayBooked;
                    const sadCanBook = !sadBlocked && !sadBooked;
                    const anyCanBook = jayCanBook || sadCanBook;
                    const isHourSelected = selectedKeys.has(`${dateStr}:${hour}`);

                    const selectionColor =
                      highlightDrafter === "jayanti" ? "bg-blue-200/70" :
                      highlightDrafter === "sadique" ? "bg-emerald-200/70" :
                      "bg-slate-200/70";

                    return (
                      <div
                        key={dayIdx}
                        className={cn(
                          "h-full border-r border-border last:border-r-0 relative overflow-hidden",
                          isToday(day) && "bg-blue-50/20"
                        )}
                      >

                        {/* Visual layer */}
                        {bothBooked ? (
                          <div className="absolute inset-0 flex">
                            {/* Jay half visual — blue */}
                            <div className="flex-1 bg-blue-100 overflow-hidden">
                              {isJayGroupStart ? (
                                <div className="w-full h-full flex flex-col justify-start pt-0.5 px-0.5 overflow-hidden">
                                  <span className="text-[8px] font-bold text-blue-800 truncate leading-tight">{jayInfo!.userEmail.split("@")[0]}</span>
                                  <span className="text-[7px] text-blue-700 truncate leading-tight">{jayInfo!.projectName}</span>
                                  <span className="text-[7px] text-blue-600 truncate leading-tight">{jayInfo!.typeOfWork}{jayInfo!.typeOfWork && jayInfo!.stage ? " · " : ""}{jayInfo!.stage}</span>
                                  <span className="text-[7px] text-blue-500 leading-tight">{jayGroupTotalHours} hr{jayGroupTotalHours > 1 ? "s" : ""}</span>
                                </div>
                              ) : (
                                <div className="w-full h-full border-t border-blue-200/60" />
                              )}
                            </div>
                            {/* Divider */}
                            <div className="w-px bg-border/40 flex-shrink-0" />
                            {/* Sad half visual — emerald */}
                            <div className="flex-1 bg-emerald-100 overflow-hidden">
                              {isSadGroupStart ? (
                                <div className="w-full h-full flex flex-col justify-start pt-0.5 px-0.5 overflow-hidden">
                                  <span className="text-[8px] font-bold text-emerald-800 truncate leading-tight">{sadInfo!.userEmail.split("@")[0]}</span>
                                  <span className="text-[7px] text-emerald-700 truncate leading-tight">{sadInfo!.projectName}</span>
                                  <span className="text-[7px] text-emerald-600 truncate leading-tight">{sadInfo!.typeOfWork}{sadInfo!.typeOfWork && sadInfo!.stage ? " · " : ""}{sadInfo!.stage}</span>
                                  <span className="text-[7px] text-emerald-500 leading-tight">{sadGroupTotalHours} hr{sadGroupTotalHours > 1 ? "s" : ""}</span>
                                </div>
                              ) : (
                                <div className="w-full h-full border-t border-emerald-200/60" />
                              )}
                            </div>
                          </div>
                        ) : onlyJay ? (
                          <div className="absolute inset-0 bg-blue-100 overflow-hidden">
                            {isJayGroupStart ? (
                              <div className="w-full h-full flex flex-col justify-start pt-0.5 px-1 overflow-hidden">
                                <span className="text-[8px] font-bold text-blue-800 truncate leading-tight">{jayInfo!.userEmail.split("@")[0]}</span>
                                <span className="text-[7px] text-blue-700 truncate leading-tight">{jayInfo!.projectName}</span>
                                <span className="text-[7px] text-blue-600 truncate leading-tight">{jayInfo!.typeOfWork}{jayInfo!.typeOfWork && jayInfo!.stage ? " · " : ""}{jayInfo!.stage}</span>
                                <span className="text-[7px] text-blue-500 leading-tight">{jayGroupTotalHours} hr{jayGroupTotalHours > 1 ? "s" : ""}</span>
                              </div>
                            ) : (
                              <div className="w-full h-full border-t border-blue-200/60" />
                            )}
                          </div>
                        ) : onlySad ? (
                          <div className="absolute inset-0 bg-emerald-100 overflow-hidden">
                            {isSadGroupStart ? (
                              <div className="w-full h-full flex flex-col justify-start pt-0.5 px-1 overflow-hidden">
                                <span className="text-[8px] font-bold text-emerald-800 truncate leading-tight">{sadInfo!.userEmail.split("@")[0]}</span>
                                <span className="text-[7px] text-emerald-700 truncate leading-tight">{sadInfo!.projectName}</span>
                                <span className="text-[7px] text-emerald-600 truncate leading-tight">{sadInfo!.typeOfWork}{sadInfo!.typeOfWork && sadInfo!.stage ? " · " : ""}{sadInfo!.stage}</span>
                                <span className="text-[7px] text-emerald-500 leading-tight">{sadGroupTotalHours} hr{sadGroupTotalHours > 1 ? "s" : ""}</span>
                              </div>
                            ) : (
                              <div className="w-full h-full border-t border-emerald-200/60" />
                            )}
                          </div>
                        ) : null}

                        {/* OOO layer — only when at least one person is blocked */}
                        {(jayBlocked || sadBlocked) ? (
                          <div className="absolute inset-0 flex z-10 pointer-events-none">
                            <div className={cn("flex-1 flex items-center justify-center", jayBlocked ? "bg-gray-100" : "")}>
                              {jayBlocked ? <span className="text-[9px] font-semibold text-gray-400 uppercase tracking-wide">OOO</span> : null}
                            </div>
                            <div className={cn("flex-1 flex items-center justify-center", sadBlocked ? "bg-gray-100" : "")}>
                              {sadBlocked ? <span className="text-[9px] font-semibold text-gray-400 uppercase tracking-wide">OOO</span> : null}
                            </div>
                          </div>
                        ) : null}

                        {/* Single interaction blob — neutral hover, drafter-colored when selected */}
                        {anyCanBook ? (
                          <div
                            className={cn(
                              "absolute inset-0 z-20 transition-colors cursor-pointer",
                              isHourSelected ? selectionColor : "hover:bg-slate-100/80"
                            )}
                            onMouseDown={() => handleMouseDown(dateStr, hour)}
                            onMouseEnter={() => handleMouseEnter(dateStr, hour)}
                          />
                        ) : null}

                      </div>
                    );
                  })}
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 mt-4 px-1">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Legend:</p>
        <div className="flex items-center gap-1.5">
          <div className="w-8 h-4 rounded bg-blue-100 border border-blue-200" />
          <span className="text-xs text-muted-foreground">Jayanti booked</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-8 h-4 rounded bg-emerald-100 border border-emerald-200" />
          <span className="text-xs text-muted-foreground">Sadique booked</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-8 h-4 rounded overflow-hidden border border-border flex">
            <div className="flex-1 bg-blue-100" />
            <div className="w-px bg-border/40" />
            <div className="flex-1 bg-emerald-100" />
          </div>
          <span className="text-xs text-muted-foreground">Both booked</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-8 h-4 rounded bg-white border border-border" />
          <span className="text-xs text-muted-foreground">Available</span>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="w-8 h-4 rounded bg-gray-100 border border-gray-200 flex items-center justify-center">
            <span className="text-[8px] font-semibold text-gray-400 uppercase">OOO</span>
          </div>
          <span className="text-xs text-muted-foreground">Out of Office</span>
        </div>
        <p className="text-xs text-muted-foreground ml-2">Click or drag to select hours · Choose a drafter in the booking form</p>
      </div>
    </div>
  );
}
