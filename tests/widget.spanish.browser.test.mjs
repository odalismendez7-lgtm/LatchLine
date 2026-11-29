// Stage 7C (KI-62): the widget itself speaks Spanish: chrome, errors, retry states and offline safety text.
// Real Chromium + real backend. Automated checks only: no screen reader or native-speaker review has been done (KI-66, KI-62).
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { startWidgetWorld } from "./helpers/widgetHost.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { ({ chromium } = require("playwright")); } catch { /* skipped below */ }
const skip = chromium ? false : "playwright not installed";
let W, browser, seq = 300;
before(async () => { if (!chromium) return; W = await startWidgetWorld(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await W?.close(); });

async function setup(locale = "en-US") {
  const n = ++seq;
  const b = await W.business({ id: `esp${n}`, name: `Plomeria Prueba ${n}`, key: `sk_es_${String(n).padStart(11, "0")}` });
  const ctx = await browser.newContext({ locale, viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.goto(b.site.url);
  await page.locator("button.launcher").click();
  await page.locator("textarea").waitFor({ state: "visible" });
  const say = async (t) => { await page.locator("textarea").fill(t); await page.keyboard.press("Enter"); };
  const root = () => page.locator("#latchline-widget-root");
  return { b, ctx, page, say, root };
}
const shadowText = (page) => page.evaluate(() => document.querySelector("#latchline-widget-root").shadowRoot.textContent);

describe("Spanish widget (real Chromium)", { skip }, () => {
  test("a Spanish-language browser gets Spanish chrome, welcome, footer and accessible names", async () => {
    const t = await setup("es-MX");
    const txt = await shadowText(t.page);
    for (const want of [/Asistente automatizado/, /Hola, soy el asistente del sitio web/, /En una emergencia, llame al 911/, /Chat nuevo/]) assert.match(txt, want);
    assert.equal(await t.page.locator("textarea").getAttribute("placeholder"), "Escriba su mensaje");
    assert.equal(await t.page.locator("textarea").getAttribute("aria-label"), "Su mensaje");
    assert.equal(await t.page.locator("button[aria-label='Cerrar chat']").count(), 1);
    assert.equal(await t.page.evaluate(() => document.querySelector("#latchline-widget-root").shadowRoot.querySelector(".root").getAttribute("lang")), "es");
    assert.doesNotMatch(txt, /Automated assistant|Type your message|Chat with us/);
    await t.ctx.close();
  });
  test("an English browser switches to Spanish when the customer writes Spanish, and the reply is Spanish", async () => {
    const t = await setup("en-US");
    assert.match(await shadowText(t.page), /Automated assistant/);
    await t.say("Hola, se me tapó el inodoro");
    await t.page.waitForFunction(() => document.querySelector("#latchline-widget-root").shadowRoot.querySelectorAll(".m.assistant").length >= 2);
    const txt = await shadowText(t.page);
    assert.match(txt, /Asistente automatizado/); assert.match(txt, /nombre/i);
    assert.equal(await t.page.evaluate(() => document.querySelector("#latchline-widget-root").shadowRoot.querySelector(".root").getAttribute("lang")), "es");
    await t.ctx.close();
  });
  test("failure and retry states are Spanish, and nothing is claimed as saved", async () => {
    const t = await setup("es-MX");
    await t.page.route("**/api/chat", (r) => r.abort());
    await t.say("tengo una fuga en el baño");
    await t.page.getByText("No confirmado").first().waitFor();
    const txt = await shadowText(t.page);
    assert.match(txt, /No pude comunicarme con el servidor/); assert.match(txt, /No hay confirmación de que se haya guardado/);
    assert.equal(await t.page.getByRole("button", { name: "Intentar de nuevo" }).count(), 1);
    assert.doesNotMatch(txt, /Try again|Not confirmed|couldn't reach/);
    await t.ctx.close();
  });
  test("a Spanish emergency with the server unreachable still shows Spanish safety steps and the 911 line", async () => {
    const t = await setup("es-MX");
    await t.page.route("**/api/chat", (r) => r.abort());
    await t.say("huele a gas en mi cocina");
    await t.page.locator(".m.assistant.urgent").waitFor();
    const txt = await t.page.locator(".m.assistant.urgent").innerText();
    assert.match(txt, /911/); assert.doesNotMatch(txt, /Leave the (?:house|area)|Do not/);
    assert.match(txt, /gas/i);
    await t.ctx.close();
  });
  test("the language survives a reload (per-tab storage) and English is still the default elsewhere", async () => {
    const t = await setup("en-US");
    await t.say("Hola, se me tapó el inodoro");
    await t.page.waitForFunction(() => document.querySelector("#latchline-widget-root").shadowRoot.querySelectorAll(".m.assistant").length >= 2);
    await t.page.reload(); await t.page.locator("button.launcher").click();
    assert.match(await shadowText(t.page), /Asistente automatizado/);
    const e = await setup("en-US");
    assert.match(await shadowText(e.page), /Automated assistant/);
    await t.ctx.close(); await e.ctx.close();
  });
});
