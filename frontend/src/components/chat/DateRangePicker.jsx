import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  addISTDays,
  combine,
  formatISTDate,
  formatTime12Label,
  getISTToday,
  to24Hour,
} from "../../utilis/istTime";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

const DEFAULT_TIME = {
  fromH: "12",
  fromM: "00",
  fromAmPm: "AM",
  toH: "11",
  toM: "59",
  toAmPm: "PM",
};

export function DateRangePicker({
  open,
  anchorRef,
  initialRange = null,
  onApply,
  onClear,
  onClose,
}) {
  const popRef = useRef(null);
  const todayIST = getISTToday();
  const [todayY, todayM] = todayIST.split("-").map(Number);

  const [viewYear, setViewYear] = useState(todayY);
  const [viewMonth, setViewMonth] = useState(todayM - 1); // 0-indexed
  const [startDate, setStartDate] = useState(initialRange?.startDate || "");
  const [endDate, setEndDate] = useState(initialRange?.endDate || "");
  const [timeState, setTimeState] = useState(DEFAULT_TIME);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setStartDate(initialRange?.startDate || "");
    setEndDate(initialRange?.endDate || "");
    setTimeState(initialRange?.timeState || DEFAULT_TIME);
    setError("");
    const refDate = initialRange?.startDate || todayIST;
    const [ry, rm] = refDate.split("-").map(Number);
    if (ry && rm) {
      setViewYear(ry);
      setViewMonth(rm - 1);
    }
  }, [open, initialRange, todayIST]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e) => {
      if (
        popRef.current?.contains(e.target) ||
        anchorRef?.current?.contains(e.target)
      ) {
        return;
      }
      onClose?.();
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose?.();
      }
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, anchorRef, onClose]);

  const calendarDays = useMemo(() => {
    const firstDow = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const cells = [];
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(viewMonth + 1).padStart(2, "0");
      const dd = String(d).padStart(2, "0");
      cells.push(`${viewYear}-${mm}-${dd}`);
    }
    return cells;
  }, [viewYear, viewMonth]);

  if (!open) return null;

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewYear === todayY && viewMonth >= todayM - 1) return;
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleDayClick = (dayStr) => {
    if (!dayStr || dayStr > todayIST) return;
    setError("");
    if (!startDate || (startDate && endDate)) {
      setStartDate(dayStr);
      setEndDate("");
    } else if (dayStr < startDate) {
      setEndDate(startDate);
      setStartDate(dayStr);
    } else {
      setEndDate(dayStr);
    }
  };

  const applyQuick = (daysBack) => {
    setError("");
    const end = daysBack === 1 ? addISTDays(todayIST, -1) : todayIST;
    const start =
      daysBack === 0
        ? todayIST
        : daysBack === 1
        ? end
        : addISTDays(todayIST, -(daysBack - 1));
    setStartDate(start);
    setEndDate(end);
    const [sy, sm] = start.split("-").map(Number);
    setViewYear(sy);
    setViewMonth(sm - 1);
  };

  const handleApply = () => {
    const effStart = startDate || todayIST;
    const effEnd = endDate || effStart;
    const from24 = to24Hour(timeState.fromH, timeState.fromM, timeState.fromAmPm);
    const to24 = to24Hour(timeState.toH, timeState.toM, timeState.toAmPm);
    const dateFrom = combine(effStart, from24, false);
    const dateTo = combine(effEnd, to24, true);

    if (new Date(dateFrom).getTime() > new Date(dateTo).getTime()) {
      setError("From time must be before To time");
      return;
    }

    const startLabel = formatISTDate(effStart, false);
    const endLabel = formatISTDate(effEnd, false);
    const datePart =
      effStart === effEnd ? startLabel : `${startLabel} – ${endLabel}`;
    const timePart = `${formatTime12Label(
      timeState.fromH,
      timeState.fromM,
      timeState.fromAmPm
    )} – ${formatTime12Label(timeState.toH, timeState.toM, timeState.toAmPm)}`;

    onApply?.({
      startDate: effStart,
      endDate: effEnd,
      timeState,
      dateFrom,
      dateTo,
      label: `${datePart}, ${timePart} IST`,
    });
    onClose?.();
  };

  const years = [];
  for (let y = todayY; y >= todayY - 5; y--) years.push(y);

  return (
    <div
      ref={popRef}
      role="dialog"
      aria-label="Filter by date and time (IST)"
      className="fixed sm:absolute right-2 sm:right-0 top-16 sm:top-full sm:mt-1.5 z-50 w-[310px] rounded-xl border border-rq-line bg-rq-panel p-3 shadow-2xl rq-fade-in"
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-rq-line">
        <span className="text-xs font-semibold text-rq-text">
          Filter by Date & Time (IST)
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close calendar"
          className="rounded p-1 text-rq-muted hover:text-rq-text hover:bg-rq-hover"
        >
          <X size={14} />
        </button>
      </div>

      <div className="mt-2 flex flex-wrap gap-1">
        {[
          { label: "Today", days: 0 },
          { label: "Yesterday", days: 1 },
          { label: "Last 7 days", days: 7 },
          { label: "Last 30 days", days: 30 },
        ].map((q) => (
          <button
            key={q.label}
            type="button"
            onClick={() => applyQuick(q.days)}
            className="rounded-full border border-rq-line bg-rq-elevated px-2 py-0.5 text-[11px] font-medium text-rq-text hover:bg-rq-hover transition"
          >
            {q.label}
          </button>
        ))}
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={prevMonth}
          aria-label="Previous month"
          className="h-7 w-7 rounded-lg flex items-center justify-center text-rq-muted hover:text-rq-text hover:bg-rq-hover"
        >
          <ChevronLeft size={15} />
        </button>
        <div className="flex items-center gap-1">
          <select
            value={viewMonth}
            onChange={(e) => setViewMonth(Number(e.target.value))}
            aria-label="Select month"
            className="h-7 rounded border border-rq-line bg-rq-elevated px-1.5 text-xs text-rq-text"
          >
            {MONTHS.map((m, idx) => (
              <option key={m} value={idx}>
                {m.slice(0, 3)}
              </option>
            ))}
          </select>
          <select
            value={viewYear}
            onChange={(e) => setViewYear(Number(e.target.value))}
            aria-label="Select year"
            className="h-7 rounded border border-rq-line bg-rq-elevated px-1.5 text-xs text-rq-text"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={nextMonth}
          disabled={viewYear === todayY && viewMonth >= todayM - 1}
          aria-label="Next month"
          className="h-7 w-7 rounded-lg flex items-center justify-center text-rq-muted hover:text-rq-text hover:bg-rq-hover disabled:opacity-35"
        >
          <ChevronRight size={15} />
        </button>
      </div>

      <div className="mt-2 grid grid-cols-7 gap-0.5 text-center text-[10px] font-semibold text-rq-muted">
        {WEEKDAYS.map((w) => (
          <div key={w} className="py-1">
            {w}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
        {calendarDays.map((dayStr, idx) => {
          if (!dayStr) return <div key={`e-${idx}`} />;
          const isFuture = dayStr > todayIST;
          const isToday = dayStr === todayIST;
          const isStart = dayStr === startDate;
          const isEnd = dayStr === (endDate || startDate);
          const inRange =
            startDate &&
            endDate &&
            dayStr >= startDate &&
            dayStr <= endDate;

          return (
            <button
              key={dayStr}
              type="button"
              disabled={isFuture}
              onClick={() => handleDayClick(dayStr)}
              className={`h-7 rounded-md text-xs transition ${
                isStart || isEnd
                  ? "bg-rq-accent text-white font-semibold"
                  : inRange
                  ? "bg-rq-accent-soft text-rq-accent font-medium"
                  : isToday
                  ? "border border-rq-accent text-rq-accent font-semibold"
                  : isFuture
                  ? "text-rq-faint opacity-40 cursor-not-allowed"
                  : "text-rq-text hover:bg-rq-hover"
              }`}
            >
              {Number(dayStr.slice(-2))}
            </button>
          );
        })}
      </div>

      <div className="mt-2.5 pt-2 border-t border-rq-line space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-rq-muted">
            Time range
          </span>
          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rq-accent-soft text-rq-accent">
            IST
          </span>
        </div>

        {[
          { key: "from", label: "From", h: "fromH", m: "fromM", ap: "fromAmPm" },
          { key: "to", label: "To", h: "toH", m: "toM", ap: "toAmPm" },
        ].map((row) => (
          <div key={row.key} className="flex items-center gap-1.5 text-xs">
            <span className="w-8 text-[11px] text-rq-muted">{row.label}</span>
            <input
              type="number"
              min={1}
              max={12}
              value={timeState[row.h]}
              onChange={(e) =>
                setTimeState((s) => ({ ...s, [row.h]: e.target.value }))
              }
              aria-label={`${row.label} hour`}
              className="w-12 h-7 rounded border border-rq-line bg-rq-elevated px-1.5 text-center text-xs text-rq-text"
            />
            <span className="text-rq-muted">:</span>
            <input
              type="number"
              min={0}
              max={59}
              value={timeState[row.m]}
              onChange={(e) =>
                setTimeState((s) => ({ ...s, [row.m]: e.target.value }))
              }
              aria-label={`${row.label} minute`}
              className="w-12 h-7 rounded border border-rq-line bg-rq-elevated px-1.5 text-center text-xs text-rq-text"
            />
            <select
              value={timeState[row.ap]}
              onChange={(e) =>
                setTimeState((s) => ({ ...s, [row.ap]: e.target.value }))
              }
              aria-label={`${row.label} AM or PM`}
              className="h-7 rounded border border-rq-line bg-rq-elevated px-1.5 text-xs text-rq-text"
            >
              <option value="AM">AM</option>
              <option value="PM">PM</option>
            </select>
          </div>
        ))}
      </div>

      {error && <p className="mt-1.5 text-[11px] text-red-500">{error}</p>}

      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            setStartDate("");
            setEndDate("");
            setTimeState(DEFAULT_TIME);
            setError("");
            onClear?.();
            onClose?.();
          }}
          className="rounded-lg border border-rq-line bg-rq-elevated px-3 py-1.5 text-xs font-medium text-rq-text hover:bg-rq-hover"
        >
          Clear
        </button>
        <button
          type="button"
          onClick={handleApply}
          className="rounded-lg bg-rq-accent px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90"
        >
          Apply
        </button>
      </div>
    </div>
  );
}

export default DateRangePicker;
