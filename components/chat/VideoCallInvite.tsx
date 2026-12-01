"use client";

import { useState, type FormEvent } from "react";
import { FaVideo } from "react-icons/fa";
import VideoCallStage from "@/components/chat/VideoCallStage";

interface InviteCall {
  roomId: string;
  ticket: string;
  participantId: string;
  role: "agent" | "guest";
}

export default function VideoCallInvite({ inviteToken }: { inviteToken: string }) {
  const [name, setName] = useState("");
  const [call, setCall] = useState<InviteCall | null>(null);
  const [error, setError] = useState("");
  const [joining, setJoining] = useState(false);

  const joinCall = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setJoining(true);
    setError("");
    try {
      const permissionStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      permissionStream.getTracks().forEach(track => track.stop());
      const response = await fetch("/api/chat/video-invites/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteToken, displayName: name }),
      });
      const data = await response.json() as InviteCall & { error?: { code?: string } };
      if (!response.ok || !data.ticket || !data.participantId || !data.roomId) {
        throw new Error(data.error?.code === "VIDEO_CALL_INVITE_INVALID"
          ? "This invite has expired or has already been used."
          : "Could not join this video call.");
      }
      setCall(data);
    } catch (joinError) {
      setError(joinError instanceof Error ? joinError.message : "Could not join this video call.");
    } finally {
      setJoining(false);
    }
  };

  if (call) {
    return (
      <main className="fixed inset-0 z-[1200] bg-slate-950 p-2 sm:p-5">
        <VideoCallStage
          ticket={call.ticket}
          participantId={call.participantId}
          roomId={call.roomId}
          role={call.role}
          onEnd={() => setCall(null)}
        />
      </main>
    );
  }

  return (
    <main className="fixed inset-0 z-[1200] overflow-y-auto bg-gradient-to-br from-[#0B302B] via-[#103B35] to-[#071B18]">
      <div className="grid min-h-full place-items-center p-4 sm:p-8">
        <form onSubmit={joinCall} className="w-full max-w-xl rounded-3xl border border-white/70 bg-white p-7 shadow-[0_32px_100px_rgba(0,0,0,0.35)] sm:p-10">
          <div className="mb-7 flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F7B84B] text-xl text-[#103B35]">
              <FaVideo aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-extrabold tracking-wide text-slate-950">URBAN CRUISE</p>
              <p className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-800">Video concierge</p>
            </div>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">Join the video call</h1>
          <p className="mt-3 text-base leading-7 text-slate-600">Enter your name to join the call with your travel expert.</p>
          <label className="mt-6 block">
            <span className="text-sm font-semibold text-slate-800">Your name</span>
            <input required minLength={1} maxLength={120} value={name} onChange={event => setName(event.target.value)} autoComplete="name" placeholder="Enter your name" className="mt-2 h-14 w-full rounded-xl border border-slate-300 bg-slate-50 px-4 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-700 focus:ring-4 focus:ring-emerald-900/10" />
          </label>
          <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-sm font-semibold text-emerald-950">Recording information</p>
            <p className="mt-1 text-sm leading-6 text-emerald-900">
              An agent may start recording during the call. The indicator stays visible, and the recording is saved on the recorder&apos;s device.
            </p>
          </div>
          {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}
          <button type="submit" disabled={joining} className="mt-7 h-14 w-full rounded-xl bg-[#103B35] text-base font-bold text-white transition hover:bg-[#0B302B] disabled:cursor-wait disabled:opacity-60">
            {joining ? "Joining..." : "Join video call"}
          </button>
        </form>
      </div>
    </main>
  );
}
