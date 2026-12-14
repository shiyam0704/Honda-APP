import { useMemo, useRef, useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCorners, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertCircle, CheckCircle2, GripVertical, ListTodo, Loader2, MoreHorizontal, Plus, RefreshCw, Repeat, Trash2, User2, X } from "lucide-react";
import { EmptyState } from "@/components/app/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  createTask,
  createTaskSubtask,
  deleteTask,
  deleteTaskSubtask,
  insertMany,
  listDepartments,
  listEmployees,
  listTasks,
  listTaskSubtasks,
  unwrap,
  updateTask,
  updateTaskSubtask,
} from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { useCurrentEmployee } from "@/hooks/use-current-employee";
import { useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { APP_TIMEZONE, formatDate, zonedYmd } from "@/lib/format";
import {
  BUCKET_LABELS, PRIORITIES, WEEKDAY_LABELS, bucketOf, computeTaskCounts, filterTasksForView,
  nextDueDate, priorityMeta, recurrenceLabel, scopeTasks,
  type Recurrence, type Subtask, type Task, type TaskBucket, type TaskPriority, type TaskTabKey, type TaskViewMode,
} from "@/lib/tasks";

const selCls = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm";
const TABS: { key: TaskTabKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "today", label: "Today" },
  { key: "week", label: "Next 7 days" },
  { key: "done", label: "Completed" },
];
const ORDER: TaskBucket[] = ["overdue", "today", "upcoming", "someday", "done"];
const BOARD_COLS = [
  { key: "pending", label: "To do" },
  { key: "in_progress", label: "In progress" },
  { key: "completed", label: "Done" },
] as const;

export type TasksMode = "mine" | "assigned";

function BoardColumn({ status, label, count, children }: { status: Task["status"]; label: string; count: number; children: React.ReactNode }) {
  const { isOver, setNodeRef } = useDroppable({ id: status });
  return (
    <section ref={setNodeRef} className={`snap-start min-w-0 rounded-md border p-2 transition-colors ${isOver ? "border-primary bg-primary/10" : "border-glass-border/60 bg-muted/30"}`}>
      <h2 className="flex items-center justify-between px-1 pb-1.5 text-xs font-semibold uppercase text-muted-foreground">
        {label} <span className="rounded bg-background px-1.5 py-0.5 font-normal">{count}</span>
      </h2>
      <ul className="min-h-20 space-y-1.5">{children}</ul>
    </section>
  );
}

function BoardTaskCard({ task, today, tz, steps, assignee, onOpen, onStatus, canManage, busy }: {
  task: Task; today: string; tz: string; steps: Subtask[]; assignee?: string;
  onOpen: () => void; onStatus: (status: Task["status"]) => void; canManage: boolean; busy: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: task.id, disabled: !canManage || busy });
  const pm = priorityMeta(task.priority);
  return (
    <li ref={setNodeRef}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
      className={`glass relative rounded-md border border-glass-border/60 px-2 py-1.5 ${isDragging ? "z-20 shadow-lg opacity-90" : ""} ${busy ? "opacity-60" : ""}`}>
      <div className="flex items-start gap-1">
        <button type="button" {...attributes} {...listeners} disabled={!canManage || busy} aria-label={`Drag ${task.title} to another status`}
          className="mt-0.5 flex h-7 w-7 shrink-0 touch-none items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
          <GripVertical className="h-4 w-4" />
        </button>
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 py-1 text-left">
          <span className={`block break-words text-sm font-medium leading-tight ${task.status === "completed" ? "text-muted-foreground line-through" : ""}`}>{task.title}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] leading-tight text-muted-foreground">
            {task.due_date && <span className={task.due_date < today && task.status !== "completed" ? "font-medium text-destructive" : ""}>{formatDate(task.due_date, "dd-MM-yyyy", tz)}{task.due_time ? ` ${task.due_time.slice(0, 5)}` : ""}</span>}
            {task.recurrence && <Repeat className="h-3 w-3" aria-label="Repeats" />}
            {steps.length > 0 && <span>✓ {steps.filter((s) => s.is_completed).length}/{steps.length}</span>}
            {assignee && <span className="truncate">{assignee}</span>}
          </span>
        </button>
        <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${pm.dot}`} title={`${pm.label} priority`} />
        {canManage && <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon" disabled={busy} className="h-7 w-7 shrink-0" aria-label={`Change status for ${task.title}`} title="Change status">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {BOARD_COLS.filter((col) => col.key !== task.status).map((col) => (
              <DropdownMenuItem key={col.key} onSelect={() => onStatus(col.key)}>{col.label}</DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>}
      </div>
    </li>
  );
}

interface Draft {
  id?: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: Task["status"];
  due_date: string;
  due_time: string;
  recurrence: Recurrence | null;
  department_id: string;
  assigned_to: string;
}

const emptyDraft = (): Draft => ({
  title: "", description: "", priority: "medium", status: "pending",
  due_date: "", due_time: "", recurrence: null, department_id: "", assigned_to: "",
});

export function TasksBoard({ mode }: { mode: TasksMode }) {
  const { currentWorkspace, hasPermission, role, user } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const tz = currentWorkspace?.timezone || APP_TIMEZONE;
  const canManage = hasPermission("tasks.manage");
  const canAssign = hasPermission("tasks.assign");
  const delegated = mode === "assigned";
  const qc = useQueryClient();
  const { data: me } = useCurrentEmployee(wsId);
  const today = zonedYmd(new Date(), tz);
  const weekEnd = zonedYmd(new Date(Date.now() + 7 * 864e5), tz);

  const tasksQ = useQuery({
    queryKey: ["tasks", wsId],
    enabled: !!wsId,
    queryFn: async () => unwrap(await listTasks<Task>(wsId!)),
  });
  const subsQ = useQuery({
    queryKey: ["task_subtasks", wsId],
    enabled: !!wsId,
    queryFn: async () => unwrap(await listTaskSubtasks<Subtask>()),
  });
  const empsQ = useQuery({
    queryKey: ["task-employees", wsId],
    enabled: !!wsId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const res = await listEmployees<{ id: string; name: string; department_id: string | null; dealer_id: string | null }>(
        wsId!,
        { columns: "id, name, department_id, dealer_id" },
      );
      return res.data ?? [];
    },
  });
  const deptsQ = useQuery({
    queryKey: ["task-departments", wsId],
    enabled: !!wsId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const res = await listDepartments<{ id: string; name: string }>(wsId!);
      return res.data ?? [];
    },
  });

  const { dealers } = useLocations(wsId, { unscoped: true });
  const showDealer = canAssign && (role === "admin" || role === "senior_manager");

  const emps = empsQ.data ?? [];
  const depts = deptsQ.data ?? [];
  const employeeDealerById = useMemo(
    () => new Map(emps.map((e) => [e.id, e.dealer_id ?? null])),
    [emps],
  );
  const empName = (id: string | null) => emps.find((e) => e.id === id)?.name ?? "—";
  const deptName = (id: string | null) => depts.find((d) => d.id === id)?.name ?? "";
  const subsOf = (taskId: string) => (subsQ.data ?? []).filter((s) => s.task_id === taskId);

  const [tab, setTab] = useState<TaskTabKey>("all");
  const [view, setView] = useState<TaskViewMode>("list");
  const [fPriority, setFPriority] = useState<"" | TaskPriority>("");
  const [fDept, setFDept] = useState("");
  const [fAssignee, setFAssignee] = useState("");
  const [fDealer, setFDealer] = useState("");
  const [formDealer, setFormDealer] = useState("");
  const [quick, setQuick] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [newSub, setNewSub] = useState("");

  const [isQuickAdding, setIsQuickAdding] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(() => new Set());
  const quickLockRef = useRef(false);
  const saveLockRef = useRef(false);
  const busyIdsRef = useRef<Set<string>>(new Set());

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const identity = useMemo(
    () => ({ userId: user?.id ?? null, employeeId: me?.id ?? null }),
    [user?.id, me?.id],
  );

  /** Tasks belonging to this view ("mine" vs "assigned"), before tab/filter pass. */
  const scoped = useMemo(
    () => scopeTasks(tasksQ.data ?? [], mode, identity),
    [tasksQ.data, mode, identity],
  );

  const rows = useMemo(
    () =>
      filterTasksForView(scoped, {
        tab,
        view,
        priority: fPriority,
        departmentId: fDept,
        assigneeId: fAssignee,
        dealerId: fDealer,
        employeeDealerById,
        today,
        weekEnd,
      }),
    [scoped, tab, view, fPriority, fDept, fAssignee, fDealer, employeeDealerById, today, weekEnd],
  );

  const groups = useMemo(() => {
    const m = new Map<TaskBucket, Task[]>();
    rows.forEach((t) => {
      const b = bucketOf(t, today);
      m.set(b, [...(m.get(b) ?? []), t]);
    });
    return ORDER.filter((b) => m.has(b)).map((b) => ({ bucket: b, items: m.get(b)! }));
  }, [rows, today]);

  const counts = useMemo(() => computeTaskCounts(scoped, today), [scoped, today]);

  const hasActiveFilters = Boolean(fPriority || fDept || fAssignee || fDealer);

  const markBusy = (id: string, active: boolean) => {
    if (active) busyIdsRef.current.add(id);
    else busyIdsRef.current.delete(id);
    setBusyIds(new Set(busyIdsRef.current));
  };

  const upsertTaskInCache = (saved: Task) => {
    qc.setQueryData<Task[]>(["tasks", wsId], (prev) => {
      const list = prev ?? [];
      const idx = list.findIndex((item) => item.id === saved.id);
      if (idx === -1) return [saved, ...list];
      const next = [...list];
      next[idx] = saved;
      return next;
    });
  };

  const removeTaskFromCache = (id: string) => {
    qc.setQueryData<Task[]>(["tasks", wsId], (prev) => (prev ?? []).filter((item) => item.id !== id));
  };

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["tasks", wsId] });
    void qc.invalidateQueries({ queryKey: ["task_subtasks", wsId] });
  };

  const revealCreatedTask = (saved: Task) => {
    const visibleInCurrentScope = scopeTasks([saved], mode, identity).length > 0;
    if (!visibleInCurrentScope) return false;

    if (saved.status === "completed") {
      if (tab !== "done" && !(view === "board" && tab === "all")) setTab("done");
    } else {
      if (tab === "done") {
        setTab("all");
      } else if (tab === "today" && (!saved.due_date || saved.due_date > today)) {
        setTab("all");
      } else if (tab === "week" && (!saved.due_date || saved.due_date > weekEnd)) {
        setTab("all");
      }
    }

    if (fPriority && fPriority !== saved.priority) setFPriority("");
    if (fDept && fDept !== (saved.department_id ?? "")) setFDept("");
    if (fAssignee && fAssignee !== (saved.assigned_to ?? "")) setFAssignee("");
    if (fDealer) {
      const assignedDealer = saved.assigned_to ? (employeeDealerById.get(saved.assigned_to) ?? null) : null;
      if (assignedDealer !== fDealer) setFDealer("");
    }
    return true;
  };

  async function quickAdd() {
    const title = quick.trim();
    if (!title || !wsId || !canManage || quickLockRef.current) return;
    if (!user?.id) {
      toast.error("Please sign in to create a task.");
      return;
    }

    quickLockRef.current = true;
    setIsQuickAdding(true);
    try {
      const res = await createTask<Task>({
        workspace_id: wsId,
        title,
        status: "pending",
        due_date: today,
        priority: "medium",
        assigned_to: delegated ? null : me?.id ?? null,
        assigned_by: me?.id ?? null,
        department_id: delegated ? null : emps.find((e) => e.id === me?.id)?.department_id ?? null,
      });
      if (!res.ok || !res.data) {
        toast.error(res.error?.message ?? "Failed to create task");
        return;
      }
      upsertTaskInCache(res.data);
      revealCreatedTask(res.data);
      setQuick("");
      toast.success("Task created.");
      refresh();
    } finally {
      quickLockRef.current = false;
      setIsQuickAdding(false);
    }
  }

  async function setStatus(t: Task, status: Task["status"]) {
    if (!canManage || !wsId || t.status === status || busyIdsRef.current.has(t.id)) return;
    if (status === "completed") {
      await toggleDone(t);
      return;
    }
    markBusy(t.id, true);
    try {
      const res = await updateTask<Task>(t.id, { status, completed_at: null }, { workspaceId: wsId });
      if (!res.ok || !res.data) {
        toast.error(res.error?.message ?? "Failed to update task");
        return;
      }
      upsertTaskInCache(res.data);
      if (t.status === "completed") toast.success("Task reopened.");
      refresh();
    } finally {
      markBusy(t.id, false);
    }
  }

  async function toggleDone(t: Task) {
    if (!canManage || !wsId || busyIdsRef.current.has(t.id)) return;
    markBusy(t.id, true);
    try {
      if (t.status === "completed") {
        const res = await updateTask<Task>(t.id, { status: "pending", completed_at: null }, { workspaceId: wsId });
        if (!res.ok || !res.data) {
          toast.error(res.error?.message ?? "Failed to reopen task");
          return;
        }
        upsertTaskInCache(res.data);
        toast.success("Task reopened.");
        refresh();
        return;
      }

      const res = await updateTask<Task>(
        t.id,
        { status: "completed", completed_at: new Date().toISOString() },
        { workspaceId: wsId },
      );
      if (!res.ok || !res.data) {
        toast.error(res.error?.message ?? "Failed to complete task");
        return;
      }
      upsertTaskInCache(res.data);

      const next = nextDueDate(t.recurrence, t.due_date ?? today);
      if (next) {
        const createdRes = await createTask<Task>({
          workspace_id: wsId,
          title: t.title,
          description: t.description,
          priority: t.priority,
          status: "pending",
          due_date: next,
          due_time: t.due_time,
          recurrence: t.recurrence,
          department_id: t.department_id,
          assigned_to: t.assigned_to,
          assigned_by: t.assigned_by,
        });
        if (createdRes.ok && createdRes.data) {
          upsertTaskInCache(createdRes.data);
          const steps = subsOf(t.id);
          if (steps.length) {
            await insertMany({
              table: "task_subtasks",
              rows: steps.map((s) => ({ task_id: createdRes.data!.id, title: s.title, sort_order: s.sort_order })),
            });
          }
          toast.success(`Task completed successfully. Next one set for ${formatDate(next, "dd-MM-yyyy", tz)}.`);
        } else {
          toast.success("Task completed successfully.");
          toast.error(createdRes.error?.message ?? "Could not schedule next recurring task.");
        }
      } else {
        toast.success("Task completed successfully.");
      }
      refresh();
    } finally {
      markBusy(t.id, false);
    }
  }

  function onDragEnd(event: DragEndEvent) {
    const task = rows.find((t) => t.id === event.active.id);
    const target = BOARD_COLS.find((col) => col.key === event.over?.id);
    if (task && target) void setStatus(task, target.key);
  }

  function openNew() {
    setFormDealer("");
    setNewSub("");
    setDraft({ ...emptyDraft(), due_date: today, assigned_to: delegated ? "" : me?.id ?? "" });
  }

  function openEdit(t: Task) {
    setFormDealer(t.assigned_to ? (employeeDealerById.get(t.assigned_to) ?? "") : "");
    setNewSub("");
    setDraft({
      id: t.id, title: t.title, description: t.description ?? "", priority: t.priority, status: t.status,
      due_date: t.due_date ?? "", due_time: (t.due_time ?? "").slice(0, 5), recurrence: t.recurrence,
      department_id: t.department_id ?? "", assigned_to: t.assigned_to ?? "",
    });
  }

  async function saveDraft() {
    if (!draft || !wsId || !canManage || saveLockRef.current) return;
    if (!user?.id) {
      toast.error("Please sign in to save tasks.");
      return;
    }
    const title = draft.title.trim();
    if (!title) {
      toast.error("Give the task a title.");
      return;
    }
    if (delegated && !draft.assigned_to) {
      toast.error("Choose who this task is for.");
      return;
    }

    const row = {
      title,
      description: draft.description.trim() || null,
      priority: draft.priority,
      status: draft.status,
      due_date: draft.due_date || null,
      due_time: draft.due_time || null,
      recurrence: (draft.recurrence ?? null) as never,
      department_id: draft.department_id || null,
      assigned_to: draft.assigned_to || null,
      completed_at: draft.status === "completed" ? new Date().toISOString() : null,
    };

    saveLockRef.current = true;
    setIsSavingDraft(true);
    try {
      if (draft.id) {
        const res = await updateTask<Task>(draft.id, row, { workspaceId: wsId });
        if (!res.ok || !res.data) {
          toast.error(res.error?.message ?? "Failed to save task");
          return;
        }
        upsertTaskInCache(res.data);
        setDraft(null);
        toast.success("Task updated.");
        refresh();
        return;
      }

      const res = await createTask<Task>({
        ...row,
        workspace_id: wsId,
        assigned_by: me?.id ?? null,
      });
      if (!res.ok || !res.data) {
        toast.error(res.error?.message ?? "Failed to create task");
        return;
      }
      upsertTaskInCache(res.data);
      const shownHere = revealCreatedTask(res.data);
      setDraft(null);
      if (!shownHere && !delegated && res.data.assigned_to && res.data.assigned_to !== me?.id) {
        toast.success(`Task created and assigned to ${empName(res.data.assigned_to)} (see Assigned Tasks).`);
      } else {
        toast.success("Task created.");
      }
      refresh();
    } finally {
      saveLockRef.current = false;
      setIsSavingDraft(false);
    }
  }

  async function removeTask(id: string) {
    if (!canManage || !wsId || busyIdsRef.current.has(id)) return;
    if (!confirm("Delete this task?")) return;
    markBusy(id, true);
    try {
      const res = await deleteTask(id, { workspaceId: wsId });
      if (!res.ok) {
        toast.error(res.error?.message ?? "Failed to delete task");
        return;
      }
      removeTaskFromCache(id);
      setDraft(null);
      toast.success("Task deleted.");
      refresh();
    } finally {
      markBusy(id, false);
    }
  }

  async function addSub() {
    if (!draft?.id || !newSub.trim()) return;
    const order = subsOf(draft.id).length;
    const res = await createTaskSubtask({ task_id: draft.id, title: newSub.trim(), sort_order: order });
    if (!res.ok) return toast.error(res.error?.message ?? "Failed to add step");
    setNewSub("");
    void qc.invalidateQueries({ queryKey: ["task_subtasks", wsId] });
  }
  async function toggleSub(s: Subtask) {
    const res = await updateTaskSubtask(s.id, { is_completed: !s.is_completed, completed_at: s.is_completed ? null : new Date().toISOString() });
    if (!res.ok) return toast.error(res.error?.message ?? "Failed to update step");
    void qc.invalidateQueries({ queryKey: ["task_subtasks", wsId] });
  }
  async function removeSub(id: string) {
    const res = await deleteTaskSubtask(id);
    if (!res.ok) return toast.error(res.error?.message ?? "Failed to remove step");
    void qc.invalidateQueries({ queryKey: ["task_subtasks", wsId] });
  }

  const assigneeOptions = emps.filter((e) =>
    (!draft?.department_id || e.department_id === draft.department_id) &&
    (!formDealer || e.dealer_id === formDealer));

  return (
    <div className="pb-24">
      <header className="border-b border-glass-border/60 px-4 py-4 backdrop-blur-sm sm:px-6">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 truncate text-lg font-display font-semibold tracking-tight">
              <ListTodo className="h-5 w-5 shrink-0 text-primary" /> {delegated ? "Assigned Tasks" : "My Tasks"}
            </h1>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {tasksQ.isLoading
                ? "Loading tasks…"
                : tasksQ.isError
                  ? "Unable to load task counts"
                  : `${counts.open} open · ${counts.dueToday} due today${counts.overdue ? ` · ${counts.overdue} overdue` : ""}`}
            </p>
          </div>
          {canManage && (
            <Button size="sm" onClick={openNew} className="h-8 shrink-0 px-2.5 text-xs sm:px-3 sm:text-sm">
              <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> New task
            </Button>
          )}
        </div>
      </header>

      <div className="p-3 sm:p-6 space-y-3">
        {canManage && !delegated && (
          <div className="flex gap-2">
            <Input
              value={quick}
              onChange={(e) => setQuick(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void quickAdd();
                }
              }}
              placeholder="Add a task for today…"
              disabled={isQuickAdding}
              className="h-11 text-base"
            />
            <Button
              type="button"
              className="h-11 px-4 shrink-0"
              onClick={() => void quickAdd()}
              disabled={!quick.trim() || !user || isQuickAdding}
              aria-label="Add quick task"
            >
              {isQuickAdding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            </Button>
          </div>
        )}

        <div className="-mx-3 px-3 sm:mx-0 sm:px-0 overflow-x-auto scrollbar-thin">
          <div className="flex gap-2 w-max">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`h-9 rounded-full px-4 text-sm whitespace-nowrap border transition-colors ${
                  tab === t.key ? "bg-primary text-primary-foreground border-primary" : "border-input bg-background"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 items-center gap-2 sm:flex sm:flex-wrap">
          <div className="inline-flex h-10 rounded-md border border-input bg-background p-0.5" role="group" aria-label="View">
            {(["list", "board"] as const).map((v) => (
              <button key={v} type="button" onClick={() => setView(v)}
                className={`flex-1 rounded px-3 text-sm ${view === v ? "bg-primary text-primary-foreground" : ""}`}>
                {v === "list" ? "List" : "Board"}
              </button>
            ))}
          </div>
          <select
            aria-label="Priority"
            className={`${selCls} sm:w-auto sm:min-w-[9rem]`}
            value={fPriority}
            onChange={(e) => setFPriority(e.target.value as "" | TaskPriority)}
          >
            <option value="">All priorities</option>
            {PRIORITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
          {delegated && (
            <>
              {showDealer && (
                <select aria-label="Dealer" className={`${selCls} sm:w-auto sm:min-w-[8rem]`} value={fDealer} onChange={(e) => { setFDealer(e.target.value); setFAssignee(""); }}>
                  <option value="">All dealers</option>
                  {dealers.map((d) => <option key={d.id} value={d.id}>{locationLabel(d)}</option>)}
                </select>
              )}
              <select className={`${selCls} sm:w-auto sm:min-w-[9rem]`} value={fDept} onChange={(e) => { setFDept(e.target.value); setFAssignee(""); }}>
                <option value="">All departments</option>
                {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <select className={`${selCls} sm:w-auto sm:min-w-[9rem]`} value={fAssignee} onChange={(e) => setFAssignee(e.target.value)}>
                <option value="">Everyone</option>
                {emps.filter((e) => (!fDept || e.department_id === fDept) && (!fDealer || e.dealer_id === fDealer)).map((e) => (
                  <option key={e.id} value={e.id}>{e.name}</option>
                ))}
              </select>
            </>
          )}
        </div>

        {tasksQ.isLoading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading tasks…
          </div>
        ) : tasksQ.isError ? (
          <EmptyState
            icon={AlertCircle}
            title="Could not load tasks"
            description={tasksQ.error instanceof Error ? tasksQ.error.message : "A database error prevented loading your tasks."}
            action={
              <Button type="button" variant="outline" size="sm" onClick={() => void tasksQ.refetch()}>
                <RefreshCw className="h-4 w-4" /> Retry
              </Button>
            }
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title={scoped.length === 0 ? "No tasks yet" : "Nothing here"}
            description={
              scoped.length === 0
                ? delegated
                  ? "You haven't assigned any tasks yet."
                  : "Create a task above or click New task to get started."
                : delegated
                  ? "No assigned tasks match the current tab or filters."
                  : "No tasks match the current tab or filters."
            }
            action={
              scoped.length > 0 && (hasActiveFilters || tab !== "all") ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setFPriority("");
                    setFDept("");
                    setFAssignee("");
                    setFDealer("");
                    if (tab !== "all") setTab("all");
                  }}
                >
                  Show all tasks
                </Button>
              ) : undefined
            }
          />
        ) : view === "board" ? (
          <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={onDragEnd}>
          <div className="-mx-3 overflow-x-auto px-3 snap-x snap-mandatory scrollbar-thin sm:mx-0 sm:px-0">
            <div className="grid grid-flow-col auto-cols-[85%] gap-2 sm:auto-cols-fr">
              {BOARD_COLS.map((col) => {
                const items = rows.filter((t) => t.status === col.key);
                return (
                  <BoardColumn key={col.key} status={col.key} label={col.label} count={items.length}>
                      {items.map((t) => {
                        const steps = subsOf(t.id);
                        return (
                          <BoardTaskCard key={t.id} task={t} today={today} tz={tz} steps={steps} canManage={canManage} busy={busyIds.has(t.id)}
                            assignee={t.assigned_to && t.assigned_to !== me?.id ? empName(t.assigned_to) : undefined}
                            onOpen={() => openEdit(t)} onStatus={(status) => void setStatus(t, status)} />
                        );
                      })}
                  </BoardColumn>
                );
              })}
            </div>
          </div>
          </DndContext>
        ) : (
          groups.map((g) => (
            <section key={g.bucket} className="space-y-1">
              <h2 className={`text-xs font-semibold uppercase tracking-wide ${g.bucket === "overdue" ? "text-destructive" : "text-muted-foreground"}`}>
                {BUCKET_LABELS[g.bucket]} <span className="font-normal">({g.items.length})</span>
              </h2>
              <ul className="space-y-1">
                {g.items.map((t) => {
                  const steps = subsOf(t.id);
                  const doneSteps = steps.filter((s) => s.is_completed).length;
                  const pm = priorityMeta(t.priority);
                  const busy = busyIds.has(t.id);
                  return (
                    <li key={t.id} className={`glass rounded-md border border-glass-border/60 ${busy ? "opacity-60" : ""}`}>
                      <div className="flex items-center gap-2 px-2 py-1.5">
                        <button
                          type="button"
                          disabled={!canManage || busy}
                          aria-label={t.status === "completed" ? "Mark not done" : "Mark done"}
                          title={t.status === "completed" ? "Reopen task" : "Mark done"}
                          onClick={() => void toggleDone(t)}
                          className={`h-7 w-7 shrink-0 rounded-full border-2 flex items-center justify-center transition-colors disabled:opacity-50 ${
                            t.status === "completed" ? "bg-primary border-primary text-primary-foreground" : "border-muted-foreground/40 hover:border-primary"
                          }`}
                        >
                          {busy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : t.status === "completed" ? (
                            <CheckCircle2 className="h-4 w-4" />
                          ) : null}
                        </button>
                        <button type="button" onClick={() => openEdit(t)} className="min-w-0 flex-1 text-left">
                          <div className="flex items-center gap-2">
                            <span className={`h-2 w-2 shrink-0 rounded-full ${pm.dot}`} />
                            <span className={`text-sm font-medium truncate ${t.status === "completed" ? "line-through text-muted-foreground" : ""}`}>
                              {t.title}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] leading-tight text-muted-foreground">
                            {t.due_date && (
                              <span className={t.due_date < today && t.status !== "completed" ? "text-destructive font-medium" : ""}>
                                {formatDate(t.due_date, "dd-MM-yyyy", tz)}{t.due_time ? ` ${t.due_time.slice(0, 5)}` : ""}
                              </span>
                            )}
                            {t.recurrence && <span className="flex items-center gap-1"><Repeat className="h-3 w-3" />{recurrenceLabel(t.recurrence)}</span>}
                            {steps.length > 0 && <span>✓ {doneSteps}/{steps.length}</span>}
                            {t.assigned_to && t.assigned_to !== me?.id && (
                              <span className="flex items-center gap-1"><User2 className="h-3 w-3" />{empName(t.assigned_to)}</span>
                            )}
                            {t.department_id && <span>{deptName(t.department_id)}</span>}
                            {t.assigned_by && t.assigned_by !== t.assigned_to && t.assigned_to === me?.id && (
                              <span>by {empName(t.assigned_by)}</span>
                            )}
                          </div>
                        </button>
                        <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${pm.chip}`}>{pm.label}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>

      <Sheet open={!!draft} onOpenChange={(o) => { if (!o && !isSavingDraft) setDraft(null); }}>
        <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
          <SheetHeader><SheetTitle>{draft?.id ? "Task" : "New task"}</SheetTitle></SheetHeader>
          {draft && (
            <div className="space-y-4 py-4">
              <div className="space-y-1.5">
                <Label>Title</Label>
                <Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} disabled={!canManage || isSavingDraft} />
              </div>
              <div className="space-y-1.5">
                <Label>Notes</Label>
                <Textarea rows={3} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} disabled={!canManage || isSavingDraft} />
              </div>

              <div className="space-y-1.5">
                <Label>Priority</Label>
                <div className="flex gap-2">
                  {PRIORITIES.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      disabled={!canManage || isSavingDraft}
                      onClick={() => setDraft({ ...draft, priority: p.value })}
                      className={`h-9 flex-1 rounded-md border text-sm flex items-center justify-center gap-1.5 ${
                        draft.priority === p.value ? "border-primary bg-primary/10" : "border-input"
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${p.dot}`} /> {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Due date</Label>
                  <Input type="date" value={draft.due_date} onChange={(e) => setDraft({ ...draft, due_date: e.target.value })} disabled={!canManage || isSavingDraft} />
                </div>
                <div className="space-y-1.5">
                  <Label>Time</Label>
                  <Input type="time" value={draft.due_time} onChange={(e) => setDraft({ ...draft, due_time: e.target.value })} disabled={!canManage || isSavingDraft} />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {[["Today", 0], ["Tomorrow", 1], ["Next week", 7]].map(([label, days]) => (
                  <Button key={String(label)} type="button" variant="outline" size="sm" disabled={!canManage || isSavingDraft}
                    onClick={() => setDraft({ ...draft, due_date: zonedYmd(new Date(Date.now() + Number(days) * 864e5), tz) })}>
                    {label}
                  </Button>
                ))}
                {draft.due_date && (
                  <Button type="button" variant="ghost" size="sm" disabled={!canManage || isSavingDraft}
                    onClick={() => setDraft({ ...draft, due_date: "", due_time: "" })}>
                    No due date
                  </Button>
                )}
              </div>

              <RepeatPicker value={draft.recurrence} disabled={!canManage || isSavingDraft} onChange={(r) => setDraft({ ...draft, recurrence: r })} />

              <div className="space-y-1.5">
                <Label>Status</Label>
                <select className={selCls} value={draft.status} disabled={!canManage || isSavingDraft}
                  onChange={(e) => setDraft({ ...draft, status: e.target.value as Task["status"] })}>
                  <option value="pending">To do</option>
                  <option value="in_progress">In progress</option>
                  <option value="completed">Done</option>
                </select>
              </div>

              {canAssign && (
                <div className="grid gap-3">
                  {showDealer && (
                    <div className="space-y-1.5">
                      <Label>Dealer</Label>
                      <select className={selCls} value={formDealer} disabled={isSavingDraft}
                        onChange={(e) => { setFormDealer(e.target.value); setDraft({ ...draft, assigned_to: "" }); }}>
                        <option value="">All dealers</option>
                        {dealers.map((d) => <option key={d.id} value={d.id}>{locationLabel(d)}</option>)}
                      </select>
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <Label>Department</Label>
                    <select className={selCls} value={draft.department_id} disabled={isSavingDraft}
                      onChange={(e) => setDraft({ ...draft, department_id: e.target.value, assigned_to: "" })}>
                      <option value="">Any department</option>
                      {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Assign to</Label>
                    <select className={selCls} value={draft.assigned_to} disabled={isSavingDraft}
                      onChange={(e) => setDraft({ ...draft, assigned_to: e.target.value })}>
                      <option value="">{delegated ? "Select assignee" : "Myself (personal task)"}</option>
                      {assigneeOptions.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                    </select>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label>Steps</Label>
                {!draft.id && <p className="text-xs text-muted-foreground">Save the task first, then open it to add steps.</p>}
                {draft.id && (
                  <>
                    <ul className="space-y-1.5">
                      {subsOf(draft.id).map((s) => (
                        <li key={s.id} className="flex items-center gap-2">
                          <Checkbox checked={s.is_completed} onCheckedChange={() => void toggleSub(s)} />
                          <span className={`flex-1 text-sm ${s.is_completed ? "line-through text-muted-foreground" : ""}`}>{s.title}</span>
                          <Button variant="ghost" size="sm" onClick={() => void removeSub(s.id)} aria-label="Remove step">
                            <X className="h-4 w-4" />
                          </Button>
                        </li>
                      ))}
                    </ul>
                    <div className="flex gap-2">
                      <Input value={newSub} placeholder="Add a step…" onChange={(e) => setNewSub(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addSub(); } }} />
                      <Button variant="outline" onClick={() => void addSub()} disabled={!newSub.trim()}><Plus className="h-4 w-4" /></Button>
                    </div>
                  </>
                )}
              </div>

              {canManage && (
                <div className="flex gap-2 pt-2">
                  <Button type="button" className="flex-1" onClick={() => void saveDraft()} disabled={isSavingDraft}>
                    {isSavingDraft ? (
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Saving…
                      </span>
                    ) : (
                      "Save"
                    )}
                  </Button>
                  {draft.id && (
                    <Button type="button" variant="outline" disabled={isSavingDraft || busyIds.has(draft.id)} onClick={() => void removeTask(draft.id!)} aria-label="Delete task">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function RepeatPicker({ value, onChange, disabled }: {
  value: Recurrence | null; onChange: (r: Recurrence | null) => void; disabled?: boolean;
}) {
  const kind = value?.kind ?? "none";
  return (
    <div className="space-y-2 rounded-lg border border-input p-3">
      <Label className="flex items-center gap-2"><Repeat className="h-4 w-4" /> Repeat</Label>
      <select
        className={selCls}
        disabled={disabled}
        value={kind}
        onChange={(e) => {
          const k = e.target.value;
          if (k === "none") return onChange(null);
          if (k === "daily") return onChange({ kind: "daily" });
          if (k === "weekdays") return onChange({ kind: "weekdays" });
          if (k === "weekly") return onChange({ kind: "weekly", days: [new Date().getDay()] });
          if (k === "monthly") return onChange({ kind: "monthly", day: new Date().getDate() });
          onChange({ kind: "custom", every: 2, unit: "day" });
        }}
      >
        <option value="none">Does not repeat</option>
        <option value="daily">Every day</option>
        <option value="weekdays">Every weekday (Mon–Fri)</option>
        <option value="weekly">Weekly on chosen days</option>
        <option value="monthly">Monthly on a date</option>
        <option value="custom">Custom interval</option>
      </select>

      {value?.kind === "weekly" && (
        <div className="flex flex-wrap gap-1.5">
          {WEEKDAY_LABELS.map((d, i) => {
            const on = value.days.includes(i);
            return (
              <button key={d} type="button" disabled={disabled}
                onClick={() => onChange({ kind: "weekly", days: on ? value.days.filter((x) => x !== i) : [...value.days, i] })}
                className={`h-9 w-11 rounded-md border text-xs ${on ? "border-primary bg-primary/10" : "border-input"}`}>
                {d}
              </button>
            );
          })}
        </div>
      )}
      {value?.kind === "monthly" && (
        <Input type="number" min={1} max={31} disabled={disabled} value={value.day}
          onChange={(e) => onChange({ kind: "monthly", day: Math.min(31, Math.max(1, Number(e.target.value) || 1)) })} />
      )}
      {value?.kind === "custom" && (
        <div className="flex gap-2">
          <Input type="number" min={1} className="w-24" disabled={disabled} value={value.every}
            onChange={(e) => onChange({ ...value, every: Math.max(1, Number(e.target.value) || 1) })} />
          <select className={selCls} disabled={disabled} value={value.unit}
            onChange={(e) => onChange({ ...value, unit: e.target.value as "day" | "week" | "month" })}>
            <option value="day">days</option>
            <option value="week">weeks</option>
            <option value="month">months</option>
          </select>
        </div>
      )}
      {value && <p className="text-xs text-muted-foreground">{recurrenceLabel(value)} — the next one is created when you tick this off.</p>}
    </div>
  );
}
