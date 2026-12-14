# Remove AI Floating Button from Every Page

## Goal
Remove the floating AI assistant button that appears on every page. Keep AI access only through the "Assistant" menu item in the sidebar.

## Changes
**File: `src/routes/c.$slug.tsx`**
1. Remove the `<FloatingAssistant />` render (line 323).
2. Remove the now-unused import on line 14:
   `import { FloatingAssistant } from "@/components/assistant/FloatingAssistant";`

## What stays
- The "Assistant" menu entry in `src/lib/nav.ts` remains unchanged, so AI is still reachable from the sidebar.

## Out of scope
- No changes to the `FloatingAssistant.tsx` component itself (left in place in case it's referenced elsewhere; harmless if unused).
- No permission or role changes.
