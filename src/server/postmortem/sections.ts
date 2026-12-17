/** Text sections written by people, as keys of postmortems.content. Safe to import in client code. */
export const SECTION_KEYS = [
  "summary", "impactUsers", "impactRevenue", "timelineNotes", "rootCause", "contributingFactors",
  "wentWell", "wentWrong", "actionNotes", "lessonsLearned",
] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];
export type Content = Partial<Record<SectionKey, string>>;

export type Field = { key: SectionKey; label: string; prompt: string };
export type Section = { id: string; title: string; fields: Field[]; auto?: "duration" | "timeline" | "actions" };
/** The nine sections in order. `auto` names what the system fills in above the text. */
export const SECTIONS: Section[] = [
  { id: "summary", title: "Summary", fields: [{ key: "summary", label: "Summary", prompt: "What happened, who was affected and how was it fixed? Two or three sentences." }] },
  {
    id: "impact", title: "Impact", auto: "duration",
    fields: [
      { key: "impactUsers", label: "Users affected", prompt: "How many users, and what could they not do?" },
      { key: "impactRevenue", label: "Revenue affected", prompt: "Estimated revenue, refunds or SLA credits. Write “none” if there was none." },
    ],
  },
  { id: "timeline", title: "Timeline", auto: "timeline", fields: [{ key: "timelineNotes", label: "Commentary", prompt: "Optional: add context that the events do not show." }] },
  { id: "rootCause", title: "Root cause", fields: [{ key: "rootCause", label: "Root cause", prompt: "What in the system allowed this to happen?" }] },
  { id: "contributingFactors", title: "Contributing factors", fields: [{ key: "contributingFactors", label: "Contributing factors", prompt: "What made it more likely, or made it worse?" }] },
  { id: "wentWell", title: "What went well", fields: [{ key: "wentWell", label: "What went well", prompt: "What helped us detect, respond or recover?" }] },
  { id: "wentWrong", title: "What went wrong", fields: [{ key: "wentWrong", label: "What went wrong", prompt: "What slowed us down? Describe conditions, not people." }] },
  { id: "actionItems", title: "Action items", auto: "actions", fields: [{ key: "actionNotes", label: "Commentary", prompt: "Optional: why these actions, and what was left out." }] },
  { id: "lessonsLearned", title: "Lessons learned", fields: [{ key: "lessonsLearned", label: "Lessons learned", prompt: "What would we want another team to know?" }] },
];

export const ROOT_CAUSE_CATEGORIES: string[] = [
  "Code change", "Configuration change", "Capacity", "Dependency failure", "Infrastructure", "Security", "Process", "Unknown",
];
