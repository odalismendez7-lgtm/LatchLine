// Stage 7C (KI-65): the REAL widget in a REAL Chromium when the response is lost, repeated, or interrupted.
// Written before the widget fix: tests 1-4 failed against the Stage 7B widget (no message id, retry sent a plain new message).
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { startWidgetWorld } from "./helpers/widgetHost.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { ({ chromium } = require("playwright")); } catch { /* skipped below */ }
const skip = chromium ? false : "playwright not installed";
let W, browser, seq = 100;
before(async () => { if (!chromium) return; W = await startWidgetWorld(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await W?.close(); });

async function setup() {
  const n = ++seq;
  const b = await W.business({ id: `rty${n}`, name: `Retry Plumbing ${n}`, key: `sk_retry_${String(n).padStart(8, "0")}` });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const reqs = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/chat") && r.method() === "POST") reqs.push(JSON.parse(r.postData())); });
  await page.goto(b.site.url);
  await page.locator("button.launcher").click();
  await page.locator("textarea").waitFor({ state: "visible" });
  const say = async (t) => { await page.locator("textarea").fill(t); await page.keyboard.press("Enter"); };
  const log = () => page.locator(".log").innerText();
  const counts = async () => ({
    conv: (await W.api.db.first("SELECT COUNT(*) n FROM conversations WHERE business_id = ?", [b.id])).n,
    msgs: (await W.api.db.first("SELECT COUNT(*) n FROM messages WHERE business_id = ? AND role = 'customer'", [b.id])).n,
    leads: (await W.api.db.first("SELECT COUNT(*) n FROM leads WHERE business_id = ?", [b.id])).n,
    notes: (await W.api.db.first("SELECT COUNT(*) n FROM notifications WHERE business_id = ?", [b.id])).n,
  });
  return { b, ctx, page, reqs, say, log, counts };
}
const lostResponse = (page) => page.route("**/api/chat", async (r) => { await r.fetch(); await r.abort(); }); // the server DID process it

describe("lost responses, repeated clicks and interruptions (real Chromium + real backend)", { skip }, () => {
  test("server processed the message but the browser never got the answer: Try again replays it, nothing is duplicated", async () => {
    const t = await setup();
    await lostResponse(t.page);
    await t.say("my kitchen sink is leaking");
    await t.page.getByText("Not confirmed").waitFor();
    assert.deepEqual(await t.counts(), { conv: 1, msgs: 1, leads: 0, notes: 0 }, "the server really did process it");
    await t.page.unroute("**/api/chat");
    await t.page.getByRole("button", { name: "Try again" }).click();
    await t.page.locator(".m.assistant").nth(1).waitFor();
    assert.equal(t.reqs.length, 2);
    assert.match(t.reqs[0].clientMessageId, /^[A-Za-z0-9_-]{16,64}$/);
    assert.equal(t.reqs[1].clientMessageId, t.reqs[0].clientMessageId, "same id on the retry");
    assert.equal(t.reqs[1].message, t.reqs[0].message);
    assert.deepEqual(await t.counts(), { conv: 1, msgs: 1, leads: 0, notes: 0 }, "still one conversation and one message");
    assert.doesNotMatch(await t.log(), /Not confirmed|Not sent/);
    await t.ctx.close();
  });
  test("a lost EMERGENCY response, retried twice, still makes one lead and one notification", async () => {
    const t = await setup();
    await t.b.T.notifications.contacts.add({ channel: "email", address: "owner@x.example", verified: true });
    await lostResponse(t.page);
    await t.say("I smell gas, my name is Pat Doe 512-555-0123");
    await t.page.getByText("Not confirmed").waitFor();
    await t.page.unroute("**/api/chat");
    await t.page.getByRole("button", { name: "Try again" }).click();
    await t.page.locator(".m.assistant.urgent").nth(1).waitFor().catch(() => {});
    await t.page.waitForFunction(() => !document.querySelector("#latchline-widget-root").shadowRoot.textContent.includes("Sending"));
    const c = await t.counts();
    assert.deepEqual(c, { conv: 1, msgs: 1, leads: 1, notes: 1 });
    await t.ctx.close();
  });
  test("the retry survives a page reload: same id and same conversation target are sent", async () => {
    const t = await setup();
    await lostResponse(t.page);
    await t.say("my sink is leaking");
    await t.page.getByText("Not confirmed").waitFor();
    await t.page.unroute("**/api/chat");
    await t.page.reload();
    await t.page.locator("button.launcher").click();
    await t.page.getByRole("button", { name: "Try again" }).click();
    await t.page.waitForFunction(() => document.querySelector("#latchline-widget-root").shadowRoot.querySelectorAll(".m.assistant").length >= 2);
    assert.equal(t.reqs[1].clientMessageId, t.reqs[0].clientMessageId);
    assert.deepEqual(await t.counts(), { conv: 1, msgs: 1, leads: 0, notes: 0 });
    await t.ctx.close();
  });
  test("rapid repeated Enter presses and clicks send exactly one request", async () => {
    const t = await setup();
    await t.page.route("**/api/chat", async (r) => { await new Promise((x) => setTimeout(x, 400)); r.continue(); });
    await t.page.locator("textarea").fill("my sink is leaking");
    for (let i = 0; i < 6; i++) await t.page.keyboard.press("Enter");
    await t.page.locator(".m.assistant").nth(1).waitFor();
    assert.equal(t.reqs.length, 1);
    assert.deepEqual(await t.counts(), { conv: 1, msgs: 1, leads: 0, notes: 0 });
    await t.ctx.close();
  });
  test("an older unconfirmed message cannot be retried into a conversation created after it", async () => {
    const t = await setup();
    let first = true;
    await t.page.route("**/api/chat", (r) => { if (first) { first = false; return r.abort(); } return r.continue(); });
    await t.say("first message that never arrived");
    await t.page.getByText("Not confirmed").waitFor();
    await t.say("my sink is leaking");           // creates the conversation
    await t.page.locator(".m.assistant").nth(1).waitFor();
    assert.equal(await t.page.getByRole("button", { name: "Try again" }).count(), 0, "stale retry is withdrawn");
    assert.deepEqual(await t.counts(), { conv: 1, msgs: 1, leads: 0, notes: 0 });
    await t.ctx.close();
  });
  test("a still-processing (409) answer is shown as not confirmed with a manual retry, never auto-retried", async () => {
    const t = await setup();
    await t.page.route("**/api/chat", (r) => r.fulfill({ status: 409, contentType: "application/json", headers: { "access-control-allow-origin": t.b.site.origin }, body: JSON.stringify({ error: "x", inProgress: true, retryAfterSec: 1 }) }));
    await t.say("my sink is leaking");
    await t.page.getByText("Not confirmed").first().waitFor();
    await t.page.waitForTimeout(1500);
    assert.equal(t.reqs.length, 1, "no automatic retry");
    assert.equal(await t.page.getByRole("button", { name: "Try again" }).count(), 1);
    await t.ctx.close();
  });
});
