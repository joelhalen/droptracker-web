"use server";

import { revalidatePath } from "next/cache";
import { api } from "@/lib/api";
import { getUser, hasGroupPermission } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

async function assertAdmin(groupId: number) {
  const user = await getUser();
  const t = await getT();
  if (!user) throw new Error(t("Forbidden: sign in required."));
  if (!hasGroupPermission(user, groupId, "submissions.review")) {
    throw new Error(t("Forbidden: you do not administer this group."));
  }
}

export async function listManualSubmissions(groupId: number) {
  await assertAdmin(groupId);
  return api.manualSubmissions(groupId);
}

export async function approveManualSubmission(groupId: number, dropId: number) {
  await assertAdmin(groupId);
  const res = await api.approveManualSubmission(groupId, dropId);
  revalidatePath(`/groups/${groupId}/submissions`);
  return res;
}

export async function rejectManualSubmission(groupId: number, dropId: number) {
  await assertAdmin(groupId);
  const res = await api.rejectManualSubmission(groupId, dropId);
  revalidatePath(`/groups/${groupId}/submissions`);
  return res;
}

/** Take back a mistaken approve/reject — the row goes back to pending. */
export async function undoManualSubmission(groupId: number, dropId: number) {
  await assertAdmin(groupId);
  const res = await api.undoManualSubmissionReview(groupId, dropId);
  revalidatePath(`/groups/${groupId}/submissions`);
  return res;
}

/** Approve / reject / undo a held collection log, PB, CA or pet announcement. */
export async function reviewManualEntry(
  groupId: number,
  notificationId: number,
  action: "approve" | "reject" | "undo",
) {
  await assertAdmin(groupId);
  const res = await api.reviewManualEntry(groupId, notificationId, action);
  revalidatePath(`/groups/${groupId}/submissions`);
  return res;
}
