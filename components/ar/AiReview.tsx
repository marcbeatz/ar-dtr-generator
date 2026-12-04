"use client";

type Lines = { text: string; children: string[] };
export type ReviewBullet = { before?: Lines; after: Lines };
export type ReviewSection = { heading: string; bullets: ReviewBullet[] };

function Wording({ label, lines, changed }: { label: string; lines: Lines; changed?: boolean }) {
  return (
    <div className={changed ? "ai-wording is-new" : "ai-wording"}>
      <span className="ai-label">{label}</span>
      <div>
        <p>{lines.text}</p>
        {lines.children.length ? (
          <ul>
            {lines.children.map((child, index) => (
              <li key={index}>{child}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

/** What the AI wrote, next to what was there before when there was something. */
export function AiReview({ sections }: { sections: ReviewSection[] }) {
  return (
    <div className="ai-review">
      {sections.map((section, sectionIndex) => (
        <section key={sectionIndex}>
          {section.heading ? <h3>{section.heading}</h3> : null}
          <ul className="ai-bullets">
            {section.bullets.map((bullet, bulletIndex) => (
              <li key={bulletIndex}>
                {bullet.before ? <Wording label="Dati" lines={bullet.before} /> : null}
                <Wording label={bullet.before ? "Bago" : "Draft"} lines={bullet.after} changed={Boolean(bullet.before)} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
