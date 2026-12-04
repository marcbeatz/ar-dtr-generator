export type ReportBullet = { id: string; text: string; children: string[]; images: string[] };

export type ReportSection = { heading: string; images: string[]; bullets: ReportBullet[] };

export type Report = { intro: string; sections: ReportSection[] };
