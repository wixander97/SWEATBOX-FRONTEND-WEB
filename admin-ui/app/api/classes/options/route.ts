import { NextResponse } from "next/server";
import { forwardJson, queryFrom } from "@/lib/api/backend";
import type { ClassSchedule } from "@/lib/class-schedules";
import { toOccurrence, type ClassOccurrence } from "@/lib/workout-occurrences";

/** The largest page the API serves; it clamps anything higher. */
const UPSTREAM_PAGE_SIZE = 500;

/**
 * Class occurrences for the workout form's picker.
 *
 * Reads the paged endpoint rather than `upcoming`, because `upcoming` drops any
 * class that has already started — and a coach writing up this morning's
 * session still needs to attach it.
 *
 * Every page is read. The API sorts oldest first, so stopping after one page
 * silently hid the newest classes once there were more than fit on it. Only
 * the fields the picker uses are passed on, which keeps the full list small.
 */
export async function GET(req: Request) {
  const { search, branchId } = queryFrom(req);
  const items: ClassOccurrence[] = [];

  for (let page = 1; ; page++) {
    const res = await forwardJson("/api/v1/class-schedules/paged", {
      query: {
        page,
        pageSize: UPSTREAM_PAGE_SIZE,
        search,
        branchId,
        isActive: "true",
      },
    });
    // A partial list would look complete, so one failed page fails the request.
    if (!res.ok) return res;

    const body = (await res.json()) as {
      items?: ClassSchedule[];
      totalCount?: number;
    };
    const batch = body.items ?? [];
    items.push(...batch.map(toOccurrence));

    if (
      batch.length === 0 ||
      page * UPSTREAM_PAGE_SIZE >= (body.totalCount ?? 0)
    ) {
      break;
    }
  }

  return NextResponse.json({ items, totalCount: items.length });
}
