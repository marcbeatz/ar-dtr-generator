import Link from "next/link";

export default function HomePage() {
  return (
    <main>
      <section className="hero">
        <h1>Ang form na kabisado mo na, pero tinatamad ka pa ring sagutan.</h1>
        <p>
          Gumawa ng Daily Time Record gamit lang ang pangalan at cutoff, o simulan sa luma mong form.
          Ang Accomplishment Report, buo pa rin ang letterhead at pantay-pantay ang bullets, kahit hindi mo na maalala kung ano talaga ginawa mo nitong kinsenas.
        </p>
      </section>
      <section className="choices">
        <Link className="choice" href="/dtr">
          <strong>Daily Time Record</strong>
          <span>Ilagay ang pangalan at mga araw. Kusang mapupuno ang weekdays, parang may kakampi ka sa HR. Optional ang naka-print na form.</span>
        </Link>
        <Link className="choice" href="/ar">
          <strong>Accomplishment Report</strong>
          <span>Nandiyan na ang letterhead at pangalan mo. I-paste ang notes, lalabas na naka-bullet, may puwang pa para sa screenshots na pruweba na nagtrabaho ka talaga.</span>
        </Link>
      </section>
    </main>
  );
}
