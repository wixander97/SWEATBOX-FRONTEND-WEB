import { Badge } from "@/components/ui/badge";
import { classStatusLabel, isOpenGymClass } from "@/lib/classes/schedule";
import type { ApiClass } from "./classes.types";

const STATUS_TONE = {
  Active: "accent",
  Completed: "success",
  Cancelled: "danger",
  Inactive: "neutral",
} as const;

export function ClassStatusBadge({ cls }: { cls: ApiClass }) {
  const status = classStatusLabel(cls);
  return <Badge tone={STATUS_TONE[status]}>{status}</Badge>;
}

/** What kind of class it is: Open Gym, part of a series, or neither. */
export function ClassKindBadges({ cls }: { cls: ApiClass }) {
  return (
    <>
      {isOpenGymClass(cls) && (
        <Badge tone="info" icon="fa-dumbbell">
          Open Gym
        </Badge>
      )}
      {cls.seriesId && (
        <Badge icon="fa-repeat">Recurring</Badge>
      )}
    </>
  );
}
