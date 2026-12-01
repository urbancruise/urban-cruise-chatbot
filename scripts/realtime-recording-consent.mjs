export function canStartRecordingWithoutConsent(role) {
  return role === "agent";
}

export function canStopRecording(requesterId, participantId, participantRole) {
  return participantRole === "agent" || requesterId === participantId;
}
