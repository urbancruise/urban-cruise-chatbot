import { describe, expect, it } from "vitest";
import { canStartRecordingWithoutConsent, canStopRecording } from "./realtime-recording-consent.mjs";

describe("agent recording", () => {
  it("starts without participant approval when requested by an agent", () => {
    expect(canStartRecordingWithoutConsent("agent")).toBe(true);
  });

  it("keeps participant approval for customer- or guest-requested recordings", () => {
    expect(canStartRecordingWithoutConsent("customer")).toBe(false);
    expect(canStartRecordingWithoutConsent("guest")).toBe(false);
  });
});

describe("recording stop ownership", () => {
  it("allows the requester and agents to stop a recording", () => {
    expect(canStopRecording("customer-1", "customer-1", "customer")).toBe(true);
    expect(canStopRecording("customer-1", "agent-1", "agent")).toBe(true);
  });

  it("prevents other non-agent participants from stopping the recording", () => {
    expect(canStopRecording("customer-1", "guest-1", "guest")).toBe(false);
  });
});
