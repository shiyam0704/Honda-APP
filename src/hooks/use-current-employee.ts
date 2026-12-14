import { useQuery } from "@tanstack/react-query";
import { findEmployeeByEmail } from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";

export type CurrentEmployee = {
  id: string;
  name: string;
  designation: string | null;
  dealer_id: string | null;
  location_id: string | null;
};

/**
 * The employee record matching the signed-in user (by e-mail) inside a workspace.
 * Reuses the in-memory authenticated user email from `useWorkspace()` (no redundant
 * `/auth/v1/user` network round-trip) and caches for 30 minutes.
 */
export function useCurrentEmployee(workspaceId: string | undefined) {
  const { user } = useWorkspace();
  const email = user?.email ?? null;

  return useQuery({
    queryKey: ["current-employee", workspaceId, email],
    enabled: !!workspaceId && !!email,
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    queryFn: async (): Promise<CurrentEmployee | null> => {
      const { data } = await findEmployeeByEmail<CurrentEmployee>(
        workspaceId!,
        email!,
        "id, name, designation, dealer_id, location_id",
      );
      return data ?? null;
    },
  });
}
