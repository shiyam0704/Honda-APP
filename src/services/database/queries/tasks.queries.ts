import { selectMany } from "../queryService";
import { deleteById, insertOne, updateById } from "../mutations";
import { TABLE_COLUMNS, type DbClient } from "../types/database.types";
import type { Task } from "@/lib/tasks";

export async function listTasks<T = Task>(
  workspaceId: string,
  client?: DbClient,
) {
  return selectMany<T>({
    table: "tasks",
    columns: TABLE_COLUMNS.tasks,
    filters: [{ op: "eq", column: "workspace_id", value: workspaceId }],
    orderBy: { column: "created_at", ascending: false },
    client,
  });
}

export async function listTaskSubtasks<T = Record<string, unknown>>(
  taskId?: string,
  client?: DbClient,
) {
  return selectMany<T>({
    table: "task_subtasks",
    columns: TABLE_COLUMNS.task_subtasks,
    filters: taskId ? [{ op: "eq", column: "task_id", value: taskId }] : undefined,
    orderBy: { column: "sort_order", ascending: true },
    client,
  });
}

export async function createTask<T = Task>(values: Record<string, unknown>, client?: DbClient) {
  return insertOne<T>({ table: "tasks", values, returning: TABLE_COLUMNS.tasks, client });
}

export async function updateTask<T = Task>(
  id: string,
  patch: Record<string, unknown>,
  opts?: { workspaceId?: string; client?: DbClient },
) {
  return updateById<T>({
    table: "tasks",
    id,
    patch,
    workspaceId: opts?.workspaceId,
    returning: TABLE_COLUMNS.tasks,
    client: opts?.client,
  });
}

export async function deleteTask(id: string, opts?: { workspaceId?: string; client?: DbClient }) {
  return deleteById({
    table: "tasks",
    id,
    workspaceId: opts?.workspaceId,
    client: opts?.client,
  });
}

export async function createTaskSubtask(values: Record<string, unknown>) {
  return insertOne<{ id: string }>({ table: "task_subtasks", values, returning: "id" });
}

export async function updateTaskSubtask(id: string, patch: Record<string, unknown>) {
  return updateById({ table: "task_subtasks", id, patch, returning: "id, is_completed, completed_at" });
}

export async function deleteTaskSubtask(id: string) {
  return deleteById({ table: "task_subtasks", id });
}
