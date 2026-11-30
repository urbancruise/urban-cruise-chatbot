import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import VideoCallInvite from "@/components/chat/VideoCallInvite";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const instant = false;

export default async function VideoCallInvitePage(props: {
  params: Promise<{ inviteToken: string }>;
}) {
  await connection();
  const { inviteToken } = await props.params;
  if (!/^[a-f0-9]{64}$/i.test(inviteToken)) notFound();
  return <VideoCallInvite inviteToken={inviteToken} />;
}
