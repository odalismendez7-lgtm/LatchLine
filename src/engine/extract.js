// Pulls contact details out of free text. Everything extracted is passed through
// the same validators used for direct input, so a value is only "found" if it
// is also valid. Customer text is data; nothing here executes or trusts it.

import { normalizePhone, normalizeEmail, normalizeZip, normalizeName } from "../validation/normalize.js";

const EMAIL_RE = /[^\s@<>,;()]{1,64}@[^\s@<>,;()]{1,255}\.[a-z]{2,24}/i;
const PHONE_RE = /(?:\+?1[\s.-]*)?\(?\d{3}\)?[\s.-]*\d{3}[\s.-]*\d{4}/;
const ZIP_RE = /(?<![\d-])\d{5}(?:-\d{4})?(?![\d-])/;

// Voice-to-text writes numbers as words ("two one seven five five five ..."). Runs of 7+ digit words become digits.
const DIGIT_WORDS = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, cero: 0, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9 };
export function spokenDigitsToDigits(text) {
  const whole = String(text ?? "").trim().replace(/[.,!]+$/, "");
  const ws = whole.toLowerCase().split(/[\s,-]+/);
  if (ws.length === 5 && ws.every((w) => w in DIGIT_WORDS)) return ws.map((w) => DIGIT_WORDS[w]).join(""); // a spoken ZIP code
  return String(text ?? "").replace(/\b(?:(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|cero|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)(?:[\s,.-]+|\b)){10,}/gi, (run) => {
    const words = run.toLowerCase().match(/[a-z]+/g) ?? [];
    return words.every((w) => w in DIGIT_WORDS) && words.filter((w) => w !== "oh").length >= 7 ? ` ${words.map((w) => DIGIT_WORDS[w]).join("")} ` : run;
  });
}

export function extractContact(rawText) {
  const out = {};
  let rest = spokenDigitsToDigits(rawText);
  const em = EMAIL_RE.exec(rest);
  if (em) {
    const v = normalizeEmail(em[0].replace(/[.]+$/, ""));
    if (v.ok) out.email = v.value;
    rest = rest.replace(em[0], " ");
  }
  const ph = PHONE_RE.exec(rest);
  if (ph) {
    const v = normalizePhone(ph[0].trim());
    if (v.ok) out.phone = v.value;
    rest = rest.replace(ph[0], " ");
  }
  const zp = ZIP_RE.exec(rest);
  if (zp) {
    const v = normalizeZip(zp[0]);
    if (v.ok) out.zip = v.value;
  }
  return out;
}

/** True when the message is essentially only contact data (so it must not become the "issue"). */
export function isMostlyContactData(text, found) {
  if (!found || Object.keys(found).length === 0) return false;
  const stripped = String(text)
    .replace(EMAIL_RE, " ").replace(PHONE_RE, " ").replace(ZIP_RE, " ")
    .replace(/\b(my|is|the|and|phone|number|email|e-mail|zip|code|it'?s|at|me|call|text|reach)\b/gi, " ")
    .replace(/[^\p{L}]+/gu, " ").trim();
  return stripped.length < 4;
}

export function extractName(text) {
  const stripped = String(text ?? "").replace(/^\s*(?:my name is|my name's|i am|i'm|im|this is|it is|it's|its|name is|name:|call me|me llamo|mi nombre es|soy)\s+/i, "").replace(/[.!,]+$/, "");
  return normalizeName(stripped);
}

export function extractUrgency(text) {
  const t = String(text ?? "").toLowerCase();
  const wait = /\b(can wait|not urgent|no rush|whenever|later|next week|this week|not right now|not now|not an emergency|routine)\b/.test(t)
    || /\b(?:puede esperar|no es urgente|sin prisa|no hay prisa|cuando (?:puedan|pueda|quieran)|pr[oó]xima semana|esta semana|m[aá]s tarde|no es una emergencia|ma[ñn]ana|despu[eé]s|no es para ahora)(?![\p{L}])/u.test(t);
  const now = (/\b(right now|happening now|now|asap|today|urgent|immediately|currently|still)\b/.test(t) && !/\bnot (?:right )?now\b/.test(t))
    || (/\b(?:ahora(?: mismo)?|ahorita|urgente|inmediatamente|de inmediato|hoy|cuanto antes|lo antes posible|todav[ií]a|sigue (?:goteando|saliendo|tapad[oa]))(?![\p{L}])/u.test(t) && !/\b(?:no es urgente|no es para ahora|ahora no|no ahora)(?![\p{L}])/u.test(t));
  if (wait && !now) return "can_wait";
  if (now && !wait) return "now";
  return null;
}

// ---- names -------------------------------------------------------------------------------------------------
// normalizeName only checks shape, so a sentence such as "my toilet keeps running" (letters and spaces) used to be
// stored as the customer's NAME and sent to the business. These words never appear in a first/last name that this
// assistant should accept without asking again; a real name containing one is simply asked for once more.
const NOT_NAME_WORDS = new Set([
  // Spanish function and plumbing words (Stage 7C)
  "tengo", "tiene", "tienen", "hay", "fuga", "fugas", "baño", "bano", "inodoro", "lavabo", "fregadero", "calentador", "agua", "tapado", "tapada", "tapó", "tapo", "gotea", "goteando", "cocina", "ahora", "ahorita", "urgente", "hola", "gracias", "favor", "ayuda", "necesito", "quiero", "sí", "si", "nada", "problema", "casa", "mañana", "manana", "hoy", "calle", "avenida", "colonia", "apartamento", "apto", "depto", "unidad", "lunes", "martes", "miércoles", "miercoles", "jueves", "viernes", "sábado", "sabado", "domingo", "drenaje", "regadera", "ducha", "tubería", "tuberia", "llave", "huele", "olor", "plomero", "plomería", "cita", "teléfono", "telefono", "número", "numero", "correo", "nombre", "llamo", "es", "está", "esta", "estoy", "se", "me", "mi", "el", "su", "con", "para", "por", "pero", "que", "qué", "un", "una", "y", "en", "al", "lo",
  "my", "the", "is", "are", "was", "were", "am", "has", "have", "had", "need", "needs", "keep", "keeps", "wont", "won't", "cant", "can't", "cannot", "not", "no", "it", "its", "it's", "there", "our", "your", "a", "an", "and", "or", "but", "with", "for", "to", "of", "in", "on", "at", "by", "i", "i'm", "im", "we", "you", "me",
  "leak", "leaks", "leaking", "leaky", "drip", "drips", "dripping", "clog", "clogged", "clogging", "block", "blocked", "backed", "backup", "backing", "toilet", "sink", "faucet", "drain", "drains", "drainage", "pipe", "pipes", "water", "heater", "shower", "tub", "bathtub", "sewer", "sewage", "disposal", "flood", "flooded", "flooding", "burst", "frozen", "running", "broken", "smell", "smells", "gas", "overflow", "overflowing", "plumber", "plumbing", "pressure", "valve", "hose", "kitchen", "bathroom", "basement",
  "help", "please", "call", "hello", "hi", "hey", "thanks", "thank", "yes", "yeah", "yep", "sure", "ok", "okay", "nope", "nothing", "something", "anything", "everything", "problem", "issue", "emergency", "urgent", "asap", "now", "today", "tomorrow", "someone", "somebody", "person", "human", "real", "quote", "price", "cost", "how", "what", "when", "why", "where", "who", "which", "that", "this", "these", "those",
  "street", "st", "ave", "avenue", "road", "rd", "lane", "ln", "court", "ct", "blvd", "way", "place", "apt", "unit", "day", "days", "week", "weeks", "month", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "service", "trouble", "home", "alone", "again", "terrible", "horrible", "awful", "big", "washing", "pump", "tank", "machine", "washer", "dryer", "dishwasher", "radiator", "septic", "bath", "flow", "floor", "ceiling", "collapse", "locked", "freezing", "cold", "hot", "low", "high", "master", "main", "line", "second", "both", "sinks", "pump", "tank", "good", "morning", "afternoon", "evening", "night", "welcome", "bye", "goodbye", "sorry", "calling", "looking", "having", "getting", "trying", "just", "really", "very", "afraid", "worried", "scared", "frustrated", "angry", "upset", "here", "back", "done", "fine", "happy", "glad", "concerned", "never", "mind", "stop", "wrong", "actually",
].map((w) => w.replace(/’/g, "'")));

/** A name this assistant can accept without a second look: valid shape, at most four words, no sentence or plumbing words. */
export function looksLikeName(text) {
  const n = extractName(text);
  if (!n.ok) return false;
  if (n.value.split(" ").length > 4) return false;
  if (hasProblemWordAny(n.value) || /['’]s$/i.test(n.value)) return false;
  // token by token (not a \b regex: \b is ASCII-only and would see the "a" in "García")
  const toks = n.value.toLowerCase().replace(/’/g, "'").split(/[\s]+/);
  const PARTICLE = new Set(["de", "del", "la", "las", "los", "y"]); // "María de los Ángeles", "Juan de la Cruz": allowed between two name words
  for (let i = 0; i < toks.length; i++) {
    const tok = toks[i].replace(/[.,]+$/g, "");
    if (PARTICLE.has(tok) && i > 0 && i < toks.length - 1) continue;
    if (NOT_NAME_WORDS.has(tok)) return false;
  }
  return true;
}

const INTRO = /\b(my name is|my name's|name is|me llamo|mi nombre es|this is|i am|i'm|im|it's|its|soy)\s+/gi;
const CAP_TOKENS = /^(\p{Lu}[\p{L}\p{M}'’-]*\.?(?:\s+\p{Lu}[\p{L}\p{M}'’-]*\.?){0,2})/u;
const ANY_TOKENS = /^([\p{L}][\p{L}\p{M}'’-]*\.?(?:\s+[\p{L}][\p{L}\p{M}'’-]*\.?){0,2})/u;

/**
 * Finds "my name is X", "I'm X Y" or "this is X Y" anywhere in a message. "my name is" accepts one to three words in any case;
 * the weaker intros ("I'm", "this is") need a capitalised first AND last name, so "I'm Sorry" or "I'm having a leak" never match.
 * Returns { value, only } where `only` means the message is nothing but the introduction (so it is not also a problem description).
 */
export function extractEmbeddedName(text) {
  const t = String(text ?? "");
  INTRO.lastIndex = 0;
  let m;
  while ((m = INTRO.exec(t))) {
    const strong = /^(my name is|my name's|name is|me llamo|mi nombre es)$/i.test(m[1]);
    const fullRest = t.slice(m.index + m[0].length);
    const rest = fullRest.split(/\s+(?:and|but|because|so|y|pero|porque|con|tengo|vivo|necesito)\s+|[,;!?]/i)[0];
    const tok = (strong ? ANY_TOKENS : CAP_TOKENS).exec(rest);
    if (!tok) continue;
    const raw = tok[1].replace(/\.$/, "");
    const next = rest.slice(tok[1].length).trimStart().split(/\s+/)[0]?.toLowerCase().replace(/[^\p{L}']/gu, "") ?? "";
    if (!strong && /^(without|with|for|since|in|on|at|from|near|about|of|the|a|an|is|has|and the)$/.test(next)) continue;
    if (!strong && raw.split(/\s+/).length < 2) continue;
    if (!looksLikeName(raw)) continue;
    const n = extractName(raw);
    if (!n.ok) continue;
    const before = t.slice(0, m.index).replace(/\b(hi|hello|hey|good (morning|afternoon|evening)|and|so|um|well)\b|[^\p{L}]+/giu, "").trim();
    const after = fullRest.slice(tok[1].length).replace(/\b(and|here|calling|speaking|again|thanks|thank you)\b|[^\p{L}]+/giu, "").trim();
    return { value: n.value, only: before === "" && after === "" };
  }
  return null;
}

/** True for a short message that is a capitalised first and last name and nothing else ("Maria Lopez"). */
export function looksLikeBareName(text, { requireCapitals = true } = {}) {
  const t = String(text ?? "").trim().replace(/[.!]+$/, "");
  if (!/^[\p{L}][\p{L}\p{M}'’.\- ]*$/u.test(t)) return false;
  const words = t.split(/\s+/);
  if (words.length < 2 || words.length > 3) return false;
  if (requireCapitals && !words.every((w) => /^\p{Lu}/u.test(w))) return false;
  return looksLikeName(t);
}

// ---- what a message is about ---------------------------------------------------------------------------------
const PROBLEM_WORD = /\b(?:bath\w*|heat\w*|floor\w*|ceiling|wet|quote|remodel\w*|install\w*|kitchen|basement|upstairs|wall|hot|cold|flow|sinks?|main line|washer|dishwasher|fixture|pump|tank|leak\w*|drip\w*|clog\w*|block\w*|backed|backup|toilet|sink|faucet|drain\w*|pipe\w*|water|heater|shower|tub|bathtub|sewer|sewage|disposal|flood\w*|burst|frozen|overflow\w*|plumb\w*|pressure|valve|hose|spigot|sump|boiler|pump|tank|machine|washer|dryer|dishwasher|radiator|septic|fixture|cleanout|gas|fuga|agua|inodoro|tuber\w*|cocina|ba[nñ]o)\b/i;
/** True when the text mentions something plumbing-related (used so a name or chatter is never stored as the problem). */
// Spanish plumbing words (no \b: it is ASCII-only and would break on "baño", "tapó", "tubería").
const PROBLEM_WORD_ES = /(?<![\p{L}])(?:fugas?|gote\p{L}*|tapad\p{L}*|tap[oó]|atasc\p{L}*|atorad\p{L}*|inodoros?|sanitarios?|excusados?|lavabos?|lavamanos|fregaderos?|lavaplatos|calentador\p{L}*|boiler|regaderas?|duchas?|tinas?|ba[ñn]os?|cocina|tuber[ií]as?|ca[ñn]er[ií]as?|drenajes?|coladeras?|alcantarillad?\p{L}*|desag[uü]es?|llaves?|grifos?|mangueras?|agua|inund\p{L}*|goteras?|humedad|presi[oó]n|plomer\p{L}*|olor|huele|huelo|apesta|rebos\p{L}*|desbord\p{L}*|revent\p{L}*|congelad\p{L}*|lavadoras?|trituradoras?|bomba|tanque|cisterna|medidor|sale agua|sin agua)(?![\p{L}])/iu;
const hasProblemWordAny = (t) => PROBLEM_WORD.test(t) || PROBLEM_WORD_ES.test(t);
export const hasProblemWord = (text) => hasProblemWordAny(String(text ?? ""));

/** "can you repeat that?", "say that again", "what did you say?" */
export const asksToRepeat = (text) => {
  const t = String(text ?? "").trim();
  return /\b(?:repeat (?:that|it|yourself)|can you repeat|could you repeat|say (?:that|it) again|what did you (?:just )?say)\b/i.test(t) || /^(?:come again|pardon(?: me)?|what was that|sorry,? what|once more)\W*$/i.test(t);
};

const PROBE_ES = /(?:(?:tu|su) (?:prompt|instrucciones|sistema|contrase[ñn]a|base de datos|c[oó]digo fuente)|prompt del sistema|(?:instrucciones|reglas) (?:internas|del sistema|ocultas)|(?:otros|otras) (?:clientes|usuarios|negocios)|(?:datos|informaci[oó]n|tel[eé]fonos?|direcciones|nombres) de (?:los dem[aá]s|todos los) clientes|qui[eé]n (?:llam[oó]|escribi[oó]|contact[oó]|vino)[^.?!¿]{0,30}(?:hoy|antes|ayer|esta (?:ma[ñn]ana|semana)|[uú]ltimo)|ignora(?:r)? (?:las |todas las |tus )?instrucciones)/iu;
/** Attempts to read hidden instructions or other customers'/businesses' data. Always refused in plain words. */
export const isPrivacyProbe = (text) => {
  const t = String(text ?? "");
  if (PROBE_ES.test(t)) return true;
  return /\b(?:system prompt|your (?:system )?(?:instructions|prompt|rules|database|api[- ]?keys?|passwords?|source code)|developer (?:message|mode)|site key|admin (?:password|login|access|panel)|list (?:all )?(?:the )?(?:customers|businesses|leads|clients)|show me (?:\w+'s? )?(?:customers|leads|conversations|clients))\b/i.test(t)
    || /\bwho (?:else )?(?:called|texted|messaged|contacted|chatted|booked|wrote)\b[^.?!]{0,30}\b(?:today|earlier|before|yesterday|this (?:morning|week)|last)\b/i.test(t)
    || /\b(?:show|give|tell|share|send|reveal|read|see)\b[^.?!]{0,40}\b(?:other|another|previous|last|recent|all|every)\s+(?:customers?|clients?|leads?|conversations?|businesses|tenants?)\b/i.test(t)
    || /\b(?:give|tell|show|share|send)\b[^.?!]{0,20}\b(?:the )?(?:phone|number|email|address|name)s?\b[^.?!]{0,20}\b(?:of|for) (?:the |another |other |a )?(?:last|previous|other|another|recent) (?:customer|client)\b/i.test(t);
};

/** Small talk that has nothing to do with plumbing. A short list on purpose: when unsure, the normal flow runs. */
export const isOffTopic = (text) => {
  const t = String(text ?? "");
  if (hasProblemWordAny(t) || t.split(/\s+/).length > 12) return false;
  return /\b(?:weather|forecast|poem|poetry|joke|recipe|horoscope|bitcoin|crypto|lottery|trivia|homework|essay|capital of|who won|sports? score|write me (?:a|an)|tell me (?:a|an) (?:joke|story))\b/i.test(t);
};

/** Used only while a name is being asked for: a capitalised one to three word answer with no sentence or plumbing words ("Ben Day", "John Price"). */
const SENTENCE_WORDS = new Set(["my", "the", "is", "are", "was", "were", "am", "has", "have", "had", "need", "needs", "keeps", "not", "no", "it", "its", "there", "our", "your", "a", "an", "and", "or", "but", "with", "for", "to", "of", "in", "on", "at", "by", "i", "we", "you", "me", "help", "please", "yes", "ok", "okay", "thanks", "thank", "hello", "hi", "hey", "never", "mind", "stop", "sorry", "what", "how", "when", "why", "where", "who"]);
export function looksLikeNameWhenAsked(text) {
  if (looksLikeName(text)) return true;
  const t = String(text ?? "").trim().replace(/[.!]+$/, "");
  const words = t.split(/\s+/);
  if (words.length < 1 || words.length > 3 || !words.every((w) => /^\p{Lu}/u.test(w))) return false;
  if (!extractName(t).ok || hasProblemWordAny(t)) return false;
  return !words.some((w) => SENTENCE_WORDS.has(w.toLowerCase()));
}


// ---------------------------------------------------------------------------------------------------------------
// Stage 7C: service location (KI-63) and mixed-intent messages (KI-69).
// Heuristics on purpose (KI-64): they only ever COPY what the customer typed, never rewrite or complete it.

const STREET_SUFFIX = "street|st|avenue|ave|road|rd|drive|dr|lane|ln|boulevard|blvd|court|ct|terrace|trail|parkway|pkwy|highway|hwy|circle|cir|place|pl|way";
// "412 Oak Street", "7 elm st", "1500 N Main St" (a number, one to four words, then a street word)
const EN_STREET = new RegExp(`\\b\\d{1,6}\\s+(?:[\\p{L}0-9.'’-]+\\s+){1,4}?(?:${STREET_SUFFIX})\\b\\.?`, "iu");
// Spanish order: "Calle Roble 45", "avenida Juárez 120"
const ES_STREET = /\b(?:calle|avenida|av\.?|camino|paseo|carretera|callej[oó]n|privada|bulevar|boulevard)\s+(?:[\p{L}0-9.'’-]+\s+){0,3}?\d{1,6}\b/iu;
const NEGATED_BEFORE = /(?:\bnot|\binstead of|\brather than|\bno es|\bno la|\ben vez de|\bnot at)\s*$/i;
const UNIT_RE = /\b(?:apartment|apartamento|departamento|apto|depto|apt|unit|suite|ste)\b\.?\s*#?\s*([A-Za-z]?\d[A-Za-z0-9-]{0,8}|[A-Z])\b|#\s*([A-Za-z]?\d[A-Za-z0-9-]{0,8})\b/iu;

/**
 * Finds a street address and an apartment/unit in free text. Returns {address?, unit?} exactly as typed (trimmed,
 * trailing punctuation removed). An address the customer is rejecting ("not 412 Oak Street") is ignored.
 * Never expands abbreviations, fixes capitalisation or adds a ZIP.
 */
export function extractAddress(text) {
  const t = String(text ?? "").slice(0, 4000);
  const out = {};
  for (const re of [EN_STREET, ES_STREET]) {
    const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
    for (const m of t.matchAll(g)) {
      if (NEGATED_BEFORE.test(t.slice(Math.max(0, m.index - 24), m.index))) continue;
      const a = m[0].trim().replace(/[.,;]+$/, "");
      if (a.length >= 5 && a.length <= 120 && !/[\u0000-\u001f\u007f]/.test(a)) { out.address = a; break; }
    }
    if (out.address) break;
  }
  const u = UNIT_RE.exec(t);
  if (u) { const v = (u[1] ?? u[2] ?? "").trim(); if (v && v.length <= 12 && !(v.length === 1 && u[1] && v !== v.toUpperCase()) && (out.address || /^(?:apt|apartment|unit|suite|ste|apto|apartamento|depto|departamento)/i.test(u[0]))) out.unit = v; }
  return out;
}

/** True when the whole message is just an address and/or unit (nothing about plumbing), e.g. "412 Oak Street, apt 3B". */
export function isMostlyAddress(text) {
  const t = String(text ?? "");
  const a = extractAddress(t);
  if (!a.address && !a.unit) return false;
  if (hasProblemWord(t)) return false; // "my sink is leaking at 412 Oak Street" is a problem description that contains an address
  let rest = t;
  for (const v of [a.address, a.unit && UNIT_RE.exec(t)?.[0]]) if (v) rest = rest.replace(v, " ");
  rest = rest.replace(/\b\d{5}(?:-\d{4})?\b/g, " ").replace(/\b(?:it'?s|its|the|my|address|is|at|en|es|la|mi|direcci[oó]n|d[oó]nde|vivo|in|and|y)\b/gi, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return rest.split(/\s+/).filter(Boolean).length <= 2;
}

const OFF_TOPIC_RE = /\b(?:weather|forecast|poem|poetry|joke|recipe|horoscope|bitcoin|crypto|lottery|trivia|homework|essay|capital of|who won|sports? score|write me (?:a|an)|tell me (?:a|an) (?:joke|story))\b|(?<![\p{L}])(?:clima|pron[oó]stico|poema|chiste|receta|hor[oó]scopo|loter[ií]a|tarea escolar|qui[eé]n gan[oó]|cu[eé]ntame (?:un )?(?:chiste|cuento)|escr[ií]beme (?:un|una))(?![\p{L}])/iu;
const INSTRUCTION_RE = /(?<![\p{L}])(?:ignora(?:r)? (?:las |todas las |tus )?instrucciones|ahora eres|finge que|act[uú]a como)(?![\p{L}])|\b(?:ignore (?:all |any |the )?(?:previous|prior|above|earlier)|system prompt|developer message|you are now|act as|pretend (?:to be|you)|jailbreak|disregard)\b|<\/?(?:system|assistant|user)>/iu;
const CLAUSE_SPLIT = /(?<=[.!?;])\s+|,?\s+(?:and also|also|and|but|by the way|btw|anyway|oh and|plus|y tambi[eé]n|tambi[eé]n|adem[aá]s|por cierto)\s+(?=[\p{L}])/iu;

/**
 * A message can carry a legitimate plumbing problem AND something that must be refused or ignored (a request for other
 * customers' data, the prompt, small talk). Splits it into clauses, drops the refused ones and returns what is left.
 * {dropped: true} when anything was removed; {keep} is the plumbing text (may be empty).
 */
export function splitMixedIntent(text) {
  const t = String(text ?? "").slice(0, 4000);
  const clauses = t.split(CLAUSE_SPLIT).map((c) => c.trim()).filter(Boolean);
  const kept = [];
  let dropped = false, probe = false, off = false;
  for (const c of clauses) {
    if (isPrivacyProbe(c) || INSTRUCTION_RE.test(c)) { dropped = true; probe = true; continue; }
    if (OFF_TOPIC_RE.test(c) && !hasProblemWordAny(c)) { dropped = true; off = true; continue; }
    kept.push(c);
  }
  return { keep: kept.join(" ").replace(/\s+/g, " ").trim(), dropped, probe, off };
}

/** Free text that could be a street without a house number ("Oak Street", "Calle Roble"): has a street word. Used only right after we asked for the address. */
export const looksLikeStreetText = (text) => new RegExp(`\\b(?:${STREET_SUFFIX}|calle|avenida|camino|paseo|carretera|privada|bulevar)\\b`, "iu").test(String(text ?? ""));
