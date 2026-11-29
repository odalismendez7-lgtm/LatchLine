// Language detection for the customer's message (English / Spanish). Pure code: no model, no network.
//
// A heuristic over common function words and plumbing words, NOT a language model (KI-62/KI-64). It is deliberately
// cautious: a message with no clear signal (a bare number, a name, "ok") returns null so the conversation keeps its
// language, and the engine only SWITCHES language when the new language clearly wins (see nextLanguage).
// It never claims to understand or translate anything; it only chooses which fixed, human-written wording to use.

export const SUPPORTED = ["en", "es"];

const ES = new Set(("el la los las un una unos unas de del al que qué y en es son está están estoy estamos tengo tiene tienen tenemos hay mi mis su sus tu tus se con por para pero muy más también tambien ya lo les le me nos " +
  "hola gracias buenos buenas buen favor ayuda necesito necesitamos quiero queremos puede pueden pudiera podría podrian podrían vivo vivimos llamo nombre número numero teléfono telefono correo código codigo postal " +
  "calle avenida colonia casa cocina baño bano fuga fugas gotea gotean goteando tapado tapada tapó tapo tapa inodoro lavabo fregadero calentador regadera ducha tubería tuberia cañería caneria agua drenaje coladera llave manguera " +
  "huele huelo olor ahora ahorita urgente mañana manana hoy esperar cuando cuándo cuanto cuánto cómo como donde dónde quién quien cuál cual plomero plomeros plomería plomeria cita llega llegan viene vienen sí si no sé " +
  "usted ustedes buenas noches tardes días dias inundado inundación inundacion descompuesto roto rota sale salir nada nadie algo todo todos nuestra nuestro esta este esto eso ese esa aquí aqui allí ahí allá " +
  "uno dos tres cuatro cinco seis siete ocho nueve cero diez").split(/\s+/));
// Words that are Spanish only when they are NOT also common English words, so they are not in the set above:
// "me", "no", "a", "gas", "si" are ambiguous. "la", "de", "el" are rare in English text.
const AMBIGUOUS = new Set(["me", "no", "si", "como", "uno", "dos", "tres", "cinco", "seis", "cero", "diez", "tu", "lo", "mi", "ya", "ese", "este", "esta", "todo", "nada", "algo", "casa", "gas", "sale", "tapa", "roto", "es"]);
const EN = new Set(("the a an and or but is are was were am be been being my your our their his her its it i we you he she they me us them this that these those to of in on at by for with from have has had do does did can could would should will " +
  "not no yes please thanks thank hello hi hey need needs want wants help when what where why how who which there here now today tomorrow right still already about because just also very really some any much many " +
  "sink toilet leak leaking leaks clog clogged drain pipe water heater faucet shower kitchen bathroom basement flooding burst name phone number email address").split(/\s+/));

const tokens = (text) => String(text ?? "").toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}'’ ]+/gu, " ").split(/\s+/).filter(Boolean);

/** Scores for each language in this message (distinctive words count 1, ambiguous ones 0, accents and ¿¡ count extra). */
export function languageScores(text) {
  const raw = String(text ?? "");
  let es = 0, en = 0;
  for (const w of tokens(raw)) {
    if (ES.has(w) && !AMBIGUOUS.has(w)) es += 1;
    if (EN.has(w) && !(w === "a" || w === "me" || w === "no" || w === "or" || w === "do")) en += 1;
  }
  if (/[¿¡]/.test(raw)) es += 2;
  es += Math.min(2, (raw.match(/[ñáéíóúü]/gi) ?? []).length ? 1 : 0);
  return { es, en };
}

/** "es", "en", or null when the message has no clear language signal. */
export function detectLanguage(text) {
  const { es, en } = languageScores(text);
  if (es > en) return "es";
  if (en > es) return "en";
  return null;
}

// "in English please", "en español", "habla español?" - an explicit request wins over scoring.
const ASKS_ES = /\b(?:en espa[ñn]ol|habla(?:s|n)? espa[ñn]ol|espa[ñn]ol por favor|in spanish|speak spanish|spanish please|can we (?:speak|talk|continue) in spanish)\b/i;
const ASKS_EN = /\b(?:en ingl[eé]s|habla(?:s|n)? ingl[eé]s|ingl[eé]s por favor|in english|speak english|english please|continue in english|can we (?:speak|talk|continue) in english)\b/i;

/**
 * The language to use for this turn. First message: the clearer language, else English. Later: stay put unless the
 * customer asks for the other language or the other language clearly wins (by 2+), so a name, a number or one borrowed
 * word never flips the conversation.
 */
export function nextLanguage(current, text) {
  if (ASKS_ES.test(text)) return "es";
  if (ASKS_EN.test(text)) return "en";
  const { es, en } = languageScores(text);
  if (!SUPPORTED.includes(current)) return es > en ? "es" : "en";
  if (current === "en" && es - en >= 2) return "es";
  if (current === "es" && en - es >= 2) return "en";
  return current;
}
