import { addDays, addMonths, addWeeks, parseISO, format } from "date-fns";

export type TaskPriority = "high" | "medium" | "low";
export type TaskStatus = "pending" | "in_progress" | "completed";

export type Recurrence =
  | { kind: "daily" }
  | { kind: "weekdays" }
  | { kind: "weekly"; days: number[] }
  | { kind: "monthly"; day: number }
  | { kind: "custom"; every: number; unit: "day" | "week" | "month" };

export interface Subtask {
  id: string;
  task_id: string;
  title: string;
  is_completed: boolean;
  sort_order: number;
}

export interface Task {
  id: string;
  workspace_id: string;
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  due_date: string | null;
  due_time: string | null;
  recurrence: Recurrence | null;
  department_id: string | null;
  assigned_to: string | null;
  assigned_by: string | null;
  created_by: string;
  completed_at: string | null;
  created_at: string;
}

export const PRIORITIES: { value: TaskPriority; label: string; dot: string; chip: string }[] = [
  { value: "high", label: "High", dot: "bg-destructive", chip: "bg-destructive/15 text-destructive" },
  { value: "medium", label: "Medium", dot: "bg-amber-500", chip: "bg-amber-500/15 text-amber-600 dark:text-amber-400" },
  { value: "low", label: "Low", dot: "bg-sky-500", chip: "bg-sky-500/15 text-sky-600 dark:text-sky-400" },
];
export const priorityMeta = (p: TaskPriority) => PRIORITIES.find((x) => x.value === p) ?? PRIORITIES[1];
export const PRIORITY_ORDER: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

export const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Human sentence for a repeat rule, e.g. "Every Mon, Thu". */
export function recurrenceLabel(r: Recurrence | null | undefined): string {
  if (!r) return "Does not repeat";
  switch (r.kind) {
    case "daily": return "Every day";
    case "weekdays": return "Every weekday (Mon–Fri)";
    case "weekly": {
      const days = [...(r.days ?? [])].sort((a, b) => a - b).map((d) => WEEKDAY_LABELS[d]);
      return days.length ? `Every ${days.join(", ")}` : "Every week";
    }
    case "monthly": return `Day ${r.day} of every month`;
    case "custom": {
      const unit = r.every === 1 ? r.unit : `${r.unit}s`;
      return `Every ${r.every} ${unit}`;
    }
    default: return "Does not repeat";
  }
}

/** The next due date after `fromYmd` for a repeat rule; null when it does not repeat. */
export function nextDueDate(r: Recurrence | null | undefined, fromYmd: string): string | null {
  if (!r || !fromYmd) return null;
  const base = parseISO(fromYmd);
  const ymd = (d: Date) => format(d, "yyyy-MM-dd");
  switch (r.kind) {
    case "daily":
      return ymd(addDays(base, 1));
    case "weekdays": {
      let d = addDays(base, 1);
      while (d.getDay() === 0 || d.getDay() === 6) d = addDays(d, 1);
      return ymd(d);
    }
    case "weekly": {
      const days = [...new Set(r.days ?? [])].sort((a, b) => a - b);
      if (!days.length) return ymd(addWeeks(base, 1));
      for (let i = 1; i <= 7; i++) {
        const d = addDays(base, i);
        if (days.includes(d.getDay())) return ymd(d);
      }
      return ymd(addWeeks(base, 1));
    }
    case "monthly": {
      const target = Math.min(Math.max(r.day || base.getDate(), 1), 31);
      const next = addMonths(base, 1);
      const last = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      return ymd(new Date(next.getFullYear(), next.getMonth(), Math.min(target, last)));
    }
    case "custom": {
      const n = Math.max(1, Number(r.every) || 1);
      if (r.unit === "week") return ymd(addWeeks(base, n));
      if (r.unit === "month") return ymd(addMonths(base, n));
      return ymd(addDays(base, n));
    }
    default:
      return null;
  }
}

export type TaskBucket = "overdue" | "today" | "upcoming" | "someday" | "done";

export function bucketOf(t: Task, todayYmd: string): TaskBucket {
  if (t.status === "completed") return "done";
  if (!t.due_date) return "someday";
  if (t.due_date < todayYmd) return "overdue";
  if (t.due_date === todayYmd) return "today";
  return "upcoming";
}

export const BUCKET_LABELS: Record<TaskBucket, string> = {
  overdue: "Overdue",
  today: "Today",
  upcoming: "Upcoming",
  someday: "No due date",
  done: "Completed",
};

/** Sort: due date first (undated last), then priority, then title. */
export function sortTasks(a: Task, b: Task): number {
  const ad = a.due_date ?? "9999-12-31";
  const bd = b.due_date ?? "9999-12-31";
  if (ad !== bd) return ad < bd ? -1 : 1;
  const ap = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
  if (ap !== 0) return ap;
  return a.title.localeCompare(b.title);
}

export interface TaskViewerIdentity {
  userId?: string | null;
  employeeId?: string | null;
}

export type TaskScopeMode = "mine" | "assigned";
export type TaskTabKey = "all" | "today" | "week" | "done";
export type TaskViewMode = "list" | "board";

/**
 * A task belongs to "My Tasks" when:
 * - it is explicitly assigned to the signed-in user's employee record, OR
 * - it is unassigned (`assigned_to == null`) and was created/assigned by the signed-in user
 *   (supports admins and users whose login is not linked to an `employees` row).
 * Tasks explicitly assigned to another employee are never shown in "My Tasks".
 */
export function isMyTask(task: Task, identity: TaskViewerIdentity): boolean {
  const { userId, employeeId } = identity;
  if (!userId && !employeeId) return false;
  if (employeeId && task.assigned_to === employeeId) return true;
  if (!task.assigned_to) {
    if (employeeId && task.assigned_by === employeeId) return true;
    if (userId && task.created_by === userId) return true;
  }
  return false;
}

/**
 * A task belongs to "Assigned Tasks" when it was delegated by the signed-in user
 * (by employee ID or auth user ID) to someone else.
 */
export function isDelegatedTask(task: Task, identity: TaskViewerIdentity): boolean {
  const { userId, employeeId } = identity;
  if (!userId && !employeeId) return false;
  if (!task.assigned_to) return false;
  if (employeeId && task.assigned_to === employeeId) return false;
  return (Boolean(employeeId) && task.assigned_by === employeeId) || (Boolean(userId) && task.created_by === userId);
}

export function scopeTasks(
  tasks: readonly Task[],
  mode: TaskScopeMode,
  identity: TaskViewerIdentity,
): Task[] {
  return tasks.filter((t) => (mode === "assigned" ? isDelegatedTask(t, identity) : isMyTask(t, identity)));
}

export interface TaskFilterOptions {
  tab: TaskTabKey;
  view: TaskViewMode;
  priority?: "" | TaskPriority;
  departmentId?: string;
  assigneeId?: string;
  dealerId?: string;
  employeeDealerById?: ReadonlyMap<string, string | null>;
  today: string;
  weekEnd: string;
}

export function filterTasksForView(tasks: readonly Task[], opts: TaskFilterOptions): Task[] {
  return tasks
    .filter((t) => {
      if (opts.priority && t.priority !== opts.priority) return false;
      if (opts.departmentId && t.department_id !== opts.departmentId) return false;
      if (opts.assigneeId && t.assigned_to !== opts.assigneeId) return false;
      if (opts.dealerId) {
        const empDealer = t.assigned_to ? (opts.employeeDealerById?.get(t.assigned_to) ?? null) : null;
        if (empDealer !== opts.dealerId) return false;
      }
      if (opts.tab === "done") return t.status === "completed";
      if (t.status === "completed") return opts.view === "board" && opts.tab === "all";
      if (opts.tab === "today") return Boolean(t.due_date && t.due_date <= opts.today);
      if (opts.tab === "week") return Boolean(t.due_date && t.due_date <= opts.weekEnd);
      return true;
    })
    .sort(sortTasks);
}

export function computeTaskCounts(tasks: readonly Task[], today: string) {
  let open = 0;
  let dueToday = 0;
  let overdue = 0;
  let completed = 0;
  for (const t of tasks) {
    if (t.status === "completed") {
      completed++;
      continue;
    }
    open++;
    if (t.due_date === today) dueToday++;
    else if (t.due_date && t.due_date < today) overdue++;
  }
  return { open, dueToday, overdue, completed };
}
