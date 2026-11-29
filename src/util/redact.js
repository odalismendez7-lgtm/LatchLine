// Shared redaction for free text: dashboard viewers and text sent to a third-party AI provider.
const PHONE_RE = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g;
// Any run of 10+ digits with any number of non-alphanumeric characters between digits ("512 - 555 - 0142", "512 ---- 555 ---- 0142"). The customer-side extractor accepts any number of separators, so redaction must be at least as generous.
const DIGIT_RUN_RE = /\+?\p{Nd}(?:[^\p{L}\p{N}]*\p{Nd}){9,}/gu;
const EMAIL_RE = /[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+/g;
// Mask common US street addresses in free-text lead summaries and conversation messages too.
// Structured address columns are masked separately by maskLead; this closes the free-text copy.
const STREET_ADDRESS_RE = /\b(?:\d{1,6}\s+(?:(?:N|S|E|W|NE|NW|SE|SW)\.?\s+)?[\p{L}\p{M}0-9.'’\-]+(?:\s+[\p{L}\p{M}0-9.'’\-]+){0,5}\s+(?:street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|place|pl|way|parkway|pkwy|terrace|ter|circle|cir|highway|hwy)\b(?:\s*,?\s*(?:apt|apartment|unit|suite|ste|#)\s*#?\s*[A-Za-z0-9-]+)?(?:,\s*[\p{L}\p{M} .'-]+,\s*[A-Z]{2}(?:\s+\d{5}(?:-\d{4})?)?)?|P\.?\s*O\.?\s+Box\s+\d{1,10}(?:,\s*[\p{L}\p{M} .'-]+,\s*[A-Z]{2}(?:\s+\d{5}(?:-\d{4})?)?)?)/giu;
export const redact = (s) => (typeof s === "string" ? s.replace(EMAIL_RE, "[hidden]").replace(PHONE_RE, "[hidden]").replace(DIGIT_RUN_RE, "[hidden]").replace(STREET_ADDRESS_RE, "[hidden address]") : s);
