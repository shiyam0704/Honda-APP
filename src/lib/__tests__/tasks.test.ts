import { describe, it, expect } from "vitest";
import {
  nextDueDate,
  recurrenceLabel,
  bucketOf,
  sortTasks,
  scopeTasks,
  filterTasksForView,
  computeTaskCounts,
  type Task,
} from "../tasks";

const task = (p: Partial<Task>): Task => ({
  id: "1", workspace_id: "w", title: "t", description: null, priority: "medium",
  status: "pending", due_date: null, due_time: null, recurrence: null, department_id: null,
  assigned_to: null, assigned_by: null, created_by: "u1", completed_at: null, created_at: "", ...p,
});

describe("nextDueDate", () => {
  it("daily adds one day", () => expect(nextDueDate({ kind: "daily" }, "2026-09-25")).toBe("2026-09-26"));
  it("weekdays skips the weekend", () =>
    expect(nextDueDate({ kind: "weekdays" }, "2026-09-25")).toBe("2026-09-28"));
  it("weekly picks the next chosen day", () =>
    expect(nextDueDate({ kind: "weekly", days: [1, 4] }, "2026-09-25")).toBe("2026-09-28"));
  it("monthly clamps to the last day of a short month", () =>
    expect(nextDueDate({ kind: "monthly", day: 31 }, "2026-01-31")).toBe("2026-02-28"));
  it("custom weeks", () =>
    expect(nextDueDate({ kind: "custom", every: 2, unit: "week" }, "2026-09-25")).toBe("2026-10-09"));
  it("returns null without a rule", () => expect(nextDueDate(null, "2026-09-25")).toBeNull());
});

describe("recurrenceLabel", () => {
  it("describes weekly days", () =>
    expect(recurrenceLabel({ kind: "weekly", days: [1, 4] })).toBe("Every Mon, Thu"));
  it("handles no rule", () => expect(recurrenceLabel(null)).toBe("Does not repeat"));
});

describe("bucketOf", () => {
  const today = "2026-09-25";
  it("flags overdue", () => expect(bucketOf(task({ due_date: "2026-09-24" }), today)).toBe("overdue"));
  it("flags today", () => expect(bucketOf(task({ due_date: today }), today)).toBe("today"));
  it("flags upcoming", () => expect(bucketOf(task({ due_date: "2026-09-30" }), today)).toBe("upcoming"));
  it("flags undated", () => expect(bucketOf(task({}), today)).toBe("someday"));
  it("flags completed", () => expect(bucketOf(task({ status: "completed" }), today)).toBe("done"));
});

describe("sortTasks", () => {
  it("dated before undated, then priority", () => {
    const rows = [task({ id: "a" }), task({ id: "b", due_date: "2026-09-26", priority: "low" }),
      task({ id: "c", due_date: "2026-09-26", priority: "high" })].sort(sortTasks);
    expect(rows.map((r) => r.id)).toEqual(["c", "b", "a"]);
  });
});

describe("scopeTasks", () => {
  const tasks = [
    task({ id: "own-no-emp", created_by: "u1", assigned_to: null, assigned_by: null }),
    task({ id: "other-no-emp", created_by: "u2", assigned_to: null, assigned_by: null }),
    task({ id: "assigned-to-me", created_by: "u2", assigned_to: "emp1", assigned_by: "emp2" }),
    task({ id: "delegated-by-u1", created_by: "u1", assigned_to: "emp2", assigned_by: null }),
    task({ id: "delegated-by-emp1", created_by: "u1", assigned_to: "emp3", assigned_by: "emp1" }),
  ];

  it("shows personal tasks by created_by when user has no linked employee record", () => {
    const mine = scopeTasks(tasks, "mine", { userId: "u1", employeeId: null });
    expect(mine.map((t) => t.id)).toEqual(["own-no-emp"]);
  });

  it("excludes other users' personal and delegated tasks from My Tasks", () => {
    const mine = scopeTasks(tasks, "mine", { userId: "u1", employeeId: "emp1" });
    expect(mine.map((t) => t.id)).toEqual(["own-no-emp", "assigned-to-me"]);
  });

  it("shows delegated tasks in Assigned Tasks with or without an employee record", () => {
    const assignedNoEmp = scopeTasks(tasks, "assigned", { userId: "u1", employeeId: null });
    expect(assignedNoEmp.map((t) => t.id)).toEqual(["delegated-by-u1", "delegated-by-emp1"]);

    const assignedWithEmp = scopeTasks(tasks, "assigned", { userId: "u1", employeeId: "emp1" });
    expect(assignedWithEmp.map((t) => t.id)).toEqual(["delegated-by-u1", "delegated-by-emp1"]);
  });
});

describe("filterTasksForView & computeTaskCounts", () => {
  const today = "2026-12-08";
  const weekEnd = "2026-12-15";
  const list = [
    task({ id: "overdue", due_date: "2026-12-07", priority: "high", status: "pending" }),
    task({ id: "today", due_date: "2026-12-08", priority: "medium", status: "in_progress" }),
    task({ id: "next-week", due_date: "2026-12-15", priority: "low", status: "pending" }),
    task({ id: "later", due_date: "2026-12-25", priority: "medium", status: "pending" }),
    task({ id: "undated", due_date: null, priority: "medium", status: "pending" }),
    task({ id: "done-old", due_date: "2026-12-01", priority: "high", status: "completed" }),
  ];

  it("computes open, dueToday, overdue, and completed counts excluding completed from active counts", () => {
    expect(computeTaskCounts(list, today)).toEqual({
      open: 5,
      dueToday: 1,
      overdue: 1,
      completed: 1,
    });
  });

  it("All tab in List view shows all active tasks (including undated) and excludes completed", () => {
    const res = filterTasksForView(list, { tab: "all", view: "list", today, weekEnd });
    expect(res.map((t) => t.id)).toEqual(["overdue", "today", "next-week", "later", "undated"]);
  });

  it("All tab in Board view includes completed for the Done column", () => {
    const res = filterTasksForView(list, { tab: "all", view: "board", today, weekEnd });
    expect(res.map((t) => t.id)).toContain("done-old");
  });

  it("Today tab includes due today and overdue active tasks only", () => {
    const res = filterTasksForView(list, { tab: "today", view: "list", today, weekEnd });
    expect(res.map((t) => t.id)).toEqual(["overdue", "today"]);
  });

  it("Next 7 days tab includes active tasks up to weekEnd (inclusive)", () => {
    const res = filterTasksForView(list, { tab: "week", view: "list", today, weekEnd });
    expect(res.map((t) => t.id)).toEqual(["overdue", "today", "next-week"]);
  });

  it("Completed tab shows completed tasks regardless of due date", () => {
    const res = filterTasksForView(list, { tab: "done", view: "list", today, weekEnd });
    expect(res.map((t) => t.id)).toEqual(["done-old"]);
  });

  it("applies priority filter consistently", () => {
    const res = filterTasksForView(list, { tab: "all", view: "list", priority: "high", today, weekEnd });
    expect(res.map((t) => t.id)).toEqual(["overdue"]);
  });
});
