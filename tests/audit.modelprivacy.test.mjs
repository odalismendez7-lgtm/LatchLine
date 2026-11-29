// Stage 6 final audit: text bound for a third-party AI provider is redacted (defence in depth; the engine already
// extracts contact details itself, so contact messages normally never reach the provider).
import { test } from "node:test";
import assert from "node:assert/strict";

import { redact } from "../src/util/redact.js";
test("redact removes phone numbers, emails and street addresses from text bound for a provider", () => {
  const out = redact("call 512-555-0147 or 5 1 2 5 5 5 0 1 4 7, mail dana.cruz@example.com, at 1204 Oak Street Apt 3");
  for (const secret of ["512-555-0147", "5 1 2", "dana.cruz@example.com", "1204 Oak Street"]) assert.ok(!out.includes(secret), `${secret} survived: ${out}`);
  assert.equal(redact("do plumbers work on boats?"), "do plumbers work on boats?");
});
