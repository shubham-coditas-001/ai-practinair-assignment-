import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { userCtx } from "@/lib/ctx";
import { requirePageUser } from "@/server/auth/session";
import { getPostmortem, tabLink } from "@/server/postmortem/service";

/** The document lives on its incident; this keeps old and shared links working. */
export default async function PostmortemPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser();
  const { id } = await params;
  const pm = z.uuid().safeParse(id).success ? await getPostmortem(userCtx(user), { id }) : null;
  if (!pm) notFound();
  redirect(tabLink(pm.incident.number));
}
