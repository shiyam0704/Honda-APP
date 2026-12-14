import { useMemo } from "react";
import { isCancelledStatus } from "@/lib/record-status";
import { PIPELINE_STAGES, STAGE_LABEL, type PipelineStages, type StageKey } from "@/lib/pipeline-stage";

/**
 * Counts for the rows currently on screen: how many still sit at this stage,
 * how many moved to the immediate next step, and how many jumped further.
 */
export function StageCountChip({
  rows,
  pipeline,
  stage,
  stages,
}: {
  rows: Array<{ id: string; status?: string | null }>;
  pipeline: PipelineStages;
  stage: StageKey;
  /** Downstream stages to count individually; omits the "Later" bucket when given. */
  stages?: StageKey[];
}) {
  const next = PIPELINE_STAGES[PIPELINE_STAGES.indexOf(stage) + 1] as StageKey | undefined;
  const tracked = useMemo(() => stages ?? (next ? [next] : []), [stages, next]);

  const { pending, counts, later } = useMemo(() => {
    let pending = 0;
    let later = 0;
    const counts = new Map<StageKey, number>(tracked.map((s) => [s, 0]));
    for (const r of rows) {
      // Cancelled records are never pending.
      if (isCancelledStatus(r.status)) continue;
      const to = pipeline.movedStage(r.id);
      if (!to) pending += 1;
      else if (counts.has(to)) counts.set(to, (counts.get(to) ?? 0) + 1);
      else later += 1;
    }
    return { pending, counts, later };
  }, [rows, pipeline, tracked]);

  return (
    <div className="text-xs text-muted-foreground">
      Pending {pending}
      {tracked.map((s) => ` · ${STAGE_LABEL[s]} ${counts.get(s) ?? 0}`).join("")}
      {!stages && later > 0 ? ` · Later ${later}` : ""}
    </div>
  );
}
