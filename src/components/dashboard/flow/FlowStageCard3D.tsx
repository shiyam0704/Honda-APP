import { memo } from "react";
import type { LucideIcon } from "lucide-react";
import type { KpiTone } from "@/lib/dashboard";
import type { FlowStageSummary } from "@/lib/flow-dashboard";
import { StageBox } from "@/components/dashboard/StageBox";
import { STAGE_TONES, secondaryLineFor } from "./flow-stage-meta";

interface FlowStageCard3DProps {
  stage: FlowStageSummary;
  icon: LucideIcon;
  tone?: KpiTone;
  selected: boolean;
  loading?: boolean;
  onSelect: () => void;
}

export const FlowStageCard3D = memo(function FlowStageCard3D({
  stage,
  icon,
  tone,
  selected,
  loading,
  onSelect,
}: FlowStageCard3DProps) {
  const secondary = secondaryLineFor(stage);

  return (
    <StageBox
      label={stage.label}
      count={stage.count}
      icon={icon}
      tone={tone ?? STAGE_TONES[stage.key]}
      secondaryText={secondary.text}
      secondaryAlert={secondary.alert}
      selected={selected}
      loading={loading}
      stageKey={stage.key}
      onClick={onSelect}
    />
  );
});
