import type { PumpPartId } from "./pumpRules";
import { PART_PRESENTATION } from "./partPresentation";

export function PartIllustration({ partId }: { partId: PumpPartId }) {
  return (
    <svg
      className="part-illustration"
      viewBox="0 0 120 80"
      role="img"
      aria-label={`${PART_PRESENTATION[partId].label} illustration`}
      focusable="false"
    >
      <g
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      >
        {partId === "bearings" && (
          <>
            <path d="M7 40h106M15 31v18m90-18v18" />
            <circle cx="60" cy="40" r="29" />
            <circle cx="60" cy="40" r="20" />
            <circle cx="60" cy="40" r="9" />
            <circle cx="60" cy="16" r="3" />
            <circle cx="60" cy="64" r="3" />
            <circle cx="36" cy="40" r="3" />
            <circle cx="84" cy="40" r="3" />
          </>
        )}
        {partId === "shaft-coupling" && (
          <>
            <path d="M8 40h104M47 24v32m26-32v32" />
            <rect x="39" y="27" width="12" height="26" rx="3" />
            <rect x="69" y="27" width="12" height="26" rx="3" />
            <path d="M51 33h18m-18 14h18" strokeDasharray="3 4" />
            <path d="M12 30v20m96-20v20" />
          </>
        )}
        {partId === "impeller" && (
          <>
            <circle cx="60" cy="40" r="29" />
            <circle cx="60" cy="40" r="7" />
            <path d="M60 33c3-10 12-15 20-13-1 9-7 16-18 19M67 40c10 3 15 12 13 20-9-1-16-7-19-18M60 47c-3 10-12 15-20 13 1-9 7-16 18-19M53 40c-10-3-15-12-13-20 9 1 16 7 19 18" />
            <path d="M60 11v6m0 46v6M31 40h6m46 0h6" />
          </>
        )}
        {partId === "mechanical-seal" && (
          <>
            <path d="M8 40h104M23 27v26m9-26v26m56-26v26m9-26v26" />
            <rect x="34" y="28" width="12" height="24" rx="2" />
            <rect x="74" y="28" width="12" height="24" rx="2" />
            <path d="M59 21c-5 7-8 10-8 15a9 9 0 0 0 18 0c0-5-3-8-10-15Z" />
          </>
        )}
        {partId === "motor-electrical" && (
          <>
            <rect x="22" y="19" width="66" height="42" rx="8" />
            <path d="M88 31h9v18h-9M97 40h15M31 27v26m8-26v26m8-26v26m8-26v26m8-26v26m8-26v26" />
            <path d="M33 62v6m44-6v6M17 68h74" />
          </>
        )}
        {partId === "suction-cavitation" && (
          <>
            <path d="M8 54h36V42h19c12 0 20 7 20 18v4H43V54m40 0h29" />
            <circle cx="58" cy="31" r="4" />
            <circle cx="70" cy="23" r="3" />
            <circle cx="48" cy="24" r="2" />
            <path d="M12 45v18m98-15-7-5m7 5-7 5" />
            <path d="M55 64v5m25-5v5" />
          </>
        )}
        {partId === "dry-running" && (
          <>
            <path d="M13 44h24l10-17h28l12 12 16 3v18H13Z" />
            <circle cx="60" cy="43" r="12" />
            <path d="M60 31v12l9 6M16 65h88M22 72h17m42 0h17" />
            <path d="M20 17c-4 5-6 7-6 11a6 6 0 0 0 12 0c0-4-2-6-6-11Zm73 1v13m-5-7h10" />
          </>
        )}
      </g>
    </svg>
  );
}
