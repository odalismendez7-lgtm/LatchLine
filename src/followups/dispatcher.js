// Consent-first follow-up dispatcher. This release intentionally accepts mock providers only.
// Real provider integrations require a separately reviewed, authenticated delivery path.

const safeCode = (value) => typeof value === "string" && /^[a-z0-9_]{1,60}$/.test(value) ? value : "provider_error";

export async function dispatchFollowUps({ followUps, provider, now = () => new Date().toISOString(), limit = 10, leaseMs = 60_000 } = {}) {
  if (!followUps || typeof followUps.claimDue !== "function") throw new TypeError("follow-up repository is required");
  if (!provider || provider.simulated !== true || typeof provider.send !== "function") {
    throw new Error("real follow-up providers are disabled; a simulated provider is required");
  }
  const summary = { claimed: 0, accepted: 0, delivered: 0, retryScheduled: 0, failed: 0, errors: [] };
  const jobs = await followUps.claimDue({ now: now(), limit, leaseMs });
  summary.claimed = jobs.length;
  for (const job of jobs) {
    let result;
    try {
      result = await provider.send({
        channel: job.channel,
        to: job.recipient,
        jobId: job.id,
        idempotencyKey: job.idempotency_key,
        sequenceNo: job.sequence_no,
      });
      if (!result || result.accepted !== true || typeof result.providerMessageId !== "string" || !result.providerMessageId) {
        const e = new Error("invalid_provider_response"); e.code = "invalid_provider_response"; e.retryable = true; throw e;
      }
    } catch (error) {
      const code = safeCode(error?.code);
      try {
        const failure = await followUps.recordFailure(job.id, job.lease_token, { code, retryable: error?.retryable === true, now: now() });
        if (failure.requeued) summary.retryScheduled += 1; else summary.failed += 1;
      } catch { summary.errors.push("failure_recording_failed"); }
      summary.errors.push(code);
      continue;
    }
    try {
      const recorded = await followUps.recordAccepted(job.id, job.lease_token, { providerId: "mock-follow-up", providerMessageId: result.providerMessageId, now: now() });
      if (recorded?.accepted !== true || recorded?.delivered !== false) {
        summary.errors.push("acceptance_recording_failed");
        continue;
      }
      summary.accepted += 1;
    } catch {
      // Provider acceptance may have happened, but never claim it was recorded.
      summary.errors.push("acceptance_recording_failed");
      continue;
    }
    // Only the explicitly simulated provider can return this test receipt.
    if (typeof provider.getDeliveryStatus === "function") {
      try {
        const receipt = await provider.getDeliveryStatus(result.providerMessageId);
        if (receipt?.status === "delivered") {
          const recorded = await followUps.recordDelivery(job.id, { delivered: true, now: now() });
          if (recorded.matched) summary.delivered += 1;
        } else if (receipt?.status === "failed") {
          const recorded = await followUps.recordDelivery(job.id, { delivered: false, code: safeCode(receipt.code), now: now() });
          if (recorded.matched) summary.failed += 1;
        }
      } catch { summary.errors.push("mock_receipt_failed"); }
    }
  }
  return summary;
}

// Test-only provider: no network access and no external side effects.
export class MockFollowUpProvider {
  simulated = true;
  #messages = new Map();
  #receipts = new Map();
  async send(request) {
    const prior = this.#messages.get(request.idempotencyKey);
    if (prior) return { accepted: true, providerMessageId: prior };
    const id = `mock_fu_${this.#messages.size + 1}`;
    this.#messages.set(request.idempotencyKey, id);
    this.#receipts.set(id, "delivered");
    return { accepted: true, providerMessageId: id };
  }
  async getDeliveryStatus(id) { return { status: this.#receipts.get(id) ?? "pending" }; }
  get messageCount() { return this.#messages.size; }
}
