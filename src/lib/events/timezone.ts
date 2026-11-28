export function isValidIanaTimeZone(timeZone: string): boolean {
  if (!timeZone || typeof timeZone !== "string") {
    return false;
  }
  try {
    new Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function getTzOffsetMs(utcTimestamp: number, timeZone: string): number {
  const date = new Date(utcTimestamp);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== "literal") {
      map[p.type] = parseInt(p.value, 10);
    }
  }
  const asUtc = Date.UTC(map.year, map.month - 1, map.day, map.hour, map.minute, map.second);
  return asUtc - utcTimestamp;
}

export function getTzOffsetString(dateInput: Date | number, timeZone: string): string {
  const ts = typeof dateInput === "number" ? dateInput : dateInput.getTime();
  const offsetMs = getTzOffsetMs(ts, timeZone);
  const totalMinutes = Math.round(offsetMs / (60 * 1000));
  const sign = totalMinutes >= 0 ? "+" : "-";
  const absMinutes = Math.abs(totalMinutes);
  const hours = Math.floor(absMinutes / 60);
  const mins = absMinutes % 60;
  return `${sign}${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

export function parseEventDateTime(input: string | Date, timeZone: string): Date {
  if (!isValidIanaTimeZone(timeZone)) {
    throw new Error(`Invalid IANA timezone: "${timeZone}"`);
  }

  if (input instanceof Date) {
    if (isNaN(input.getTime())) {
      throw new Error("Invalid date object");
    }
    return input;
  }

  const str = input.trim();
  const hasExplicitOffset = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(str);
  if (hasExplicitOffset) {
    const d = new Date(str);
    if (isNaN(d.getTime())) {
      throw new Error(`Invalid ISO date string: "${str}"`);
    }
    return d;
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(str);
  if (!match) {
    const fallback = new Date(str);
    if (isNaN(fallback.getTime())) {
      throw new Error(`Invalid date format: "${str}"`);
    }
    return fallback;
  }

  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  const hour = parseInt(match[4], 10);
  const minute = parseInt(match[5], 10);
  const second = match[6] ? parseInt(match[6], 10) : 0;
  const millisecond = match[7] ? parseInt(match[7].padEnd(3, "0").slice(0, 3), 10) : 0;

  const naiveUtc = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);

  const testTimestamps = [
    naiveUtc,
    naiveUtc - 12 * 3600 * 1000,
    naiveUtc + 12 * 3600 * 1000,
    naiveUtc - 24 * 3600 * 1000,
    naiveUtc + 24 * 3600 * 1000
  ];

  const offsets = Array.from(new Set(testTimestamps.map(t => getTzOffsetMs(t, timeZone))));
  const candidateUts = Array.from(new Set(offsets.map(offset => naiveUtc - offset)));

  const validCandidates: number[] = [];

  for (const cand of candidateUts) {
    const candDate = new Date(cand);
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    });
    const parts = formatter.formatToParts(candDate);
    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== "literal") {
        map[p.type] = parseInt(p.value, 10);
      }
    }
    if (
      map.year === year &&
      map.month === month &&
      map.day === day &&
      map.hour === hour &&
      map.minute === minute &&
      map.second === second
    ) {
      validCandidates.push(cand);
    }
  }

  if (validCandidates.length === 0) {
    throw new Error(
      `Invalid local time: "${str}" does not exist in timezone "${timeZone}" due to daylight saving transition gap.`
    );
  }

  if (validCandidates.length > 1) {
    throw new Error(
      `Ambiguous local time: "${str}" occurs twice in timezone "${timeZone}" due to daylight saving transition. Provide an explicit offset (e.g. +HH:MM or -HH:MM) to resolve ambiguity.`
    );
  }

  return new Date(validCandidates[0]);
}

export function formatEventDate(
  dateInput: Date | string,
  timeZone: string,
  locale = "en-US"
): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric"
  }).format(date);
}

export function formatEventTime(
  dateInput: Date | string,
  timeZone: string,
  locale = "en-US"
): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short"
  }).format(date);
}

export function formatEventDateTime(
  dateInput: Date | string,
  timeZone: string,
  locale = "en-US"
): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short"
  }).format(date);
}

export function formatEventTimeRange(
  startInput: Date | string,
  endInput: Date | string,
  timeZone: string,
  locale = "en-US"
): string {
  const start = typeof startInput === "string" ? new Date(startInput) : startInput;
  const end = typeof endInput === "string" ? new Date(endInput) : endInput;

  const startDateStr = formatEventDate(start, timeZone, locale);
  const endDateStr = formatEventDate(end, timeZone, locale);
  const startTimeStr = formatEventTime(start, timeZone, locale);
  const endTimeStr = formatEventTime(end, timeZone, locale);

  if (startDateStr === endDateStr) {
    return `${startDateStr}, ${startTimeStr} – ${endTimeStr}`;
  }
  return `${startDateStr} ${startTimeStr} – ${endDateStr} ${endTimeStr}`;
}

