import { useEffect } from "react";
import { useWorkspace } from "@/hooks/use-workspace";
import { useTheme, type ThemeName, type ColorMode, type ColorSystem } from "@/components/theme-provider";

/**
 * Bridges the current workspace's appearance settings into the ThemeProvider.
 * Mount once, inside the app shell where a workspace slug may be present.
 */
export function WorkspaceAppearance() {
  const { currentWorkspace } = useWorkspace();
  const { applyAppearance } = useTheme();

  useEffect(() => {
    if (!currentWorkspace) return;
    applyAppearance(
      {
        theme: (currentWorkspace.theme as ThemeName | null) ?? "red",
        mode: (currentWorkspace.color_mode as ColorMode | null) ?? "system",
        highContrast: !!currentWorkspace.high_contrast,
        colorSystem: (currentWorkspace.color_system as ColorSystem | null) ?? "single",
      },
      currentWorkspace.slug,
    );
  }, [
    currentWorkspace,
    currentWorkspace?.theme,
    currentWorkspace?.color_mode,
    currentWorkspace?.high_contrast,
    currentWorkspace?.color_system,
    currentWorkspace?.slug,
    applyAppearance,
  ]);

  return null;
}

