const IST_TIMEZONE = "Asia/Kolkata";

const istPartsFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: IST_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const istDateFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TIMEZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

const istShortDateFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: IST_TIMEZONE,
  day: "numeric",
  month: "short",
});

const istTimeFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: IST_TIMEZONE,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

export function getISTToday() {
  return istPartsFmt.format(new Date());
}

export function getISTDateKey(dateInput) {
  if (!dateInput) return "";
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  return istPartsFmt.format(d);
}

export function addISTDays(yyyyMmDd, deltaDays) {
  const [y, m, d] = String(yyyyMmDd || "").split("-").map(Number);
  if (!y || !m || !d) return getISTToday();
  const utcMs = Date.UTC(y, m - 1, d + deltaDays);
  const dt = new Date(utcMs);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function istDayStartISO(yyyyMmDd) {
  return `${yyyyMmDd}T00:00:00+05:30`;
}

export function istDayEndISO(yyyyMmDd) {
  return `${yyyyMmDd}T23:59:59+05:30`;
}

export function combine(yyyyMmDd, hhMm, endOfMinute = false) {
  const sec = endOfMinute ? "59" : "00";
  return `${yyyyMmDd}T${hhMm}:${sec}+05:30`;
}

export function to24Hour(hour12, minute, ampm) {
  let h = Number(hour12) || 12;
  const m = Math.max(0, Math.min(59, Number(minute) || 0));
  if (h < 1 || h > 12) h = 12;
  if (ampm === "AM") {
    h = h === 12 ? 0 : h;
  } else {
    h = h === 12 ? 12 : h + 12;
  }
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatTime12Label(hour12, minute, ampm) {
  const h = Number(hour12) || 12;
  const m = String(Math.max(0, Math.min(59, Number(minute) || 0))).padStart(2, "0");
  return `${h}:${m} ${ampm}`;
}

export function formatISTDate(dateInput, includeYear = true) {
  if (!dateInput) return "";
  const d =
    typeof dateInput === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)
      ? new Date(`${dateInput}T12:00:00+05:30`)
      : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  return includeYear ? istDateFmt.format(d) : istShortDateFmt.format(d);
}

export function formatISTTime(dateInput) {
  if (!dateInput) return "";
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  return istTimeFmt.format(d);
}

export function formatISTDateTime(dateInput) {
  const datePart = formatISTDate(dateInput, false);
  const timePart = formatISTTime(dateInput);
  if (!datePart && !timePart) return "";
  return `${datePart}, ${timePart} IST`;
}
