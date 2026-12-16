"use client";

import { useEffect, useMemo, useState } from "react";
import { CustomRowsForm } from "./CustomRowsForm";
import { DateRangeField, type DateRange } from "./DateRangeField";
import { applyRows, blankFormDays, fillDays, releaseKept } from "@/lib/dtr/fill";
import { ABSENT_HOURS, TIME_FIELDS, absentDays, printedKey, type CustomRow, type DayRow, type Period, type PrintedTimes, type TimeField } from "@/lib/dtr/types";
import { downloadIssues } from "@/lib/dtr/validate";
import { currentHalfMonth, daysInMonth, periodFromParts } from "@/lib/period";

type Payload = {
  name: string;
  period: Period;
  recognized: DayRow[];
  days: DayRow[];
  rows: CustomRow[];
};

const DEFAULT_HEAD_OFFICER = "SIMON, AHMED GENESIS F.";
const HEAD_OFFICER_KEY = "dtr.headOfficer";
const BLANK_TIMES: Record<TimeField, string> = { amIn: "", amOut: "", pmIn: "", pmOut: "" };
const TIME_LABELS: Record<TimeField, string> = {
  amIn: "A.M. dating",
  amOut: "A.M. alis",
  pmIn: "P.M. dating",
  pmOut: "P.M. alis",
};

function blankDraft(period: Period): Payload {
  return { name: "", period, recognized: [], days: fillDays([], period), rows: [] };
}

export function DtrStudio() {
  const [data, setData] = useState<Payload>(() => blankDraft(currentHalfMonth(new Date())));
  const [file, setFile] = useState<File | null>(null);
  const [printed, setPrinted] = useState<PrintedTimes>({});
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [headOfficer, setHeadOfficer] = useState(DEFAULT_HEAD_OFFICER);

  useEffect(() => {
    const saved = window.localStorage.getItem(HEAD_OFFICER_KEY);
    if (saved != null) setHeadOfficer(saved);
  }, []);

  function updateHeadOfficer(value: string) {
    setHeadOfficer(value);
    window.localStorage.setItem(HEAD_OFFICER_KEY, value);
  }

  const issues = useMemo(() => downloadIssues(data.name, data.period), [data.name, data.period]);
  const blocked = issues[0]?.message ?? "";

  async function onFile(next: File) {
    setReading(true);
    setError("");
    const body = new FormData();
    body.set("file", next);
    try {
      const response = await fetch("/api/dtr/parse", { method: "POST", body });
      const json = await response.json();
      if (!response.ok) {
        setError(json.error ?? "Hindi ko mabasa ang file na 'yan. Mas malabo pa sa label ng relasyon niyo.");
        return;
      }
      setFile(next);
      setPrinted(json.printed ?? {});
      setData({ name: json.name, period: json.period, recognized: json.recognized, days: json.days, rows: [] });
    } catch {
      setError("Hindi ko mabasa ang file na 'yan. Mas malabo pa sa label ng relasyon niyo.");
    } finally {
      setReading(false);
    }
  }

  /** Without an upload the PDF is a new form, so the month decides whether there is a day 31. */
  function fill(period: Period) {
    return fillDays(data.recognized, period, file ? undefined : blankFormDays(period));
  }

  function removeFile() {
    const released = releaseKept(data.recognized, data.days, data.period);
    const shown = new Set(data.days.map((day) => day.day));
    const labeled = applyRows(released.days, released.days, data.period, [], data.rows);
    setFile(null);
    setPrinted({});
    setData({ ...data, recognized: released.recognized, days: released.days.map((day, index) => (shown.has(day.day) ? day : labeled[index])) });
  }

  function updatePeriod(next: DateRange) {
    if (
      next.month === data.period.month &&
      next.year === data.period.year &&
      next.startDay === data.period.startDay &&
      next.endDay === data.period.endDay
    ) {
      return;
    }
    const period = periodFromParts(next.month, next.year, next.startDay, next.endDay);
    const base = keepMarks(fill(period));
    setData({ ...data, period, days: applyRows(base, base, period, [], data.rows) });
  }

  function updateRows(rows: CustomRow[]) {
    const base = keepMarks(fill(data.period));
    setData({ ...data, rows, days: applyRows(data.days, base, data.period, data.rows, rows) });
  }

  /** Carries the WFH and absent marks over to freshly filled days. */
  function keepMarks(next: DayRow[]) {
    const current = new Map(data.days.map((day) => [day.day, day]));
    return next.map((day) => {
      const previous = current.get(day.day);
      if (!previous) return day;
      const absent = previous.absent && !day.label;
      return absent ? { ...day, ...BLANK_TIMES, wfh: previous.wfh, absent } : { ...day, wfh: previous.wfh, absent: false };
    });
  }

  function updateAbsent(day: number, absent: boolean) {
    const filled = fill(data.period).find((row) => row.day === day);
    setData({
      ...data,
      days: data.days.map((row) => {
        if (row.day !== day) return row;
        if (absent) return { ...row, ...BLANK_TIMES, absent };
        const times = filled && !filled.label ? Object.fromEntries(TIME_FIELDS.map((field) => [field, filled[field]])) : {};
        return { ...row, ...times, absent };
      }),
    });
  }

  function updateDay(day: number, field: TimeField | "label", value: string) {
    setData({
      ...data,
      days: data.days.map((row) => (row.day === day ? { ...row, [field]: value } : row)),
    });
  }

  const undertimeHours = absentDays(data.days, data.period) * ABSENT_HOURS;
  const recognized = useMemo(() => new Map(data.recognized.map((day) => [day.day, day])), [data.recognized]);
  const unread = data.days.some((day) => !day.label && !day.absent && day.day >= data.period.startDay && day.day <= data.period.endDay && day.keep.some((field) => !day[field]));
  const imported = data.recognized.some((day) => day.label || day.keep.length || TIME_FIELDS.some((field) => day[field]));

  async function download() {
    if (blocked || busy) return;
    setBusy(true);
    setError("");
    const body = new FormData();
    if (file) body.set("file", file);
    body.set("payload", JSON.stringify({ ...data, name: data.name.trim(), headOfficer }));
    const response = await fetch("/api/dtr/pdf", { method: "POST", body });
    setBusy(false);
    if (!response.ok) {
      const json = await response.json().catch(() => ({}));
      setError(json.error ?? "Ayaw mabuo ng PDF. Subukan ulit, baka nagtatampo lang.");
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const header = response.headers.get("Content-Disposition") ?? "";
    const match = header.match(/filename\*=UTF-8''([^;]+)/);
    link.href = url;
    link.download = match ? decodeURIComponent(match[1]) : "DTR.pdf";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="studio">
      <h1 className="page-title">Daily Time Record</h1>
      <p className="lede">Ilagay ang pangalan at ang mga araw na sakop. Puwedeng bagong form ang PDF, o 'yung file na in-upload mo mismo.</p>

      <div className="upload-line">
        <label className="ghost file-btn">
          {reading ? "Binabasa…" : file ? "Palitan ang file" : "Mag-upload ng DTR"}
          <input
            type="file"
            accept="application/pdf,image/*"
            disabled={reading || busy}
            onChange={(event) => {
              const next = event.target.files?.[0];
              event.target.value = "";
              if (next) onFile(next);
            }}
          />
        </label>
        {file ? <span className="file-name">{file.name}</span> : <p>Optional. Pupunuin ng PDF o litrato ang pangalan, ang cutoff, at mga oras na naka-print na.</p>}
        {file ? (
          <button className="ghost" type="button" onClick={removeFile}>
            Alisin ang file
          </button>
        ) : null}
      </div>

      {error ? <p className="error">{error}</p> : null}

      <div className="sheet">
        <div className="section record-grid">
          <div>
            <h2>Talaan</h2>
            <label className="field">
              <span className="req">Pangalan</span>
              <input autoFocus autoComplete="name" value={data.name} onChange={(event) => setData({ ...data, name: event.target.value })} />
            </label>
            <DateRangeField
              className="period-range"
              label="Cutoff"
              required
              navigateMonths
              year={data.period.year}
              month={data.period.month}
              startDay={data.period.startDay}
              endDay={data.period.endDay}
              onChange={updatePeriod}
            />
          </div>

          <div>
            <h2>Head officer (ang pipirma, sana agad)</h2>
            <div className="officer">
              <label className="field">
                <span>Pangalang ipi-print</span>
                <input value={headOfficer} placeholder={DEFAULT_HEAD_OFFICER} onChange={(event) => updateHeadOfficer(event.target.value)} />
              </label>
              <button className="ghost" type="button" disabled={headOfficer === DEFAULT_HEAD_OFFICER} onClick={() => updateHeadOfficer(DEFAULT_HEAD_OFFICER)}>
                Ibalik
              </button>
            </div>
            <p className="hint">Naka-print sa dalawang kopya, sa ibabaw ng linya ng pirma.</p>
          </div>
        </div>

        <div className="section">
          <CustomRowsForm key={`${data.period.month}-${data.period.startDay}`} period={data.period} rows={data.rows} onChange={updateRows} />
        </div>

        <div className="section">
          <h2>Oras araw-araw</h2>
          <p className="note">Dumarating ka sa pagitan ng 6:00 at 8:00 a.m., at bawat weekday ay may walong oras man lang. Sipag mo naman. Puwede mong i-edit ang kahit anong bukas na cell. Optional ang WFH at ipi-print ito sa tabi ng araw na 'yon sa dalawang kopya. Kapag minarkahang absent, mabubura ang oras at may walong oras na undertime (paalam, sweldo). Kapag nag-upload, naka-check na ito sa mga araw na may marka na.</p>
          {unread ? (
            <p className="note">May oras na hindi ko mabasa nang sigurado, kaya larawan mula sa upload mo ang nakalagay. Ganyan din ang lalabas sa PDF. Mag-type ng oras kung gusto mong palitan.</p>
          ) : null}
          <div className="grid-wrap">
            <table className="times">
              <thead>
                <tr>
                  <th>Araw</th>
                  <th>A.M. dating</th>
                  <th>A.M. alis</th>
                  <th>P.M. dating</th>
                  <th>P.M. alis</th>
                  <th>Absent</th>
                  <th>Undertime (oras)</th>
                  <th>WFH</th>
                </tr>
              </thead>
              <tbody>
                {data.days.map((day) => {
                  const original = recognized.get(day.day);
                  const outside = day.day < data.period.startDay || day.day > data.period.endDay;
                  const added = imported && !outside && TIME_FIELDS.some((field) => !original?.[field] && day[field] && !original?.keep.includes(field));
                  return (
                    <tr key={day.day} className={outside ? "outside" : added || (imported && day.label && !original?.label) ? "proposed" : ""}>
                      <td className="day-cell">
                        <span className="day-word">Araw</span>
                        {day.day}
                      </td>
                      {day.label ? (
                        <td className="span-cell" colSpan={4} data-label="Label">
                          <input aria-label={`Araw ${day.day} label`} value={day.label} disabled={outside} onChange={(event) => updateDay(day.day, "label", event.target.value)} />
                        </td>
                      ) : (
                        TIME_FIELDS.map((field) => {
                          const picture = !day.absent && !day[field] && original?.keep.includes(field) ? printed[printedKey(day.day, field)] : undefined;
                          return (
                            <td key={field} data-label={TIME_LABELS[field]}>
                              <input
                                className={picture ? "printed-time" : undefined}
                                style={picture ? { backgroundImage: `url("${picture}")` } : undefined}
                                aria-label={`Araw ${day.day} ${TIME_LABELS[field]}${picture ? " (hindi nabasa, mananatili ang naka-print)" : ""}`}
                                value={day[field]}
                                disabled={outside || day.absent}
                                placeholder={day.absent ? "absent" : ""}
                                onChange={(event) => updateDay(day.day, field, event.target.value)}
                              />
                            </td>
                          );
                        })
                      )}
                      <td className="check-cell" data-label="Absent">
                        <input
                          type="checkbox"
                          aria-label={`Araw ${day.day} absent`}
                          checked={day.absent}
                          disabled={outside || Boolean(day.label)}
                          onChange={(event) => updateAbsent(day.day, event.target.checked)}
                        />
                      </td>
                      <td className="undertime-cell" data-label="Undertime (oras)">
                        {day.absent && !day.label && !outside ? ABSENT_HOURS : ""}
                      </td>
                      <td className="check-cell" data-label="WFH (sa bahay lang)">
                        <input
                          type="checkbox"
                          aria-label={`Araw ${day.day} WFH`}
                          checked={day.wfh}
                          onChange={(event) =>
                            setData({
                              ...data,
                              days: data.days.map((row) => (row.day === day.day ? { ...row, wfh: event.target.checked } : row)),
                            })
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="total-row">
                  <td colSpan={6}>Kabuuang undertime</td>
                  <td className="undertime-cell" data-label="Kabuuang undertime (oras)">{undertimeHours}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        <div className="download-bar">
          <button className={busy ? "primary is-busy" : "primary"} type="button" disabled={Boolean(blocked) || busy || reading} onClick={download}>
            {busy ? "Inihahanda ang PDF…" : "I-download ang PDF"}
          </button>
          <p id="dtr-issue" className="note">
            {blocked || (file ? "Pupunuin at ida-download ang page na in-upload mo." : "Gagawa ng bagong form, magkapareho ang laman ng dalawang kopya. Parang kambal.")}
          </p>
        </div>
      </div>
    </main>
  );
}
