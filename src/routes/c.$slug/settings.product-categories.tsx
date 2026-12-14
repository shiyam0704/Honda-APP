import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Bike,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Layers,
  Package,
  PauseCircle,
  Pencil,
  Plus,
  Power,
  Search,
  X,
} from "lucide-react";
import {
  deleteTaxonomyRow,
  formatTaxonomyDeleteError,
  listCategoriesDetailed,
  listProducts,
  listVehicleModels,
  saveCategoryRecord,
  unwrap,
  updateTaxonomyRow,
  type CategoryDetailRow,
} from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { AccessGuard } from "@/components/app/AccessGuard";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { DataTable } from "@/components/app/DataTable";
import { KpiCard } from "@/components/dashboard/KpiCard";
import { ConfirmDeleteButton } from "@/components/app/ConfirmDeleteButton";
import { TextField } from "@/components/app/FormFields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTableSort } from "@/hooks/use-table-sort";
import { useWorkspaceFormat } from "@/lib/format";
import { fmtNumber } from "@/lib/dashboard";
import {
  computeProductCountsByCategory,
  invalidateCategoryQueries,
  normalizeCategoryCode,
  validateCategoryInput,
} from "@/lib/product-categories";

export const Route = createFileRoute("/c/$slug/settings/product-categories")({
  head: () => ({
    meta: [
      { title: "Product Categories — Smart Work Plus" },
      { name: "description", content: "Manage product category master and category codes." },
    ],
  }),
  component: () => (
    <AccessGuard require="settings.product_categories.view">
      <ProductCategoriesPage />
    </AccessGuard>
  ),
});

interface FormState {
  id?: string;
  name: string;
  code: string;
  description: string;
  displayOrder: string;
  active: boolean;
}

const EMPTY_FORM: FormState = {
  name: "",
  code: "",
  description: "",
  displayOrder: "0",
  active: true,
};

const PAGE_SIZE = 20;

interface EnrichedCategory extends CategoryDetailRow {
  productCount: number;
  modelCount: number;
}

function ProductCategoriesPage() {
  const { slug } = Route.useParams();
  const { currentWorkspace, hasPermission, isAdmin } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const qc = useQueryClient();
  const { formatDate } = useWorkspaceFormat();

  const canManage = hasPermission("settings.product_categories.manage") || isAdmin;
  const canViewProductSetup = hasPermission("products.view") || isAdmin;

  // 1. Load categories (reusing product_master 30m cache policy + extended-column fallback)
  const categoriesQ = useQuery({
    queryKey: ["categories-detailed", wsId],
    enabled: !!wsId,
    staleTime: 30 * 60_000,
    placeholderData: keepPreviousData,
    queryFn: async () => listCategoriesDetailed(wsId!),
  });

  // 2. Load product & model links for real product counts
  const productsQ = useQuery({
    queryKey: ["products", wsId, "category-counts"],
    enabled: !!wsId,
    staleTime: 30 * 60_000,
    placeholderData: keepPreviousData,
    queryFn: async () =>
      unwrap(
        await listProducts<{
          id: string;
          category_id: string | null;
          vehicle_model_id: string | null;
        }>(wsId!, { columns: "id, category_id, vehicle_model_id" }),
      ),
  });

  const modelsQ = useQuery({
    queryKey: ["vehicle_models", wsId],
    enabled: !!wsId,
    staleTime: 30 * 60_000,
    placeholderData: keepPreviousData,
    queryFn: async () =>
      unwrap(
        await listVehicleModels<{ id: string; name: string; category_id: string; active: boolean }>(
          wsId!,
          { columns: "id, name, category_id, active" },
        ),
      ),
  });

  const categories = useMemo(() => categoriesQ.data?.rows ?? [], [categoriesQ.data?.rows]);
  const supportsExtended = categoriesQ.data?.supportsExtended ?? false;

  const { productCountByCategory, modelCountByCategory, totalProducts } = useMemo(
    () => computeProductCountsByCategory(productsQ.data ?? [], modelsQ.data ?? []),
    [productsQ.data, modelsQ.data],
  );

  const enrichedRows = useMemo<EnrichedCategory[]>(
    () =>
      categories.map((c) => ({
        ...c,
        productCount: productCountByCategory.get(c.id) ?? 0,
        modelCount: modelCountByCategory.get(c.id) ?? 0,
      })),
    [categories, productCountByCategory, modelCountByCategory],
  );

  // Summary counts
  const totalCategories = enrichedRows.length;
  const activeCategories = useMemo(
    () => enrichedRows.filter((r) => r.active).length,
    [enrichedRows],
  );
  const inactiveCategories = totalCategories - activeCategories;

  // Search, status filter, sort & pagination
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [page, setPage] = useState(1);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedRows.filter((r) => {
      if (statusFilter === "active" && !r.active) return false;
      if (statusFilter === "inactive" && r.active) return false;
      if (
        q &&
        !r.name.toLowerCase().includes(q) &&
        !r.code.toLowerCase().includes(q) &&
        !(r.description ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [enrichedRows, search, statusFilter]);

  const sorter = useTableSort<EnrichedCategory>({
    code: (r) => r.code,
    name: (r) => r.name,
    products: (r) => r.productCount,
    status: (r) => (r.active ? 1 : 0),
    created: (r) => r.created_at,
  });

  const sortedRows = useMemo(() => sorter.sortRows(filteredRows), [sorter, filteredRows]);
  const totalPages = Math.max(1, Math.ceil(sortedRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => sortedRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [sortedRows, safePage],
  );

  // Modal state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const editingCategory = useMemo(
    () => (form.id ? enrichedRows.find((r) => r.id === form.id) ?? null : null),
    [form.id, enrichedRows],
  );

  function openNew() {
    setForm({
      ...EMPTY_FORM,
      displayOrder: String(enrichedRows.length),
    });
    setFormError(null);
    setDialogOpen(true);
  }

  function openEdit(row: EnrichedCategory) {
    setForm({
      id: row.id,
      name: row.name,
      code: row.code,
      description: row.description ?? "",
      displayOrder: String(row.display_order ?? 0),
      active: row.active,
    });
    setFormError(null);
    setDialogOpen(true);
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!wsId) throw new Error("Workspace is still loading. Please try again.");
      const check = validateCategoryInput(
        {
          name: form.name,
          code: form.code,
          description: form.description,
          displayOrder: form.displayOrder,
        },
        categories,
        form.id,
      );
      if (!check.ok || !check.normalized) {
        throw new Error(check.error ?? "Invalid category details.");
      }

      const res = await saveCategoryRecord({
        id: form.id,
        workspaceId: wsId,
        name: check.normalized.name,
        code: check.normalized.code,
        description: check.normalized.description,
        displayOrder: check.normalized.displayOrder,
        active: form.active,
        supportsExtended,
      });

      return {
        ...res,
        hadExtendedInput:
          Boolean(check.normalized.description) || check.normalized.displayOrder > 0,
        isEdit: Boolean(form.id),
        name: check.normalized.name,
      };
    },
    onSuccess: (res) => {
      invalidateCategoryQueries(qc, wsId);
      setDialogOpen(false);
      setFormError(null);
      if (!res.extendedSaved && res.hadExtendedInput) {
        toast.success(
          `${res.isEdit ? "Updated" : "Created"} "${res.name}". Run the pending SQL migration to store Description & Display Order.`,
        );
      } else {
        toast.success(res.isEdit ? `Updated "${res.name}"` : `Added category "${res.name}"`);
      }
    },
    onError: (e) => {
      const msg = e instanceof Error ? e.message : "Failed to save category";
      const friendly = /duplicate|unique/i.test(msg)
        ? "That category name or code already exists in this company."
        : msg;
      setFormError(friendly);
      toast.error(friendly);
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async (row: EnrichedCategory) => {
      const nextActive = !row.active;
      unwrap(await updateTaxonomyRow("categories", row.id, { active: nextActive }));
      return { row, nextActive };
    },
    onSuccess: ({ row, nextActive }) => {
      invalidateCategoryQueries(qc, wsId);
      toast.success(
        nextActive
          ? `Activated "${row.name}"`
          : row.productCount > 0
            ? `Deactivated "${row.name}" — ${row.productCount} existing product${row.productCount === 1 ? "" : "s"} preserved`
            : `Deactivated "${row.name}"`,
      );
    },
    onError: (e) => {
      toast.error(e instanceof Error ? e.message : "Failed to update category status");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (row: EnrichedCategory) => {
      if (row.productCount > 0 || row.modelCount > 0) {
        throw new Error(
          `Cannot delete "${row.name}" because ${row.productCount} product(s) and ${row.modelCount} model(s) are linked. Deactivate it instead.`,
        );
      }
      unwrap(await deleteTaxonomyRow("categories", row.id));
      return row;
    },
    onSuccess: (row) => {
      invalidateCategoryQueries(qc, wsId);
      toast.success(`Deleted "${row.name}"`);
    },
    onError: (e) => toast.error(formatTaxonomyDeleteError(e, "category")),
  });

  const isLoading = categoriesQ.isLoading && categories.length === 0;

  return (
    <div className="min-w-0 overflow-x-hidden">
      <PageHeader
        title="Product Categories"
        subtitle="Manage product category master"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canViewProductSetup && (
              <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex">
                <Link to="/c/$slug/settings/products/categories" params={{ slug }}>
                  <Bike className="h-4 w-4" /> Models &amp; Variants
                </Link>
              </Button>
            )}
            {canManage && (
              <Button
                type="button"
                size="sm"
                onClick={openNew}
                className="bg-gradient-primary text-white shadow-glow"
              >
                <Plus className="h-4 w-4" /> Add Category
              </Button>
            )}
          </div>
        }
      />

      <div className="p-4 sm:p-6 space-y-4">
        {/* 4 Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard
            label="Total Categories"
            value={fmtNumber(totalCategories)}
            icon={Layers}
            tone="indigo"
          />
          <KpiCard
            label="Active Categories"
            value={fmtNumber(activeCategories)}
            icon={CheckCircle2}
            tone="emerald"
          />
          <KpiCard
            label="Inactive Categories"
            value={fmtNumber(inactiveCategories)}
            icon={PauseCircle}
            tone="amber"
          />
          <KpiCard
            label="Total Products"
            value={fmtNumber(totalProducts)}
            icon={Package}
            tone="sky"
          />
        </div>

        {/* Search & Status Filter Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by category name or code…"
              aria-label="Search categories"
              className="h-10 sm:h-9 pl-9 pr-8"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setPage(1);
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v as "all" | "active" | "inactive");
              setPage(1);
            }}
          >
            <SelectTrigger
              aria-label="Filter by status"
              className="h-10 w-full sm:h-9 sm:w-[170px]"
            >
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
            </SelectContent>
          </Select>

          <div className="text-xs text-muted-foreground sm:ml-auto whitespace-nowrap">
            Showing {sortedRows.length} of {totalCategories} categor
            {totalCategories === 1 ? "y" : "ies"}
          </div>
        </div>

        {/* Content: Loading / Empty / Table (Desktop) + Cards (Mobile) */}
        {isLoading ? (
          <div className="glass rounded-2xl p-8 text-center text-sm text-muted-foreground">
            Loading product categories…
          </div>
        ) : sortedRows.length === 0 ? (
          <EmptyState
            icon={Layers}
            title={
              totalCategories === 0 ? "No product categories yet" : "No matching categories"
            }
            description={
              totalCategories === 0
                ? "Create your first product category (such as SC · Scooter or MC · Motorcycle) to organize models and products."
                : "Try clearing your search or status filter."
            }
            action={
              totalCategories === 0 && canManage ? (
                <Button
                  type="button"
                  onClick={openNew}
                  className="bg-gradient-primary text-white"
                >
                  <Plus className="h-4 w-4" /> Add Category
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block">
              <DataTable
                columns={[
                  { label: "Category Code", sortKey: "code" },
                  { label: "Category Name", sortKey: "name" },
                  { label: "Description" },
                  { label: "Product Count", sortKey: "products" },
                  { label: "Status", sortKey: "status" },
                  { label: "Created Date", sortKey: "created" },
                  ...(canManage ? [{ label: "Actions" }] : []),
                ]}
                sort={sorter.sort}
                onSortChange={sorter.toggleSort}
              >
                {pagedRows.map((row) => {
                  const hasLinks = row.productCount > 0 || row.modelCount > 0;
                  return (
                    <tr
                      key={row.id}
                      className={`border-b border-glass-border/60 last:border-0 transition-colors hover:bg-muted/30 ${
                        row.active ? "" : "opacity-70"
                      }`}
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-secondary/70 text-foreground border border-glass-border">
                          {row.code}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{row.name}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {row.modelCount} model{row.modelCount === 1 ? "" : "s"}
                          {supportsExtended && row.display_order > 0
                            ? ` · Order ${row.display_order}`
                            : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-[260px]">
                        <span
                          className="text-xs text-muted-foreground line-clamp-2"
                          title={row.description ?? undefined}
                        >
                          {row.description || "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 rounded-full bg-secondary/60 px-2.5 py-0.5 text-xs font-semibold tabular-nums">
                          {fmtNumber(row.productCount)}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            row.active
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              row.active ? "bg-emerald-500" : "bg-muted-foreground"
                            }`}
                          />
                          {row.active ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap tabular-nums">
                        {formatDate(row.created_at) || "—"}
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2 text-xs gap-1"
                              onClick={() => openEdit(row)}
                              aria-label={`Edit ${row.name}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={toggleActiveMutation.isPending}
                              className={`h-8 px-2 text-xs gap-1 ${
                                row.active
                                  ? "text-amber-600 hover:text-amber-700 dark:text-amber-400"
                                  : "text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
                              }`}
                              onClick={() => toggleActiveMutation.mutate(row)}
                              title={
                                row.active && row.productCount > 0
                                  ? `Deactivate instead of deleting (${row.productCount} linked products preserved)`
                                  : row.active
                                    ? "Deactivate category"
                                    : "Activate category"
                              }
                            >
                              <Power className="h-3.5 w-3.5" />
                              {row.active ? "Deactivate" : "Activate"}
                            </Button>
                            {!hasLinks && (
                              <ConfirmDeleteButton
                                title="Delete category"
                                disabled={deleteMutation.isPending}
                                description={
                                  <>
                                    Delete unused category{" "}
                                    <span className="font-medium">{row.name}</span> ({row.code})?
                                  </>
                                }
                                onConfirm={() => deleteMutation.mutate(row)}
                              />
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </DataTable>
            </div>

            {/* Mobile Card List (no horizontal overflow) */}
            <div className="space-y-2.5 md:hidden">
              {pagedRows.map((row) => {
                const hasLinks = row.productCount > 0 || row.modelCount > 0;
                return (
                  <div
                    key={row.id}
                    className={`glass rounded-2xl p-4 shadow-card space-y-2.5 ${
                      row.active ? "" : "opacity-75"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-secondary/70 border border-glass-border">
                            {row.code}
                          </span>
                          <span className="font-medium text-sm truncate">{row.name}</span>
                        </div>
                        {row.description && (
                          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                            {row.description}
                          </p>
                        )}
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          row.active
                            ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {row.active ? "Active" : "Inactive"}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>
                        <strong className="text-foreground tabular-nums">
                          {fmtNumber(row.productCount)}
                        </strong>{" "}
                        product{row.productCount === 1 ? "" : "s"}
                      </span>
                      <span>
                        <strong className="text-foreground tabular-nums">
                          {fmtNumber(row.modelCount)}
                        </strong>{" "}
                        model{row.modelCount === 1 ? "" : "s"}
                      </span>
                      <span>Created {formatDate(row.created_at) || "—"}</span>
                    </div>

                    {canManage && (
                      <div className="pt-2 border-t border-glass-border/60 flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs gap-1 flex-1"
                          onClick={() => openEdit(row)}
                        >
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={toggleActiveMutation.isPending}
                          className="h-8 text-xs gap-1 flex-1"
                          onClick={() => toggleActiveMutation.mutate(row)}
                        >
                          <Power className="h-3.5 w-3.5" />
                          {row.active ? "Deactivate" : "Activate"}
                        </Button>
                        {!hasLinks && (
                          <ConfirmDeleteButton
                            title="Delete category"
                            disabled={deleteMutation.isPending}
                            description={
                              <>
                                Delete unused category{" "}
                                <span className="font-medium">{row.name}</span> ({row.code})?
                              </>
                            }
                            onConfirm={() => deleteMutation.mutate(row)}
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Pagination (shown when needed) */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
                <span>
                  Page {safePage} of {totalPages}
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2.5 text-xs"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" /> Prev
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2.5 text-xs"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Add / Edit Category Modal */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit Product Category" : "Add Product Category"}</DialogTitle>
            <DialogDescription>
              Category codes are used across Product Setup, Product Details, Excel imports, and
              reports.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setFormError(null);
              saveMutation.mutate();
            }}
            className="space-y-3.5"
          >
            {formError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {formError}
              </div>
            )}

            <TextField
              label="Category Name *"
              value={form.name}
              onChange={(v) => setForm((s) => ({ ...s, name: v }))}
              placeholder="e.g. Scooter, Motorcycle, Electric Vehicle"
              required
            />

            <TextField
              label="Category Code *"
              value={form.code}
              onChange={(v) => setForm((s) => ({ ...s, code: normalizeCategoryCode(v) }))}
              placeholder="e.g. SC, MC, EV, BW"
              maxLength={16}
              required
            />

            <div className="space-y-1.5">
              <Label htmlFor="cat-description">Description</Label>
              <Textarea
                id="cat-description"
                value={form.description}
                onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
                placeholder="Optional short description of this category"
                rows={2}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cat-display-order">Display Order</Label>
              <Input
                id="cat-display-order"
                type="number"
                min={0}
                step={1}
                value={form.displayOrder}
                onChange={(e) => setForm((s) => ({ ...s, displayOrder: e.target.value }))}
                placeholder="0"
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-glass-border px-3 py-2.5">
              <div>
                <Label htmlFor="cat-active" className="text-sm font-medium">
                  Active Status
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Inactive categories cannot be assigned to new products.
                </p>
              </div>
              <Switch
                id="cat-active"
                checked={form.active}
                onCheckedChange={(v) => setForm((s) => ({ ...s, active: v }))}
              />
            </div>

            {editingCategory && editingCategory.productCount > 0 && (
              <div className="flex items-start gap-2 rounded-xl border border-glass-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
                <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <span>
                  This category is linked to{" "}
                  <strong className="text-foreground">
                    {fmtNumber(editingCategory.productCount)} product
                    {editingCategory.productCount === 1 ? "" : "s"}
                  </strong>
                  . Permanent deletion is disabled; deactivating preserves all existing and
                  historical product records.
                </span>
              </div>
            )}

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={saveMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saveMutation.isPending}
                className="bg-gradient-primary text-white shadow-glow"
              >
                {saveMutation.isPending ? "Saving…" : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
