"use client";

import { useEffect, useState, type FormEvent } from "react";
import { io, type Socket } from "socket.io-client";
import {
  FaArrowRight,
  FaCircle,
  FaComments,
  FaHeadset,
  FaLock,
  FaShieldAlt,
  FaTimes,
  FaVideo,
} from "react-icons/fa";
import VideoCallStage from "@/components/chat/VideoCallStage";
import type { VideoCallMessage } from "@/components/chat/VideoCallStage";

interface Agent {
  id: string;
  username: string;
  displayName: string;
  locationSlug: string | null;
}

interface IncomingVideoCall {
  sessionId: number;
  locationSlug: string;
  name: string;
  email: string;
  phone: string;
  scheduledAt?: string;
  roomId?: string;
}

interface AgentConversation {
  id: number;
  location_slug: string;
  agent_chat_status: "waiting" | "active";
  assigned_agent_id: number | null;
  assigned_agent_name: string | null;
  last_message: string | null;
  last_message_type: "user" | "assistant" | "agent" | null;
  last_activity_at: string;
}

interface ConversationMessage {
  id: string;
  author: "user" | "assistant" | "agent";
  text: string;
  createdAt: string;
}

interface VideoCallRecord {
  roomId: string;
  sessionId: number;
  locationSlug: string;
  status: "active" | "ended";
  createdAt: string;
  endedAt: string | null;
  expiresAt: string;
  lastMessage: string | null;
}

type QueueConnection = "connecting" | "connected" | "disconnected" | "error";

export default function AgentInbox() {
  const [agent, setAgent] = useState<Agent | null>(null);
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [queueConnection, setQueueConnection] = useState<QueueConnection>("connecting");
  const [queueError, setQueueError] = useState("");
  const [incomingVideoCall, setIncomingVideoCall] = useState<IncomingVideoCall | null>(null);
  const [rescheduledVideoCall, setRescheduledVideoCall] = useState<IncomingVideoCall | null>(null);
  const [acceptingCall, setAcceptingCall] = useState(false);
  const [callAcceptError, setCallAcceptError] = useState("");
  const [inVideoCall, setInVideoCall] = useState(false);
  const [callTicket, setCallTicket] = useState("");
  const [callParticipantId, setCallParticipantId] = useState("");
  const [callRoomId, setCallRoomId] = useState("");
  const [transcriptRoomId, setTranscriptRoomId] = useState("");
  const [callTranscript, setCallTranscript] = useState<VideoCallMessage[]>([]);
  const [transcriptLoading, setTranscriptLoading] = useState(false);
  const [transcriptError, setTranscriptError] = useState("");
  const [conversations, setConversations] = useState<AgentConversation[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(true);
  const [conversationsError, setConversationsError] = useState("");
  const [selectedConversation, setSelectedConversation] = useState<AgentConversation | null>(null);
  const [conversationMessages, setConversationMessages] = useState<ConversationMessage[]>([]);
  const [conversationLoading, setConversationLoading] = useState(false);
  const [conversationError, setConversationError] = useState("");
  const [replyText, setReplyText] = useState("");
  const [conversationActionLoading, setConversationActionLoading] = useState(false);
  const [videoCallRecords, setVideoCallRecords] = useState<VideoCallRecord[]>([]);
  const [locationCounts, setLocationCounts] = useState<Array<{ location_slug: string; conversation_count: number }>>([]);
  const [selectedLocation, setSelectedLocation] = useState("all");
  const [videoCallRecordsLoading, setVideoCallRecordsLoading] = useState(true);
  const [videoCallRecordsError, setVideoCallRecordsError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/agent/auth", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) return null;
        if (!response.ok) throw new Error("Could not load agent session.");
        return response.json() as Promise<{ agent: Agent }>;
      })
      .then(data => {
        if (!active || !data) return;
        setAgent(data.agent);
        setSelectedLocation(data.agent.locationSlug ?? "all");
      })
      .catch(error => {
        if (active) setAuthError(error instanceof Error ? error.message : "Could not load agent session.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const signIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSigningIn(true);
    setAuthError("");
    try {
      const response = await fetch("/api/agent/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await response.json() as { agent?: Agent };
      if (!response.ok || !data.agent) {
        throw new Error(response.status === 401
          ? "Username or password is incorrect."
          : "Could not sign in. Please try again.");
      }
      setAgent(data.agent);
      setSelectedLocation(data.agent.locationSlug ?? "all");
      setPassword("");
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Could not sign in.");
    } finally {
      setSigningIn(false);
    }
  };

  useEffect(() => {
    if (!agent) return;

    let active = true;
    let socket: Socket | null = null;
    void (async () => {
      try {
        const response = await fetch("/api/agent/video-realtime-ticket", {
          method: "POST",
          cache: "no-store",
        });
        const data = await response.json() as { ticket?: string };
        if (!response.ok || !data.ticket) throw new Error("Could not authenticate the agent call queue.");
        if (!active) return;

        socket = io(process.env.NEXT_PUBLIC_CHAT_REALTIME_URL || "http://localhost:5002", {
          auth: { ticket: data.ticket },
          transports: ["websocket", "polling"],
        });
        socket.on("connect", () => {
          if (!active) return;
          setQueueConnection("connected");
          setQueueError("");
        });
        socket.on("disconnect", () => {
          if (!active) return;
          setQueueConnection("disconnected");
          setQueueError("Connection to the live call queue was lost. Reconnecting...");
        });
        socket.on("connect_error", error => {
          if (!active) return;
          setQueueConnection("error");
          setQueueError(error.message === "UNAUTHORIZED"
            ? "The call queue rejected its secure ticket. Confirm CHATBOT_REALTIME_SECRET matches in the web app and realtime service, then restart both."
            : "Could not connect to the live call queue. Check that the realtime service is running.");
          console.error("Agent realtime connection failed:", error.message);
        });
        socket.on("video:incoming", (incoming: IncomingVideoCall) => {
          if (!active) return;
          setCallAcceptError("");
          setIncomingVideoCall(incoming);
        });
        socket.on("video:rescheduled", (incoming: IncomingVideoCall) => {
          if (!active) return;
          setIncomingVideoCall(current =>
            current?.sessionId === incoming.sessionId ? incoming : current,
          );
          setRescheduledVideoCall(incoming);
        });
      } catch (error) {
        if (active) {
          setQueueConnection("error");
          setQueueError(error instanceof Error ? error.message : "Could not connect to the live call queue.");
        }
      }
    })();

    return () => {
      active = false;
      socket?.disconnect();
    };
  }, [agent]);

  useEffect(() => {
    if (!agent) return;
    let active = true;

    const refreshInbox = async () => {
      try {
        const [conversationResponse, videoResponse] = await Promise.all([
          fetch(`/api/agent/conversations?location=${encodeURIComponent(selectedLocation)}`, { cache: "no-store" }),
          fetch(`/api/agent/video-calls?location=${encodeURIComponent(selectedLocation)}`, { cache: "no-store" }),
        ]);
        const conversationData = await conversationResponse.json() as {
          conversations?: AgentConversation[];
          locationCounts?: Array<{ location_slug: string; conversation_count: number }>;
          error?: { message?: string };
        };
        const videoData = await videoResponse.json() as {
          calls?: VideoCallRecord[];
          error?: { message?: string };
        };
        if (!active) return;
        if (!conversationResponse.ok || !conversationData.conversations) {
          throw new Error(conversationData.error?.message || "Could not load 24×7 chats.");
        }
        setConversations(conversationData.conversations);
        setLocationCounts(conversationData.locationCounts ?? []);
        setConversationsError("");
        if (videoResponse.ok && videoData.calls) {
          setVideoCallRecords(videoData.calls);
          setVideoCallRecordsError("");
        } else {
          setVideoCallRecordsError(videoData.error?.message || "Could not load video-call records.");
        }
      } catch (error) {
        if (!active) return;
        setConversationsError(error instanceof Error ? error.message : "Could not load 24×7 chats.");
      } finally {
        if (active) {
          setConversationsLoading(false);
          setVideoCallRecordsLoading(false);
        }
      }
    };

    void refreshInbox();
    const interval = window.setInterval(() => void refreshInbox(), 5000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [agent, selectedLocation]);

  useEffect(() => {
    if (!transcriptRoomId) return;
    let active = true;
    void fetch(`/api/agent/video-rooms/${encodeURIComponent(transcriptRoomId)}/messages`, {
      cache: "no-store",
    })
      .then(async response => {
        const data = await response.json() as { messages?: VideoCallMessage[] };
        if (!response.ok || !data.messages) throw new Error("Could not load the video-call transcript.");
        if (active) setCallTranscript(data.messages);
      })
      .catch(error => {
        if (active) setTranscriptError(error instanceof Error ? error.message : "Could not load the transcript.");
      })
      .finally(() => {
        if (active) setTranscriptLoading(false);
      });
    return () => { active = false; };
  }, [transcriptRoomId]);

  const acceptCall = async () => {
    if (!incomingVideoCall?.roomId || acceptingCall) return;
    setAcceptingCall(true);
    setCallAcceptError("");
    try {
      const permissionStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      permissionStream.getTracks().forEach(track => track.stop());
      const response = await fetch(`/api/agent/video-rooms/${encodeURIComponent(incomingVideoCall.roomId)}/ticket`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await response.json() as { ticket?: string; participantId?: string };
      if (!response.ok || !data.ticket || !data.participantId) throw new Error("Could not join this video call.");
      setCallTicket(data.ticket);
      setCallParticipantId(data.participantId);
      setCallRoomId(incomingVideoCall.roomId);
      setInVideoCall(true);
      setIncomingVideoCall(null);
    } catch (error) {
      setCallAcceptError(error instanceof Error && error.name === "NotAllowedError"
        ? "Camera and microphone permission are required to accept the call."
        : error instanceof Error ? error.message : "Could not accept the call.");
    } finally {
      setAcceptingCall(false);
    }
  };

  const openConversation = async (conversation: AgentConversation) => {
    setSelectedConversation(conversation);
    setConversationMessages([]);
    setConversationError("");
    setConversationLoading(true);
    try {
      const response = await fetch(`/api/agent/conversations/${conversation.id}`, { cache: "no-store" });
      const data = await response.json() as {
        messages?: ConversationMessage[];
        error?: { message?: string };
      };
      if (!response.ok || !data.messages) {
        throw new Error(data.error?.message || "Could not load this conversation.");
      }
      setConversationMessages(data.messages);
    } catch (error) {
      setConversationError(error instanceof Error ? error.message : "Could not load this conversation.");
    } finally {
      setConversationLoading(false);
    }
  };

  const sendConversationReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedConversation || !replyText.trim() || conversationActionLoading) return;
    setConversationActionLoading(true);
    setConversationError("");
    try {
      const response = await fetch(`/api/agent/conversations/${selectedConversation.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: replyText.trim() }),
      });
      const data = await response.json() as {
        message?: ConversationMessage;
        error?: { message?: string };
      };
      if (!response.ok || !data.message) {
        throw new Error(data.error?.message || "Could not send the reply.");
      }
      setConversationMessages(current => [...current, data.message!]);
      setReplyText("");
      setConversations(current => current.map(conversation =>
        conversation.id === selectedConversation.id
          ? { ...conversation, agent_chat_status: "active", assigned_agent_id: agent?.id ? Number(agent.id) : conversation.assigned_agent_id, last_message: data.message!.text, last_message_type: "agent", last_activity_at: new Date().toISOString() }
          : conversation,
      ));
    } catch (error) {
      setConversationError(error instanceof Error ? error.message : "Could not send the reply.");
    } finally {
      setConversationActionLoading(false);
    }
  };

  const closeConversation = async () => {
    if (!selectedConversation || conversationActionLoading) return;
    setConversationActionLoading(true);
    setConversationError("");
    try {
      const response = await fetch(`/api/agent/conversations/${selectedConversation.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "closed" }),
      });
      const data = await response.json() as { ok?: boolean; error?: { message?: string } };
      if (!response.ok || !data.ok) {
        throw new Error(data.error?.message || "Could not close this conversation.");
      }
      setConversations(current => current.filter(conversation => conversation.id !== selectedConversation.id));
      setSelectedConversation(null);
    } catch (error) {
      setConversationError(error instanceof Error ? error.message : "Could not close this conversation.");
    } finally {
      setConversationActionLoading(false);
    }
  };

  const endVideoCall = () => {
    if (callRoomId) {
      setTranscriptRoomId(callRoomId);
      setTranscriptLoading(true);
      setTranscriptError("");
      setCallTranscript([]);
    }
    setInVideoCall(false);
    setIncomingVideoCall(null);
    setCallTicket("");
    setCallParticipantId("");
    setCallRoomId("");
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f3f5ef] text-[#173c36]">
        <div className="flex items-center gap-3 text-sm font-medium">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#a5c947]" />
          Preparing your support desk...
        </div>
      </main>
    );
  }

  if (!agent) {
    return (
      <main className="min-h-screen bg-[#f3f5ef] p-4 text-[#153b35] sm:p-8">
        <div className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-6xl overflow-hidden rounded-[2rem] bg-white shadow-[0_30px_90px_-40px_rgba(16,59,53,0.35)] lg:grid-cols-[1.05fr_0.95fr]">
          <section className="relative flex min-h-64 flex-col justify-between overflow-hidden bg-[#103b35] p-8 text-white sm:p-12">
            <div className="absolute -right-20 -top-24 h-72 w-72 rounded-full border border-white/10" />
            <div className="absolute -right-4 -top-8 h-44 w-44 rounded-full border border-[#c9e36a]/25" />
            <div className="relative flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#c9e36a] text-xl text-[#103b35]">
                <FaHeadset />
              </span>
              <span>
                <span className="block text-sm font-extrabold tracking-[0.18em]">URBAN CRUISE</span>
                <span className="mt-0.5 block text-[10px] font-semibold tracking-[0.2em] text-white/55">AGENT WORKSPACE</span>
              </span>
            </div>
            <div className="relative mt-12 max-w-md">
              <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#c9e36a]">A better journey starts here</p>
              <h1 className="mt-4 text-4xl font-semibold leading-[1.12] tracking-tight sm:text-5xl">
                Make every conversation feel effortless.
              </h1>
              <p className="mt-5 max-w-sm text-sm leading-6 text-white/70">
                Welcome to your calm, connected space for helping travellers plan what comes next.
              </p>
            </div>
            <div className="relative mt-12 flex flex-wrap gap-2">
              <span className="rounded-full border border-white/15 bg-white/5 px-3 py-2 text-xs text-white/80">Live video support</span>
              <span className="rounded-full border border-white/15 bg-white/5 px-3 py-2 text-xs text-white/80">Private by design</span>
            </div>
          </section>

          <section className="flex items-center justify-center px-6 py-10 sm:px-12">
            <form onSubmit={signIn} className="w-full max-w-sm space-y-6">
              <div>
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#eef4df] text-xl text-[#426642]">
                  <FaLock />
                </span>
                <p className="mt-7 text-xs font-bold uppercase tracking-[0.2em] text-[#64806d]">Secure access</p>
                <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[#153b35]">Sign in to your desk</h2>
                <p className="mt-2 text-sm leading-6 text-slate-500">Use your agent credentials to receive video-call requests.</p>
              </div>
              {authError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{authError}</p>}
              <label className="block text-sm font-semibold text-slate-700">
                Username
                <input
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="username"
                  required
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-[#fbfcfa] px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#739447] focus:ring-4 focus:ring-[#739447]/10"
                  placeholder="Your agent username"
                />
              </label>
              <label className="block text-sm font-semibold text-slate-700">
                Password
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  minLength={12}
                  required
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-[#fbfcfa] px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#739447] focus:ring-4 focus:ring-[#739447]/10"
                  placeholder="Enter your password"
                />
              </label>
              <button type="submit" disabled={signingIn} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#103b35] px-4 py-3.5 text-sm font-bold text-white transition hover:bg-[#185349] disabled:cursor-wait disabled:opacity-60">
                {signingIn ? "Signing in..." : "Enter agent workspace"}
                {!signingIn && <FaArrowRight aria-hidden="true" />}
              </button>
              <p className="flex items-center justify-center gap-2 text-xs text-slate-400">
                <FaShieldAlt aria-hidden="true" />
                Your support workspace is protected
              </p>
            </form>
          </section>
        </div>
      </main>
    );
  }

  const queueStatus = {
    connecting: {
      label: "Connecting",
      dot: "bg-amber-400",
      pill: "bg-amber-50 text-amber-800",
    },
    connected: {
      label: "Queue is live",
      dot: "bg-emerald-500",
      pill: "bg-emerald-50 text-emerald-800",
    },
    disconnected: {
      label: "Connection lost",
      dot: "bg-orange-500",
      pill: "bg-orange-50 text-orange-800",
    },
    error: {
      label: "Needs attention",
      dot: "bg-rose-500",
      pill: "bg-rose-50 text-rose-800",
    },
  }[queueConnection];

  return (
    <main className="min-h-screen bg-[#f3f5ef] text-[#183d36]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-[#103b35] px-5 py-6 text-white lg:flex">
        <div className="flex items-center gap-3 px-2">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#c9e36a] text-xl text-[#103b35]">
            <FaHeadset />
          </span>
          <span>
            <span className="block text-sm font-extrabold tracking-[0.16em]">URBAN CRUISE</span>
            <span className="mt-0.5 block text-[10px] font-semibold tracking-[0.2em] text-white/50">AGENT WORKSPACE</span>
          </span>
        </div>

        <div className="mt-12 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">Workspace</div>
        <nav aria-label="Agent workspace" className="mt-3 space-y-1">
          <div aria-current="page" className="flex items-center gap-3 rounded-xl bg-white/10 px-3 py-3 text-sm font-semibold text-white">
            <FaComments className="text-[#c9e36a]" />
            Agent inbox
            <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#c9e36a]" />
          </div>
        </nav>

        <div className="mt-auto rounded-2xl border border-white/10 bg-white/[0.06] p-4">
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-white/55">
            <FaCircle className={`text-[7px] ${queueStatus.dot}`} />
            Call desk
          </div>
          <p className="mt-3 text-sm font-semibold">{queueStatus.label}</p>
          <p className="mt-1 text-xs leading-5 text-white/55">
            {queueConnection === "connected"
              ? "You’re ready to welcome the next traveller."
              : queueError || "Connecting to the secure request queue."}
          </p>
        </div>

        <div className="mt-5 flex items-center gap-3 border-t border-white/10 px-2 pt-5">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#dfe9c7] text-sm font-bold text-[#264c3e]">
            {agent.displayName.slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{agent.displayName}</span>
            <span className="mt-0.5 block text-xs text-white/50">Travel support</span>
          </span>
        </div>
      </aside>

      <div className="min-h-screen lg:pl-64">
        <header className="sticky top-0 z-20 flex min-h-[76px] items-center justify-between border-b border-[#e5e9df] bg-[#fbfcf9]/90 px-4 backdrop-blur-xl sm:px-7 lg:px-10">
          <div className="flex items-center gap-3 lg:hidden">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#103b35] text-lg text-[#c9e36a]"><FaHeadset /></span>
            <span className="text-xs font-extrabold tracking-[0.14em]">URBAN CRUISE</span>
          </div>
          <div className="hidden text-sm text-slate-500 lg:block">
            Support workspace <span className="mx-2 text-slate-300">/</span><span className="font-semibold text-[#183d36]">Agent inbox</span>
          </div>
          <div className="ml-auto flex items-center gap-3 sm:gap-4">
            <span className={`inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold ${queueStatus.pill}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${queueStatus.dot}`} />
              <span className="hidden sm:inline">{queueStatus.label}</span>
              <span className="sm:hidden">{queueConnection === "connected" ? "Online" : "Offline"}</span>
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#dfe9c7] text-sm font-bold text-[#264c3e]">
              {agent.displayName.slice(0, 1).toUpperCase()}
            </span>
          </div>
        </header>

        <div className="mx-auto max-w-[1480px] px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
          <section className="mb-7 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#758a5b]">Your support desk</p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#183d36] sm:text-[2.6rem]">
                Good to have you here, {agent.displayName.split(" ")[0]}.
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-slate-500">
                Make the next traveller’s plan feel a little easier.
              </p>
              <p className="mt-2 text-sm font-medium text-[#526b48]">
                {agent.locationSlug
                  ? `Assigned city: ${agent.locationSlug.replace(/-/g, " ")} · ${
                    locationCounts.find((item) => item.location_slug === agent.locationSlug)?.conversation_count ?? 0
                  } open chats`
                  : "No city assigned. Ask an administrator to assign your city before handling chats or calls."}
              </p>
            </div>
          </section>

          {queueError && (
            <div role="alert" className="mb-6 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-900">
              <FaCircle className="mt-1 shrink-0 text-[8px] text-rose-500" />
              <p className="leading-6">{queueError}</p>
            </div>
          )}

          <section className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.85fr)]">
            <article className="rounded-[1.6rem] border border-[#e3e8de] bg-white p-5 shadow-[0_14px_38px_-32px_rgba(23,54,46,0.35)] sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.19em] text-[#829176]">The live desk</p>
                  <h2 className="mt-2 text-xl font-semibold text-[#183d36]">Incoming conversations</h2>
                  <p className="mt-1 text-sm text-slate-500">Video requests will appear as soon as a traveller calls.</p>
                </div>
                <span className={`inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold ${queueStatus.pill}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${queueStatus.dot}`} />
                  {queueStatus.label}
                </span>
              </div>
              <div className="mt-6 flex min-h-[235px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#dce4d6] bg-[#f8faf6] px-5 py-8 text-center">
                {conversationsLoading ? (
                  <>
                    <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#a5c947]" />
                    <p className="mt-3 text-sm text-slate-500">Loading 24×7 chats...</p>
                  </>
                ) : conversationsError ? (
                  <p role="alert" className="max-w-sm text-sm text-rose-700">{conversationsError}</p>
                ) : conversations.length === 0 ? (
                  <>
                    <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#eaf1dd] text-2xl text-[#52704e]">
                      <FaHeadset />
                    </span>
                    <h3 className="mt-4 text-base font-semibold text-[#29483e]">
                      {queueConnection === "connected" ? "Your queue is clear" : "Your call desk is getting ready"}
                    </h3>
                    <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">
                      {queueConnection === "connected"
                        ? "You’re all caught up. New 24×7 chats will arrive here automatically."
                        : queueError || "Connecting to the secure call queue. Incoming requests will show as soon as you’re online."}
                    </p>
                  </>
                ) : (
                  <div className="max-h-[290px] w-full space-y-3 overflow-y-auto text-left">
                    {conversations.map(conversation => (
                      <button
                        type="button"
                        key={conversation.id}
                        onClick={() => void openConversation(conversation)}
                        className="w-full rounded-2xl border border-[#dde4d6] bg-white p-4 text-left transition hover:border-[#aabd78] hover:bg-[#fbfcf8]"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-bold text-[#29483e]">
                              {conversation.agent_chat_status === "waiting" ? "Waiting chat" : "Active chat"} · #{conversation.id}
                            </p>
                            <p className="mt-1 text-xs text-slate-500">{conversation.location_slug}</p>
                          </div>
                          <time className="shrink-0 text-[10px] text-slate-400">
                            {new Date(conversation.last_activity_at).toLocaleString()}
                          </time>
                        </div>
                        {conversation.last_message && (
                          <p className="mt-3 line-clamp-2 text-sm text-slate-600">{conversation.last_message}</p>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </article>

            <article className="rounded-[1.6rem] border border-[#e3e8de] bg-white p-5 shadow-[0_14px_38px_-32px_rgba(23,54,46,0.35)] sm:p-7">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.19em] text-[#829176]">Video support</p>
                  <h2 className="mt-1 text-lg font-semibold text-[#183d36]">Recent video-call chats</h2>
                </div>
              </div>
              {videoCallRecordsLoading ? (
                <p className="mt-5 text-sm text-slate-500">Loading video-call records...</p>
              ) : videoCallRecordsError ? (
                <p role="alert" className="mt-5 text-sm text-rose-700">{videoCallRecordsError}</p>
              ) : videoCallRecords.length === 0 ? (
                <p className="mt-5 rounded-xl bg-[#f8faf6] px-4 py-6 text-center text-sm text-slate-500">
                  No video-call chat records are available yet.
                </p>
              ) : (
                <div className="mt-5 max-h-[290px] space-y-3 overflow-y-auto">
                  {videoCallRecords.map(record => (
                    <button
                      type="button"
                      key={record.roomId}
                      onClick={() => {
                        setTranscriptRoomId(record.roomId);
                        setTranscriptLoading(true);
                        setTranscriptError("");
                        setCallTranscript([]);
                      }}
                      className="w-full rounded-2xl border border-[#dde4d6] p-4 text-left transition hover:border-[#aabd78]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm font-bold text-[#29483e]">Video chat · {record.locationSlug}</p>
                        <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${record.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                          {record.status === "active" ? "Active" : "Ended"}
                        </span>
                      </div>
                      <time className="mt-2 block text-xs text-slate-500">{new Date(record.createdAt).toLocaleString()}</time>
                      {record.lastMessage && <p className="mt-3 line-clamp-2 text-sm text-slate-600">{record.lastMessage}</p>}
                    </button>
                  ))}
                </div>
              )}
            </article>
          </section>

        </div>
      </div>

      {rescheduledVideoCall && (
        <div
          role="status"
          className="fixed right-4 top-4 z-[110] flex w-[calc(100%-2rem)] max-w-md items-start justify-between gap-4 rounded-2xl border border-emerald-200 bg-white p-4 text-[#183d36] shadow-xl sm:right-6 sm:top-6"
        >
          <div>
            <p className="text-sm font-bold">Scheduled video call updated</p>
            <p className="mt-1 text-sm text-slate-600">
              {rescheduledVideoCall.name}
              {rescheduledVideoCall.scheduledAt
                ? ` · ${new Date(rescheduledVideoCall.scheduledAt).toLocaleString()}`
                : ""}
            </p>
          </div>
          <button
            type="button"
            aria-label="Dismiss update"
            onClick={() => setRescheduledVideoCall(null)}
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
          >
            <FaTimes />
          </button>
        </div>
      )}

      {/* INCOMING CALL POPUP */}
      {incomingVideoCall && !inVideoCall && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#09231f]/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[1.75rem] border border-white/60 bg-[#fbfcf9] p-6 text-[#183d36] shadow-2xl sm:p-8">
            <div className="flex items-start justify-between">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#eaf1dd] text-xl text-[#52704e]">
                <FaVideo className={incomingVideoCall.scheduledAt ? "" : "animate-pulse"} />
              </span>
              <span className="rounded-full bg-[#edf4df] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.15em] text-[#52704e]">
                {incomingVideoCall.scheduledAt ? "Scheduled request" : "Live request"}
              </span>
            </div>
            <h2 className="mt-6 text-2xl font-semibold tracking-tight">
              {incomingVideoCall.scheduledAt ? "A traveller has a plan" : "A traveller is calling"}
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              {incomingVideoCall.scheduledAt
                ? `${incomingVideoCall.name} requested a video call.`
                : `${incomingVideoCall.name} is ready to speak with a travel expert.`}
            </p>
            {incomingVideoCall.scheduledAt && (
              <p className="mt-4 rounded-xl bg-[#f0f3e8] px-4 py-3 text-sm font-semibold text-[#29483e]">
                {new Date(incomingVideoCall.scheduledAt).toLocaleString()}
              </p>
            )}
            <p className="mt-3 text-sm text-slate-500">{incomingVideoCall.phone}</p>
            {callAcceptError && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{callAcceptError}</p>}
            <div className="mt-7 flex justify-end gap-3">
              <button onClick={() => { setIncomingVideoCall(null); setCallAcceptError(""); }} className="rounded-xl px-4 py-3 text-sm font-semibold text-slate-500 transition hover:bg-slate-100">
                {incomingVideoCall.scheduledAt ? "Close" : "Decline"}
              </button>
              {!incomingVideoCall.scheduledAt && incomingVideoCall.roomId && (
                <button onClick={acceptCall} disabled={acceptingCall} className="flex items-center gap-2 rounded-xl bg-[#103b35] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#185349] disabled:cursor-wait disabled:opacity-60">
                  {acceptingCall ? "Connecting..." : "Accept"}
                  {!acceptingCall && <FaArrowRight aria-hidden="true" />}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE VIDEO CALL SCREEN */}
      {inVideoCall && callTicket && callParticipantId && callRoomId && (
        <div className="fixed inset-0 z-[100] bg-slate-950 p-2 sm:p-5">
          <VideoCallStage
            ticket={callTicket}
            participantId={callParticipantId}
            roomId={callRoomId}
            role="agent"
            onEnd={endVideoCall}
          />
        </div>
      )}

      {selectedConversation && (
        <div role="dialog" aria-modal="true" aria-labelledby="conversation-title" className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/60 p-4">
          <section className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white text-slate-950 shadow-2xl">
            <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 id="conversation-title" className="font-bold">24×7 chat #{selectedConversation.id}</h2>
                <p className="mt-1 text-xs text-slate-500">{selectedConversation.location_slug} · {selectedConversation.agent_chat_status}</p>
              </div>
              <button type="button" onClick={() => setSelectedConversation(null)} aria-label="Close conversation" className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                <FaTimes />
              </button>
            </header>
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {conversationLoading && <p className="text-sm text-slate-500">Loading messages...</p>}
              {conversationError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{conversationError}</p>}
              {!conversationLoading && !conversationError && conversationMessages.length === 0 && (
                <p className="text-sm text-slate-500">No messages found in this conversation.</p>
              )}
              {conversationMessages.map(message => (
                <article key={message.id} className={`max-w-[85%] rounded-xl p-3 ${message.author === "agent" ? "ml-auto bg-[#103b35] text-white" : "bg-slate-100 text-slate-700"}`}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-bold">{message.author === "agent" ? "You" : message.author === "assistant" ? "Assistant" : "Customer"}</span>
                    <time className="text-[10px] opacity-60">{new Date(message.createdAt).toLocaleString()}</time>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm">{message.text}</p>
                </article>
              ))}
            </div>
            <form onSubmit={sendConversationReply} className="border-t border-slate-200 p-4">
              <div className="flex gap-2">
                <input
                  value={replyText}
                  onChange={event => setReplyText(event.target.value)}
                  maxLength={1000}
                  placeholder="Type a reply..."
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-[#739447]"
                />
                <button type="submit" disabled={conversationActionLoading || !replyText.trim()} className="rounded-xl bg-[#103b35] px-4 text-sm font-bold text-white disabled:opacity-50">
                  Send
                </button>
              </div>
              <button type="button" onClick={() => void closeConversation()} disabled={conversationActionLoading} className="mt-3 text-xs font-semibold text-slate-500 hover:text-slate-800">
                Close conversation
              </button>
            </form>
          </section>
        </div>
      )}

      {transcriptRoomId && (
        <div role="dialog" aria-modal="true" aria-labelledby="call-transcript-title" className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/60 p-4">
          <section className="flex max-h-[80vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white text-slate-950 shadow-2xl">
            <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 id="call-transcript-title" className="font-bold">Video-call chat transcript</h2>
                <p className="mt-1 text-xs text-slate-500">Saved in the agent inbox for 90 days.</p>
              </div>
              <button type="button" onClick={() => setTranscriptRoomId("")} aria-label="Close transcript" className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-600"><FaTimes /></button>
            </header>
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              {transcriptLoading && <p className="text-sm text-slate-500">Loading transcript...</p>}
              {transcriptError && <p role="alert" className="text-sm text-red-700">{transcriptError}</p>}
              {!transcriptLoading && !transcriptError && callTranscript.length === 0 && (
                <p className="text-sm text-slate-500">No chat messages were sent during this call.</p>
              )}
              {callTranscript.map(message => (
                <article key={message.id} className="rounded-xl bg-slate-50 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-bold text-emerald-800">{message.author === "agent" ? "Urban Cruise agent" : "Customer / guest"}</span>
                    <time className="text-[10px] text-slate-400">{new Date(message.createdAt).toLocaleString()}</time>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700">{message.text}</p>
                </article>
              ))}
            </div>
            <footer className="border-t border-slate-200 p-4">
              <button type="button" onClick={() => setTranscriptRoomId("")} className="w-full rounded-xl bg-[#103B35] py-2.5 text-sm font-bold text-white">Close</button>
            </footer>
          </section>
        </div>
      )}
    </main>
  );
}