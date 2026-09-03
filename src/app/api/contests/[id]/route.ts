import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/session";

async function findOwnedContest(id: string, userId: string) {
  return prisma.contest.findFirst({
    where: { id, userId },
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { userId, error } = await requireUserId();
  if (error) return error;

  const { id } = await params;

  try {
    const existing = await findOwnedContest(id, userId!);
    if (!existing) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }

    const body = await request.json();
    const title = body.title != null ? String(body.title).trim() : existing.title;
    const platform =
      body.platform != null
        ? String(body.platform).trim() || null
        : existing.platform;
    const url =
      body.url != null ? String(body.url).trim() || null : existing.url;
    const notes =
      body.notes != null ? String(body.notes).trim() || null : existing.notes;
    const startsAt =
      body.startsAt != null ? new Date(String(body.startsAt)) : existing.startsAt;

    if (!title) {
      return NextResponse.json({ error: "Title is required." }, { status: 400 });
    }

    if (Number.isNaN(startsAt.getTime())) {
      return NextResponse.json(
        { error: "A valid start date and time is required." },
        { status: 400 },
      );
    }

    if (url) {
      try {
        new URL(url);
      } catch {
        return NextResponse.json(
          { error: "Please enter a valid contest URL." },
          { status: 400 },
        );
      }
    }

    const contest = await prisma.contest.update({
      where: { id },
      data: { title, platform, url, notes, startsAt },
    });

    return NextResponse.json(contest);
  } catch {
    return NextResponse.json(
      { error: "Failed to update contest." },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { userId, error } = await requireUserId();
  if (error) return error;

  const { id } = await params;

  try {
    const existing = await findOwnedContest(id, userId!);
    if (!existing) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }

    await prisma.contest.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: "Failed to delete contest." },
      { status: 500 },
    );
  }
}
