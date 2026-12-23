export const services = [
  { id: "food-today", kind: "food", title: "Food today" },
  { id: "groceries", kind: "benefit", title: "Help buying groceries" },
  { id: "utilities", kind: "utility", title: "Utility bills" },
  { id: "jobs", kind: "job", title: "Job support" },
] as const;

export type Service = (typeof services)[number];

export function Drawing({ kind }: { kind: Service["kind"] }) {
  const drawings = {
    food: (
      <>
        <path fill="#ffdda3" d="M12 36C7 27 5 15 14 11s12 6 14 20" />
        <path d="m14 17 5-3m-3 11 6-4" />
        <path fill="#9fc995" d="M32 36C24 23 20 20 24 16q3-2 6 1c-2-13 12-12 10 1q9-6 10 1t-11 17" />
        <path d="m34 33 2-14m-2 9 8-6" />
        <path fill="#f18065" d="M38 36c-2-10 9-14 13-9 6 3 2 11-3 14" />
        <path d="m48 25 1-4" />
        <path fill="#f8c278" d="M8 28l7 2 5-2 6 3 7-3 6 3 6-2 7 1-4 24H13Z" />
        <path d="M22 36c0 11 16 11 16 0" />
      </>
    ),
    benefit: (
      <>
        <path fill="#fcf5eb" d="M17 5h31l-1 41H16z" transform="rotate(10 32 26)" />
        <path d="m27 13 14 3m-15 5 10 2" />
        <rect width="40" height="27" x="6" y="24" rx="4" fill="#bfadf4" transform="rotate(-8 26 38)" />
        <path d="m8 34 35-5m-30 13 9-1" />
        <path fill="#f79776" d="M43 39c-8-5-14 1-11 8s6 9 11 7c6 2 10-2 11-8s-4-11-11-7Z" />
        <path d="m43 39-1-6" />
        <path fill="#a1cf8e" d="M44 36q0-8 10-8-2 8-10 8Z" />
      </>
    ),
    utility: (
      <>
        <path fill="#f4d17c" d="M25 8c-18 0-24 18-12 29l4 6h16l3-6C48 24 40 8 25 8Z" />
        <path d="M22 43V30l-5-4m11 17V30l5-4" />
        <path d="M13 23q1-7 7-8" stroke="#fffbee" strokeWidth="3.1" />
        <path d="M17 44h16v6l-4 5h-8l-4-5Z" fill="#baa6e3" />
        <path d="M17 49h15M47 10l5-5m-3 15 8-1m-9 11 5 4" />
      </>
    ),
    job: (
      <>
        <path d="M21 20v-6q0-4 4-4h11q4 0 4 4v6" strokeWidth="4" />
        <rect x="6" y="18" width="48" height="34" rx="5" fill="#d58d63" />
        <path fill="#f3ae77" d="M6 30v-8q0-4 4-4h40q4 0 4 4v8q-23 10-48 0Z" />
        <path d="M13 33v17m34-17v17" />
        <rect x="26" y="31" width="8" height="10" rx="1.5" fill="#ffe19b" />
      </>
    ),
  };
  return (
    <svg
      width="56"
      height="56"
      stroke="#292745"
      strokeWidth="2.1"
      fill="none"
      viewBox="0 0 60 60"
      aria-hidden="true"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {drawings[kind]}
    </svg>
  );
}
