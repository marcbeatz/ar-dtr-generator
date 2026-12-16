export type TimeField = "amIn" | "amOut" | "pmIn" | "pmOut";

export type DayRow = {
  day: number;
  label: string;
  amIn: string;
  amOut: string;
  pmIn: string;
  pmOut: string;
  /** Printed cells the reader could see but not transcribe. */
  keep: TimeField[];
  /** Work-from-home mark printed to the right of this day. */
  wfh: boolean;
  /** Absent: no times, eight hours of undertime. */
  absent: boolean;
};

export type Period = {
  label: string;
  month: number;
  year: number;
  startDay: number;
  endDay: number;
};

/** Pictures of the printed times that could not be read, as data URLs by `printedKey`. */
export type PrintedTimes = Record<string, string>;

export function printedKey(day: number, field: TimeField) {
  return `${day}-${field}`;
}

/** A label the user places across one or more days, such as a holiday. */
export type CustomRow = {
  from: number;
  to: number;
  label: string;
};

export const TIME_FIELDS: TimeField[] = ["amIn", "amOut", "pmIn", "pmOut"];

export function emptyDay(day: number): DayRow {
  return { day, label: "", amIn: "", amOut: "", pmIn: "", pmOut: "", keep: [], wfh: false, absent: false };
}

export const ABSENT_HOURS = 8;

/** Days in the period marked absent, counting only open (unlabeled) rows. */
export function absentDays(days: DayRow[], period: Period): number {
  return days.filter((day) => day.absent && !day.label && day.day >= period.startDay && day.day <= period.endDay).length;
}
