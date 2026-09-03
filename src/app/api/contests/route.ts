import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/session";

type ContestInput = {
  title: string;
  platform: string | null;
  url: string | null;
  startsAt: Date;
  notes: string | null;
};

function parseContestBody(body: {
  title?: unknown;
  platform?: unknown;
  url?: unknown;
  startsAt?: unknown;
  notes?: unknown;
}): { error: string; data?: undefined } | { error?: undefined; data: ContestInput } {
  const title = String(body.title ?? "").trim();
  const platform = body.platform ? String(body.platform).trim() : "";
  const url = body.url ? String(body.url).trim() : "";
  const notes = body.notes ? String(body.notes).trim() : "";
  const startsAt = new Date(String(body.startsAt ?? ""));

  if (!title) {
    return { error: "Title is required." };
  }

  if (Number.isNaN(startsAt.getTime())) {
    return { error: "A valid start date and time is required." };
  }

  if (url) {
    try {
      new URL(url);
    } catch {
      return { error: "Please enter a valid contest URL." };
    }
  }

  return {
    data: {
      title,
      platform: platform || null,
      url: url || null,
      startsAt,
      notes: notes || null,
    },
  };
}

export async function GET() {
  const { userId, error } = await requireUserId();
  if (error) return error;

  const contests = await prisma.contest.findMany({
    where: { userId: userId! },
    orderBy: { startsAt: "asc" },
  });

  return NextResponse.json(contests);
}

export async function POST(request: Request) {
  const { userId, error } = await requireUserId();
  if (error) return error;

  try {
    const parsed = parseContestBody(await request.json());
    if (!parsed.data) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const contest = await prisma.contest.create({
      data: {
        userId: userId!,
        title: parsed.data.title,
        platform: parsed.data.platform,
        url: parsed.data.url,
        startsAt: parsed.data.startsAt,
        notes: parsed.data.notes,
      },
    });

    return NextResponse.json(contest, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Failed to create contest." },
      { status: 500 },
    );
  }
}
