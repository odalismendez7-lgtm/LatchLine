// Stage 7C (KI-62): every customer-visible message exists in BOTH languages, with the same shape.
// A new English string without a Spanish counterpart fails here instead of silently showing English to a Spanish speaker.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { CATALOGS } from "../src/engine/phrases.js";
import { SAY_ES } from "../src/engine/phrases.es.js";

const shape = (v) => (Array.isArray(v) ? `array:${v.length}` : typeof v === "function" ? `fn:${v.length}` : v && typeof v === "object" ? "object" : typeof v);
function walk(en, es, path, errs) {
  const ek = Object.keys(en).sort(), sk = Object.keys(es).sort();
  for (const k of ek) if (!(k in es)) errs.push(`missing in es: ${path}.${k}`);
  for (const k of sk) if (!(k in en)) errs.push(`extra in es: ${path}.${k}`);
  for (const k of ek) {
    if (!(k in es)) continue;
    if (shape(en[k]) !== shape(es[k])) errs.push(`shape differs: ${path}.${k} (${shape(en[k])} vs ${shape(es[k])})`);
    else if (shape(en[k]) === "object") walk(en[k], es[k], `${path}.${k}`, errs);
  }
}
const texts = (v, out = []) => { if (typeof v === "string") out.push(v); else if (Array.isArray(v)) v.forEach((x) => texts(x, out)); else if (typeof v === "function") { try { const r = v("X", true); texts(r, out); } catch { /* ignore */ } } else if (v && typeof v === "object") Object.values(v).forEach((x) => texts(x, out)); return out; };

describe("phrase catalogs", () => {
  test("English and Spanish have identical keys and shapes", () => {
    const errs = [];
    for (const part of ["PROMPTS", "RETRY", "WHY", "SAY", "TEXT", "FIELD_LABEL"]) walk(CATALOGS.en[part], CATALOGS.es[part], part, errs);
    assert.deepEqual(errs, []);
  });
  test("no Spanish string is an untranslated copy of the English one", () => {
    const same = [];
    for (const part of ["PROMPTS", "RETRY", "WHY", "SAY", "TEXT"]) {
      const en = texts(CATALOGS.en[part]), es = texts(CATALOGS.es[part]);
      en.forEach((t, i) => { if (t.length > 14 && t === es[i]) same.push(t); });
    }
    assert.deepEqual(same, []);
  });
  test("Spanish honesty: no line promises a time, price, arrival, dispatch or says something was sent/booked", () => {
    const bad = /\b(?:llegar[áa]|llegaremos|enviaremos|enviamos a|vamos en camino|le llamaremos|lo llamaremos|en \d+ (?:minutos|horas)|\$\s?\d|gratis|garantizamos|reservamos|agendamos|confirmamos su cita)\b/i;
    const hits = texts(CATALOGS.es.SAY).concat(texts(CATALOGS.es.TEXT), texts(CATALOGS.es.WHY), texts(CATALOGS.es.PROMPTS), texts(CATALOGS.es.RETRY)).filter((t) => bad.test(t));
    assert.deepEqual(hits, []);
  });
  test("Spanish keeps the 'cannot promise' wording on every recorded-confirmation line", () => {
    const { TEXT } = CATALOGS.es;
    for (const k of ["recorded", "handoffRecorded", "handoffIncluded"]) assert.match(TEXT[k], /no puedo prometer/i, k);
    assert.match(TEXT.recordedEmergency, /no puedo enviar a nadie/i);
    assert.match(SAY_ES.statusBefore, /no puedo enviar a nadie/i);
  });
});
