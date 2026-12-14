import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Package, Plus, Pencil, Trash2, Upload, ImageIcon, Search, X, Download, FileUp, FileSpreadsheet, LayoutGrid, Rows3, AlertTriangle, Info, CheckCircle2, ChevronDown, ChevronRight, Sparkles, Loader2 } from "lucide-react";
import {
  createTaxonomyRow,
  createTaxonomyRowsBatch,
  deleteTaxonomyRow,
  listProducts,
  TABLE_COLUMNS,
  unwrap,
  updateTaxonomyRow,
} from "@/services/database";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  OptimizedProductImage,
  ProductImageLightbox,
  type ProductImagePreviewTarget,
} from "@/components/products/OptimizedProductImage";
import {
  preloadProductThumbnails,
  uploadOptimizedProductPhoto,
} from "@/lib/product-image-cache";
import { useWorkspace } from "@/hooks/use-workspace";
import { AccessGuard } from "@/components/app/AccessGuard";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { DataTable } from "@/components/app/DataTable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TextField } from "@/components/app/FormFields";
import { Label } from "@/components/ui/label";
import { VehicleCascadeSelect, useVehicleCatalog, ColourSwatch } from "@/components/app/VehicleFields";
import { ConfirmDeleteButton } from "@/components/app/ConfirmDeleteButton";
import { useTableSort } from "@/hooks/use-table-sort";
import {
  buildAutoProductColumnMap,
  buildProductExportRows,
  downloadTemplate,
  downloadXlsx,
  planFullMasterResolution,
  prepareProductImport,
  PRODUCT_MAPPING_FIELDS,
  readProductImportSheet,
  type FullMasterResolutionPlan,
  type MissingMasterRef,
  type PreparedProductImportPlan,
  type ProductImportError,
  type ProductImportWarning,
  type ProductMasterOverrides,
  type ProductRowEdit,
} from "@/lib/products-xlsx";
import {
  fetchFreshProductMasters,
  findOrCreateCategory,
  findOrCreateColour,
  findOrCreateColourGroup,
  findOrCreateModel,
  findOrCreateVariant,
  isUniqueConflictError,
  resolveMissingMastersInOrder,
  type MasterResolutionFailure,
  type MasterStageKey,
} from "@/lib/product-masters";
import type { SmartSheetResult } from "@/components/app/ImportExportBar";


export const Route = createFileRoute("/c/$slug/products/details")({
  head: () => ({ meta: [{ title: "Product Details — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="products.view">
      <ProductsPage />
    </AccessGuard>
  ),
});

interface Product {
  id: string;
  workspace_id: string;
  sku: string;
  name: string;
  photo_url: string | null;
  category_id: string | null;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_group_id: string | null;
  colour_id: string | null;
  active: boolean;
}

interface FormState {
  id?: string;
  name: string;
  sku: string;
  photo_url: string | null;
  category_id: string | null;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_group_id: string | null;
  colour_id: string | null;
  active: boolean;
}

function emptyForm(): FormState {
  return { name: "", sku: "", photo_url: null, category_id: null, vehicle_model_id: null, vehicle_variant_id: null, colour_group_id: null, colour_id: null, active: true };
}

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp"];

function ProductsPage() {
  const { currentWorkspace, hasPermission, isAdmin } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const qc = useQueryClient();
  const canManage = hasPermission("products.manage") || isAdmin;
  const { categories, models, variants, colourGroups, colours } = useVehicleCatalog(wsId);

  const categoryById = useMemo(() => new Map(categories.map((t) => [t.id, t])), [categories]);
  const modelById = useMemo(() => new Map(models.map((m) => [m.id, m])), [models]);
  const variantById = useMemo(() => new Map(variants.map((v) => [v.id, v])), [variants]);
  const colourGroupById = useMemo(() => new Map(colourGroups.map((g) => [g.id, g])), [colourGroups]);
  const colourById = useMemo(() => new Map(colours.map((c) => [c.id, c])), [colours]);

  const rows = useQuery({
    queryKey: ["products", wsId],
    enabled: !!wsId,
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      return unwrap(
        await listProducts<Product>(wsId!, {
          columns: TABLE_COLUMNS.products,
          orderBy: { column: "created_at", ascending: false },
        }),
      );
    },
  });

  // Fallback photo: reuse a sibling product's photo (same variant+colour, else model+colour)
  const fallbackPhotoByKey = useMemo(() => {
    const byVariant = new Map<string, string>();
    const byModel = new Map<string, string>();
    for (const p of rows.data ?? []) {
      if (!p.photo_url || !p.colour_id) continue;
      if (p.vehicle_variant_id) {
        const k = `v:${p.vehicle_variant_id}|${p.colour_id}`;
        if (!byVariant.has(k)) byVariant.set(k, p.photo_url);
      }
      if (p.vehicle_model_id) {
        const k = `m:${p.vehicle_model_id}|${p.colour_id}`;
        if (!byModel.has(k)) byModel.set(k, p.photo_url);
      }
    }
    return { byVariant, byModel };
  }, [rows.data]);

  const resolvePhotoPath = useMemo(() => {
    return (r: { photo_url: string | null; colour_id: string | null; vehicle_variant_id: string | null; vehicle_model_id: string | null }) => {
      if (r.photo_url) return { path: r.photo_url, inherited: false };
      if (!r.colour_id) return { path: null, inherited: false };
      const v = r.vehicle_variant_id ? fallbackPhotoByKey.byVariant.get(`v:${r.vehicle_variant_id}|${r.colour_id}`) : undefined;
      if (v) return { path: v, inherited: true };
      const m = r.vehicle_model_id ? fallbackPhotoByKey.byModel.get(`m:${r.vehicle_model_id}|${r.colour_id}`) : undefined;
      if (m) return { path: m, inherited: true };
      return { path: null, inherited: false };
    };
  }, [fallbackPhotoByKey]);

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [uploading, setUploading] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<ProductImagePreviewTarget | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Warm the first screen of product thumbnails in background using persistent Cache API
  useEffect(() => {
    const paths = (rows.data ?? [])
      .slice(0, 36)
      .map((r) => resolvePhotoPath(r).path)
      .filter((p): p is string => !!p);
    if (paths.length === 0) return;
    void preloadProductThumbnails(paths, 36);
  }, [rows.data, resolvePhotoPath]);

  function openNew() { setForm(emptyForm()); setOpen(true); }
  function openEdit(r: Product) {
    setForm({
      id: r.id, name: r.name, sku: r.sku, photo_url: r.photo_url,
      category_id: r.category_id, vehicle_model_id: r.vehicle_model_id,
      vehicle_variant_id: r.vehicle_variant_id,
      colour_group_id: r.colour_group_id, colour_id: r.colour_id,
      active: r.active !== false,
    });
    setOpen(true);
  }

  async function onPickPhoto(f: File | null) {
    if (!f || !wsId) return;
    if (!ALLOWED_TYPES.includes(f.type)) { toast.error("Use PNG, JPG or WEBP."); return; }
    if (f.size > MAX_PHOTO_BYTES) { toast.error("Photo must be under 5MB."); return; }
    setUploading(true);
    try {
      const { path } = await uploadOptimizedProductPhoto({
        workspaceId: wsId,
        file: f,
        previousPath: form.photo_url,
      });
      setForm((s) => ({ ...s, photo_url: path }));
      toast.success("Optimised photo uploaded.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  const save = useMutation({
    mutationFn: async () => {
      if (!form.category_id) throw new Error("Category is required");
      if (!form.vehicle_model_id) throw new Error("Model is required");
      const payload = {
        workspace_id: wsId,
        name: form.name.trim(),
        sku: form.sku.trim(),
        photo_url: form.photo_url,
        category_id: form.category_id,
        vehicle_model_id: form.vehicle_model_id,
        vehicle_variant_id: form.vehicle_variant_id,
        colour_group_id: form.colour_group_id,
        colour_id: form.colour_id,
        active: form.active,
      };
      if (form.id) {
        unwrap(await updateTaxonomyRow("products", form.id, payload));
      } else {
        unwrap(await createTaxonomyRow("products", payload));
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["products", wsId] });
      qc.invalidateQueries({ queryKey: ["dashboard-counts", wsId] });
      qc.invalidateQueries({ queryKey: ["flow-dash", "masters", wsId] });
      setOpen(false);
      toast.success("Saved");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      unwrap(await deleteTaxonomyRow("products", id));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["products", wsId] });
      qc.invalidateQueries({ queryKey: ["dashboard-counts", wsId] });
      toast.success("Deleted");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const hasCatalog = categories.length > 0;

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 160);
  const [filterCategory, setFilterCategory] = useState("");
  const [filterModel, setFilterModel] = useState("");
  const [filterVariant, setFilterVariant] = useState("");
  const [filterColourGroup, setFilterColourGroup] = useState("");
  const [filterColour, setFilterColour] = useState("");
  const [filterStatus, setFilterStatus] = useState<"" | "active" | "inactive" | "nophoto">("");

  const modelOptions = useMemo(
    () => (filterCategory ? models.filter((m) => m.category_id === filterCategory) : models),
    [models, filterCategory],
  );
  const variantOptions = useMemo(
    () => (filterModel ? variants.filter((v) => v.vehicle_model_id === filterModel) : variants),
    [variants, filterModel],
  );
  const colourOptions = useMemo(
    () => (filterColourGroup ? colours.filter((c) => c.colour_group_id === filterColourGroup) : colours),
    [colours, filterColourGroup],
  );

  const filteredRows = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    const base = (rows.data ?? []).filter((r) => {
      if (filterCategory && r.category_id !== filterCategory) return false;
      if (filterModel && r.vehicle_model_id !== filterModel) return false;
      if (filterVariant && r.vehicle_variant_id !== filterVariant) return false;
      if (filterColourGroup && r.colour_group_id !== filterColourGroup) return false;
      if (filterColour && r.colour_id !== filterColour) return false;
      if (filterStatus === "active" && r.active === false) return false;
      if (filterStatus === "inactive" && r.active !== false) return false;
      if (filterStatus === "nophoto" && resolvePhotoPath(r).path) return false;
      return true;
    });
    if (!q) return base;
    return base.filter((r) => {
      const hay = [
        r.name,
        r.sku,
        r.vehicle_model_id ? modelById.get(r.vehicle_model_id)?.name : undefined,
        r.vehicle_variant_id ? variantById.get(r.vehicle_variant_id)?.name : undefined,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rows.data, debouncedSearch, filterCategory, filterModel, filterVariant, filterColourGroup, filterColour, filterStatus, modelById, variantById, resolvePhotoPath]);

  const sorter = useTableSort<(typeof filteredRows)[number]>({
    name: (r) => r.name,
    category: (r) => (r.category_id ? categoryById.get(r.category_id)?.name ?? "" : ""),
    model: (r) => (r.vehicle_model_id ? modelById.get(r.vehicle_model_id)?.name ?? "" : ""),
    variant: (r) => (r.vehicle_variant_id ? variantById.get(r.vehicle_variant_id)?.name ?? "" : ""),
    colour: (r) => (r.colour_id ? colourById.get(r.colour_id)?.name ?? "" : ""),
    status: (r) => (r.active === false ? 1 : 0),
  });

  const totalCount = rows.data?.length ?? 0;
  const hasFilters = !!(search || filterCategory || filterModel || filterVariant || filterColourGroup || filterColour || filterStatus);

  function clearFilters() {
    setSearch(""); setFilterCategory(""); setFilterModel(""); setFilterVariant(""); setFilterColourGroup(""); setFilterColour(""); setFilterStatus("");
  }

  const selectCls = "h-9 rounded-md border border-input bg-background text-foreground px-3 text-sm min-w-[9rem]";
  const [view, setView] = useState<"grid" | "table">("table");

  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  useEffect(() => {
    if (!activeCardId) return;
    const onDocDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest?.("[data-product-card]")) setActiveCardId(null);
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("touchstart", onDocDown);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("touchstart", onDocDown);
    };
  }, [activeCardId]);


  // ---- Export / Import helpers ----
  const importInput = useRef<HTMLInputElement>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [creatingMasterKey, setCreatingMasterKey] = useState<string | null>(null);
  const [bulkCreatingMasters, setBulkCreatingMasters] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<string>("");
  const [confirmResolveOpen, setConfirmResolveOpen] = useState(false);
  const [confirmPartialImport, setConfirmPartialImport] = useState(false);
  const [showColumnMapping, setShowColumnMapping] = useState(false);
  const [activeImportTab, setActiveImportTab] = useState<"missing" | "invalid" | "preview">("preview");
  const [newColourGroupName, setNewColourGroupName] = useState("");
  const [creatingColourGroup, setCreatingColourGroup] = useState(false);
  const [masterActionFeedback, setMasterActionFeedback] = useState<{
    summary: string;
    failures: MasterResolutionFailure[];
  } | null>(null);
  const [pendingImportFile, setPendingImportFile] = useState<File | null>(null);
  const [parsedSheet, setParsedSheet] = useState<SmartSheetResult | null>(null);
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});
  const [masterOverrides, setMasterOverrides] = useState<ProductMasterOverrides>({});
  const [rowEdits, setRowEdits] = useState<Record<number, ProductRowEdit>>({});
  const [newColourGroupChoice, setNewColourGroupChoice] = useState<Record<string, string>>({});

  const [importResult, setImportResult] = useState<{
    totalSourceRows: number;
    uniqueProductsCount: number;
    inserted: number;
    updated: number;
    existingCount: number;
    duplicateRowsCount: number;
    skippedCount: number;
    failedCount: number;
    errors: ProductImportError[];
    warnings: ProductImportWarning[];
    statusMessage: string;
    planItems: PreparedProductImportPlan["items"];
  } | null>(null);

  function onExportAll() {
    const all = rows.data ?? [];
    if (all.length === 0) { toast.error("Nothing to export"); return; }
    downloadXlsx(
      `products-all-${new Date().toISOString().slice(0, 10)}.xlsx`,
      buildProductExportRows(all, { categories, models, variants, colourGroups, colours }),
    );
  }

  const previewPlan = useMemo<PreparedProductImportPlan | null>(() => {
    if (!parsedSheet || !wsId) return null;
    return prepareProductImport(
      parsedSheet,
      wsId,
      {
        categories,
        models,
        variants,
        colourGroups,
        colours,
        existingProducts: rows.data ?? [],
      },
      {
        columnMap,
        overrides: masterOverrides,
        rowEdits,
      },
    );
  }, [parsedSheet, wsId, categories, models, variants, colourGroups, colours, rows.data, columnMap, masterOverrides, rowEdits]);

  const fullResolutionPlan = useMemo<FullMasterResolutionPlan | null>(() => {
    if (!parsedSheet || !wsId || !previewPlan || previewPlan.missingMasters.length === 0) return null;
    return planFullMasterResolution(
      parsedSheet,
      wsId,
      {
        categories,
        models,
        variants,
        colourGroups,
        colours,
        existingProducts: rows.data ?? [],
      },
      {
        columnMap,
        overrides: masterOverrides,
        rowEdits,
        perColourGroupChoice: newColourGroupChoice,
      },
    );
  }, [parsedSheet, wsId, previewPlan, categories, models, variants, colourGroups, colours, rows.data, columnMap, masterOverrides, rowEdits, newColourGroupChoice]);

  // Keep active tab focused on the most actionable view when counts change
  useEffect(() => {
    if (!previewPlan) return;
    if (previewPlan.items.length === 0 && previewPlan.errors.length > 0) {
      setShowColumnMapping(true);
    }
    setActiveImportTab((cur) => {
      if (cur === "missing" && previewPlan.missingMasters.length === 0) {
        return previewPlan.invalidCount > 0 ? "invalid" : "preview";
      }
      if (cur === "invalid" && previewPlan.invalidCount === 0) {
        return previewPlan.missingMasters.length > 0 ? "missing" : "preview";
      }
      return cur;
    });
    if (previewPlan.missingMasters.length === 0) {
      setConfirmResolveOpen(false);
    }
    if (previewPlan.invalidCount === 0 && previewPlan.missingMastersCount === 0) {
      setConfirmPartialImport(false);
    }
  }, [previewPlan]);

  function closeImportModal() {
    if (importing || bulkCreatingMasters || Boolean(creatingMasterKey)) return;
    setImportOpen(false);
    setPendingImportFile(null);
    setParsedSheet(null);
    setColumnMap({});
    setMasterOverrides({});
    setRowEdits({});
    setNewColourGroupChoice({});
    setMasterActionFeedback(null);
    setBulkProgress("");
    setConfirmResolveOpen(false);
    setConfirmPartialImport(false);
    setShowColumnMapping(false);
    setNewColourGroupName("");
    setImportResult(null);
  }

  async function onImportFile(file: File | null) {
    if (!file || !wsId) return;
    setImporting(true);
    setImportResult(null);
    setParsedSheet(null);
    setPendingImportFile(file);
    setMasterOverrides({});
    setRowEdits({});
    setNewColourGroupChoice({});
    setMasterActionFeedback(null);
    setBulkProgress("");
    setConfirmResolveOpen(false);
    setConfirmPartialImport(false);
    setShowColumnMapping(false);
    setImportOpen(true);
    try {
      const sheet = await readProductImportSheet(file);
      const autoMap = buildAutoProductColumnMap(sheet.headers);
      setParsedSheet(sheet);
      setColumnMap(autoMap);
      const initialPlan = prepareProductImport(
        sheet,
        wsId,
        {
          categories,
          models,
          variants,
          colourGroups,
          colours,
          existingProducts: rows.data ?? [],
        },
        { columnMap: autoMap },
      );
      if (initialPlan.items.length === 0 && initialPlan.errors.length > 0) {
        setShowColumnMapping(true);
        setActiveImportTab("preview");
      } else if (initialPlan.missingMasters.length > 0) {
        setActiveImportTab("missing");
      } else if (initialPlan.invalidCount > 0) {
        setActiveImportTab("invalid");
      } else {
        setActiveImportTab("preview");
      }
    } catch (e) {
      setImportResult({
        totalSourceRows: 0,
        uniqueProductsCount: 0,
        inserted: 0,
        updated: 0,
        existingCount: 0,
        duplicateRowsCount: 0,
        skippedCount: 0,
        failedCount: 1,
        errors: [{ rowNumber: 0, Code: "", Name: "", Error: e instanceof Error ? e.message : "Could not read file" }],
        warnings: [],
        statusMessage: "Import failed. Could not read the selected file.",
        planItems: [],
      });
    } finally {
      setImporting(false);
      if (importInput.current) importInput.current.value = "";
    }
  }

  async function onSwitchImportSheet(sheetName: string) {
    if (!pendingImportFile) return;
    setImporting(true);
    try {
      const sheet = await readProductImportSheet(pendingImportFile, { explicitSheetName: sheetName });
      setParsedSheet(sheet);
      setColumnMap(buildAutoProductColumnMap(sheet.headers));
      setMasterOverrides({});
      setRowEdits({});
      setNewColourGroupChoice({});
      setConfirmResolveOpen(false);
      setConfirmPartialImport(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read worksheet");
    } finally {
      setImporting(false);
    }
  }

  function setOverride(kind: keyof ProductMasterOverrides, key: string, id: string) {
    setMasterOverrides((prev) => {
      const nextGroup = { ...(prev[kind] ?? {}) };
      if (id) nextGroup[key] = id;
      else delete nextGroup[key];
      return { ...prev, [kind]: nextGroup };
    });
  }

  function updateRowEdit(rowNumber: number, patch: Partial<ProductRowEdit>) {
    setRowEdits((prev) => ({
      ...prev,
      [rowNumber]: { ...(prev[rowNumber] ?? {}), ...patch },
    }));
    setConfirmPartialImport(false);
  }

  function clearRowEdit(rowNumber: number) {
    setRowEdits((prev) => {
      const next = { ...prev };
      delete next[rowNumber];
      return next;
    });
  }

  async function refreshMasterCaches(keys: ("categories" | "vehicle_models" | "vehicle_variants" | "colour_groups" | "colours")[]) {
    if (!wsId || keys.length === 0) return;
    await Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: [k, wsId] })));
    await Promise.all(keys.map((k) => qc.refetchQueries({ queryKey: [k, wsId], type: "active" })));
  }

  const stageToCacheKey: Record<MasterStageKey, "categories" | "vehicle_models" | "vehicle_variants" | "colour_groups" | "colours"> = {
    categories: "categories",
    models: "vehicle_models",
    variants: "vehicle_variants",
    colourGroups: "colour_groups",
    colours: "colours",
  };

  async function createExplicitColourGroup() {
    if (!wsId || !canManage || creatingColourGroup) return;
    const trimmed = newColourGroupName.trim();
    if (!trimmed) {
      toast.error("Enter a Colour Group name first.");
      return;
    }
    setCreatingColourGroup(true);
    try {
      const res = await findOrCreateColourGroup(wsId, trimmed);
      await refreshMasterCaches(["colour_groups"]);
      setNewColourGroupName("");
      toast.success(
        res.action === "created"
          ? `Colour Group "${res.record.name}" created`
          : `Existing Colour Group "${res.record.name}" found`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create colour group");
    } finally {
      setCreatingColourGroup(false);
    }
  }

  async function createMissingMaster(ref: MissingMasterRef) {
    if (!wsId || !canManage || bulkCreatingMasters || creatingMasterKey) return;
    const busyKey = `${ref.kind}::${ref.key}`;
    setCreatingMasterKey(busyKey);
    setMasterActionFeedback(null);
    const touchedKeys: ("categories" | "vehicle_models" | "vehicle_variants" | "colour_groups" | "colours")[] = [];
    try {
      if (ref.kind === "category") {
        touchedKeys.push("categories");
        const res = await findOrCreateCategory(wsId, {
          label: ref.label,
          suggestedCode: ref.suggestedCode,
          suggestedName: ref.suggestedName,
        });
        toast.success(
          res.action === "created"
            ? `Category "${res.record.name}" (${res.record.code}) created`
            : `Reused existing category "${res.record.name}" (${res.record.code})`,
        );
      } else if (ref.kind === "model") {
        if (!ref.parentId) throw new Error("Resolve the parent category first");
        touchedKeys.push("vehicle_models");
        const res = await findOrCreateModel(wsId, ref.parentId, ref.label);
        toast.success(
          res.action === "created"
            ? `Model "${res.record.name}" created`
            : `Reused existing model "${res.record.name}"`,
        );
      } else if (ref.kind === "variant") {
        if (!ref.parentId) throw new Error("Resolve the parent model first");
        touchedKeys.push("vehicle_variants");
        const res = await findOrCreateVariant(wsId, ref.parentId, ref.label);
        toast.success(
          res.action === "created"
            ? `Variant "${res.record.name}" created`
            : `Reused existing variant "${res.record.name}"`,
        );
      } else if (ref.kind === "colourGroup") {
        touchedKeys.push("colour_groups");
        const res = await findOrCreateColourGroup(wsId, ref.label);
        toast.success(
          res.action === "created"
            ? `Colour Group "${res.record.name}" created`
            : `Reused existing colour group "${res.record.name}"`,
        );
      } else if (ref.kind === "colour") {
        const chosenGroupId = newColourGroupChoice[ref.key] || (!ref.ambiguousColourGroups?.length ? ref.parentId ?? "" : "");
        if (!chosenGroupId) {
          toast.error(
            ref.ambiguousColourGroups?.length
              ? `Select which Colour Group to use for "${ref.label}" first.`
              : `Select a Colour Group first to create "${ref.label}".`,
          );
          return;
        }
        touchedKeys.push("colours");
        const res = await findOrCreateColour(wsId, chosenGroupId, ref.label);
        toast.success(
          res.action === "created"
            ? `Colour "${res.record.name}" created`
            : `Reused existing colour "${res.record.name}"`,
        );
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not create master record";
      setMasterActionFeedback({
        summary: msg,
        failures: [{ kind: ref.kind, label: ref.label, error: msg }],
      });
      toast.error(msg);
    } finally {
      if (touchedKeys.length > 0) {
        await refreshMasterCaches(touchedKeys);
      }
      setCreatingMasterKey(null);
    }
  }

  async function resolveAllMissingMasters() {
    if (!wsId || !canManage || !parsedSheet || bulkCreatingMasters || creatingMasterKey) return;
    setBulkCreatingMasters(true);
    setConfirmResolveOpen(false);
    setBulkProgress("Loading current workspace master records…");
    setMasterActionFeedback(null);
    try {
      const summary = await resolveMissingMastersInOrder({
        workspaceId: wsId,
        parsedSheet,
        columnMap,
        overrides: masterOverrides,
        rowEdits,
        existingProducts: rows.data ?? [],
        includeColours: true,
        perColourGroupChoice: newColourGroupChoice,
        onProgress: (msg) => setBulkProgress(msg),
        onStageComplete: async (stage) => {
          await refreshMasterCaches([stageToCacheKey[stage]]);
        },
      });

      const { counts, failures, skippedColoursWithoutGroup, skippedAmbiguousColours } = summary;
      const createdParts = [
        counts.categories.created ? `${counts.categories.created} categor${counts.categories.created === 1 ? "y" : "ies"}` : "",
        counts.models.created ? `${counts.models.created} model${counts.models.created === 1 ? "" : "s"}` : "",
        counts.variants.created ? `${counts.variants.created} variant${counts.variants.created === 1 ? "" : "s"}` : "",
        counts.colourGroups.created ? `${counts.colourGroups.created} colour group${counts.colourGroups.created === 1 ? "" : "s"}` : "",
        counts.colours.created ? `${counts.colours.created} colour${counts.colours.created === 1 ? "" : "s"}` : "",
      ].filter(Boolean);

      const reusedTotal =
        counts.categories.reused +
        counts.models.reused +
        counts.variants.reused +
        counts.colourGroups.reused +
        counts.colours.reused;

      const summaryParts: string[] = [];
      if (createdParts.length > 0) summaryParts.push(`Created ${createdParts.join(", ")}`);
      if (reusedTotal > 0) summaryParts.push(`reused ${reusedTotal} existing master${reusedTotal === 1 ? "" : "s"}`);
      if (failures.length > 0) summaryParts.push(`${failures.length} failed`);
      if (skippedAmbiguousColours > 0) {
        summaryParts.push(`${skippedAmbiguousColours} ambiguous colour${skippedAmbiguousColours === 1 ? "" : "s"} awaiting group selection`);
      }
      if (skippedColoursWithoutGroup > 0) {
        summaryParts.push(`${skippedColoursWithoutGroup} colour${skippedColoursWithoutGroup === 1 ? "" : "s"} missing a Colour Group`);
      }

      const feedbackText =
        summaryParts.length > 0
          ? summaryParts.join(" · ")
          : "All resolvable missing masters are up to date.";

      setMasterActionFeedback({ summary: feedbackText, failures });

      if (failures.length > 0) {
        toast.error(feedbackText);
      } else if (createdParts.length > 0 || reusedTotal > 0) {
        toast.success(feedbackText);
      } else {
        toast.info(feedbackText);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to resolve missing masters";
      setMasterActionFeedback({ summary: msg, failures: [{ kind: "category", label: "Master setup", error: msg }] });
      toast.error(msg);
    } finally {
      await refreshMasterCaches(["categories", "vehicle_models", "vehicle_variants", "colour_groups", "colours"]);
      setBulkProgress("");
      setBulkCreatingMasters(false);
    }
  }

  async function confirmProductImport() {
    if (!parsedSheet || !wsId || importing || bulkCreatingMasters || Boolean(creatingMasterKey)) return;
    setImporting(true);
    setConfirmPartialImport(false);
    try {
      // Fetch fresh masters AND fresh existing products so every foreign key uses actual saved DB IDs
      const [freshMasters, freshRes] = await Promise.all([
        fetchFreshProductMasters(wsId),
        listProducts<Product>(wsId, {
          columns: TABLE_COLUMNS.products,
          orderBy: { column: "created_at", ascending: false },
        }),
      ]);
      const existingProducts = freshRes.ok && freshRes.data ? freshRes.data : (rows.data ?? []);

      const plan = prepareProductImport(
        parsedSheet,
        wsId,
        {
          categories: freshMasters.categories,
          models: freshMasters.models,
          variants: freshMasters.variants,
          colourGroups: freshMasters.colourGroups,
          colours: freshMasters.colours,
          existingProducts,
        },
        {
          columnMap,
          overrides: masterOverrides,
          rowEdits,
        },
      );

      const errors = [...plan.errors];
      const warnings = [...plan.warnings];
      let inserted = 0;
      let existingCount = plan.existingProductsCount;
      let failedCount = 0;

      const CHUNK = 100;
      for (let start = 0; start < plan.toInsert.length; start += CHUNK) {
        const slice = plan.toInsert.slice(start, start + CHUNK);
        const res = await createTaxonomyRowsBatch(
          "products",
          slice.map((item) => item.payload),
          "id",
        );
        if (res.ok && res.data && res.data.length === slice.length) {
          inserted += res.data.length;
        } else {
          for (const item of slice) {
            const single = await createTaxonomyRow("products", item.payload, "id");
            if (single.ok && single.data?.id) {
              inserted++;
            } else if (isUniqueConflictError(single.error)) {
              existingCount++;
              warnings.push({
                rowNumber: item.rowNumber,
                Code: item.sku,
                Name: item.name,
                Kind: "Duplicate SKU (existing)",
                Detail: `SKU "${item.sku}" already exists in Product Details`,
              });
            } else {
              failedCount++;
              errors.push({
                rowNumber: item.rowNumber,
                Code: item.sku,
                Name: item.name,
                Error: single.error?.message ?? res.error?.message ?? "Failed to insert product",
              });
            }
          }
        }
      }

      if (inserted > 0) {
        await Promise.all([
          qc.invalidateQueries({ queryKey: ["products", wsId] }),
          qc.invalidateQueries({ queryKey: ["dashboard-counts", wsId] }),
          qc.invalidateQueries({ queryKey: ["active-product-sets", wsId] }),
        ]);
        await qc.refetchQueries({ queryKey: ["products", wsId], type: "active" });
      }

      const skippedCount = existingCount + plan.duplicateSourceRowsCount + plan.invalidCount + plan.missingMastersCount;
      let statusMessage: string;
      if (plan.statusMessage) {
        statusMessage = plan.statusMessage;
      } else if (failedCount > 0) {
        statusMessage = `Import finished with ${failedCount} save error${failedCount === 1 ? "" : "s"}. ${inserted} inserted, ${existingCount} existing, ${errors.length} total issue${errors.length === 1 ? "" : "s"}.`;
      } else if (inserted > 0 && errors.length === 0) {
        statusMessage = `Import completed successfully. ${inserted} unique product${inserted === 1 ? "" : "s"} inserted from ${plan.totalSourceRows} source row${plan.totalSourceRows === 1 ? "" : "s"}.`;
      } else if (inserted > 0 && errors.length > 0) {
        statusMessage = `Partial import completed. ${inserted} valid product${inserted === 1 ? "" : "s"} inserted; ${plan.invalidCount + plan.missingMastersCount} row${plan.invalidCount + plan.missingMastersCount === 1 ? "" : "s"} skipped due to validation/master issues.`;
      } else if (inserted === 0 && errors.length === 0 && existingCount > 0) {
        statusMessage = `All ${existingCount} unique product${existingCount === 1 ? "" : "s"} already exist in the catalog. No new products needed.`;
      } else if (plan.totalSourceRows === 0) {
        statusMessage = "No product data found.";
      } else {
        statusMessage = `Import did not insert any products. ${errors.length} issue${errors.length === 1 ? "" : "s"} need attention.`;
      }

      setImportResult({
        totalSourceRows: plan.totalSourceRows,
        uniqueProductsCount: plan.uniqueProductsCount,
        inserted,
        updated: 0,
        existingCount,
        duplicateRowsCount: plan.duplicateSourceRowsCount,
        skippedCount,
        failedCount,
        errors,
        warnings,
        statusMessage,
        planItems: plan.items,
      });

      if (failedCount > 0) {
        toast.error(`${failedCount} product${failedCount === 1 ? "" : "s"} failed to save`);
      } else if (inserted > 0 && errors.length === 0) {
        toast.success(`Imported ${inserted} product${inserted === 1 ? "" : "s"}`);
      } else if (inserted > 0) {
        toast.warning(`Imported ${inserted} valid product${inserted === 1 ? "" : "s"}; ${errors.length} skipped`);
      } else if (errors.length > 0) {
        toast.error(`${errors.length} product issue${errors.length === 1 ? "" : "s"} found`);
      } else if (existingCount > 0) {
        toast.info("All detected products already exist in the catalog.");
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Import failed";
      setImportResult({
        totalSourceRows: 0,
        uniqueProductsCount: 0,
        inserted: 0,
        updated: 0,
        existingCount: 0,
        duplicateRowsCount: 0,
        skippedCount: 0,
        failedCount: 1,
        errors: [{ rowNumber: 0, Code: "", Name: "", Error: msg }],
        warnings: [],
        statusMessage: "Import failed.",
        planItems: [],
      });
      toast.error(msg);
    } finally {
      setImporting(false);
    }
  }

  async function downloadSummaryReport() {
    if (!importResult) return;
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    const summaryRows = [
      { Metric: "Total source rows", Count: importResult.totalSourceRows },
      { Metric: "Unique products detected", Count: importResult.uniqueProductsCount },
      { Metric: "Inserted products", Count: importResult.inserted },
      { Metric: "Updated products", Count: importResult.updated },
      { Metric: "Existing products", Count: importResult.existingCount },
      { Metric: "Skipped rows", Count: importResult.skippedCount },
      { Metric: "Failed saves", Count: importResult.failedCount },
      { Metric: "Duplicate vehicle rows grouped", Count: importResult.duplicateRowsCount },
      { Metric: "Errors", Count: importResult.errors.length },
      { Metric: "Warnings", Count: importResult.warnings.length },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows, { header: ["Metric", "Count"] }), "Summary");
    if (importResult.planItems.length > 0) {
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          importResult.planItems.map((i) => ({
            Row: i.rowNumber,
            SourceRows: i.sourceRowCount,
            Code: i.sku,
            Name: i.name,
            Category: i.categoryName || i.categoryCode,
            Model: i.modelName,
            Variant: i.variantName,
            Colour: i.colourName,
            Status: i.status,
            Detail: i.reason ?? "",
          })),
        ),
        "Products",
      );
    }
    if (importResult.warnings.length > 0) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(importResult.warnings, { header: ["rowNumber", "Code", "Name", "Kind", "Detail"] }), "Warnings");
    }
    if (importResult.errors.length > 0) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(importResult.errors, { header: ["rowNumber", "Code", "Name", "Field", "Error"] }), "Errors");
    }
    XLSX.writeFile(wb, `products-import-report-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }



  return (
    <div>
      <PageHeader
        title="Product Details"
        subtitle={totalCount > 0 ? `${filteredRows.length} of ${totalCount} products` : "Vehicles in your catalog"}
        actions={canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <input ref={importInput} type="file" accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => void onImportFile(e.target.files?.[0] ?? null)} />
            <Button variant="outline" size="sm" onClick={() => downloadTemplate()} title="Download template">
              <FileSpreadsheet className="h-4 w-4" /> <span className="hidden sm:inline">Template</span>
            </Button>
            <Button variant="outline" size="sm" onClick={onExportAll} disabled={(rows.data ?? []).length === 0} title="Export all products">
              <Download className="h-4 w-4" /> <span className="hidden sm:inline">Export all</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => importInput.current?.click()} title="Import from Excel">
              <FileUp className="h-4 w-4" /> <span className="hidden sm:inline">Import</span>
            </Button>
            <Button onClick={openNew} disabled={!hasCatalog} className="bg-gradient-primary text-white shadow-glow">
              <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Add</span>
            </Button>
          </div>
        )}
      />

      <div className="p-4 sm:p-6">
        {!hasCatalog && (
          <div className="mb-4 glass rounded-2xl p-4 text-sm">
            Set up <span className="font-medium">Categories, Models &amp; Colours</span> in Settings → Product Setup before adding products.
          </div>
        )}
        {totalCount > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[12rem]">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, code, model or variant…"
                className="pl-8 h-9"
              />
            </div>
            <select
              className={selectCls}
              value={filterCategory}
              onChange={(e) => { setFilterCategory(e.target.value); setFilterModel(""); setFilterVariant(""); }}
            >
              <option value="">All categories</option>
              {categories.map((t) => <option key={t.id} value={t.id}>{t.code} · {t.name}</option>)}
            </select>
            <select
              className={selectCls}
              value={filterModel}
              onChange={(e) => { setFilterModel(e.target.value); setFilterVariant(""); }}
            >
              <option value="">All models</option>
              {modelOptions.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <select
              className={selectCls}
              value={filterVariant}
              onChange={(e) => setFilterVariant(e.target.value)}
            >
              <option value="">All variants</option>
              {variantOptions.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
            <select
              className={selectCls}
              value={filterColourGroup}
              onChange={(e) => { setFilterColourGroup(e.target.value); setFilterColour(""); }}
            >
              <option value="">All colour groups</option>
              {colourGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            <select
              className={selectCls}
              value={filterColour}
              onChange={(e) => setFilterColour(e.target.value)}
            >
              <option value="">All colours</option>
              {colourOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select
              className={selectCls}
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as "" | "active" | "inactive" | "nophoto")}
            >
              <option value="">All status</option>
              <option value="active">Active only</option>
              <option value="inactive">Inactive only</option>
              <option value="nophoto">No photo</option>
            </select>

            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <X className="h-4 w-4" /> Clear
              </Button>
            )}
            <div className="ml-auto inline-flex rounded-md border border-input overflow-hidden">
              <button
                type="button"
                onClick={() => setView("grid")}
                className={`px-2.5 h-9 inline-flex items-center gap-1 text-xs ${view === "grid" ? "bg-secondary text-foreground" : "bg-transparent text-muted-foreground hover:text-foreground"}`}
                title="Grid view"
              >
                <LayoutGrid className="h-4 w-4" /> <span className="hidden sm:inline">Grid</span>
              </button>
              <button
                type="button"
                onClick={() => setView("table")}
                className={`px-2.5 h-9 inline-flex items-center gap-1 text-xs border-l border-input ${view === "table" ? "bg-secondary text-foreground" : "bg-transparent text-muted-foreground hover:text-foreground"}`}
                title="Table view"
              >
                <Rows3 className="h-4 w-4" /> <span className="hidden sm:inline">Table</span>
              </button>
            </div>
          </div>
        )}

        {rows.isLoading ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : totalCount === 0 ? (
          <EmptyState
            icon={Package}
            title="No products yet"
            description={canManage ? (hasCatalog ? "Add your first vehicle." : "Complete product setup first.") : undefined}
            action={canManage && hasCatalog ? <Button onClick={openNew} className="bg-gradient-primary text-white"><Plus className="h-4 w-4" /> Add</Button> : undefined}
          />
        ) : filteredRows.length === 0 ? (
          <div className="glass rounded-2xl p-8 text-center text-sm text-muted-foreground">
            No products match filters.
          </div>
        ) : view === "grid" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
            {filteredRows.map((r, idx) => {
              const v = r.vehicle_variant_id ? variantById.get(r.vehicle_variant_id) : null;
              const c = r.colour_id ? colourById.get(r.colour_id) : null;
              const resolved = resolvePhotoPath(r);
              return (
                <div
                  key={r.id}
                  data-product-card
                  className={`glass rounded-2xl shadow-card p-2 flex flex-col gap-2 group ${r.active === false ? "opacity-60" : ""}`}
                  onClick={() => setActiveCardId((cur) => (cur === r.id ? cur : r.id))}
                >
                  <div className="relative aspect-[4/3] w-full rounded-xl bg-white overflow-hidden flex items-center justify-center p-2">
                    {resolved.path ? (
                      <>
                        <OptimizedProductImage
                          path={resolved.path}
                          alt={r.name}
                          variant="medium"
                          priority={idx < 12 ? "high" : "low"}
                          className="h-full w-full flex items-center justify-center"
                          fallbackIconClassName="h-6 w-6 text-muted-foreground"
                          onPreviewClick={() =>
                            setPreviewTarget({
                              path: resolved.path!,
                              name: r.name,
                              sku: r.sku,
                              subtitle: [v?.name, c?.name].filter(Boolean).join(" · "),
                            })
                          }
                        />
                        {resolved.inherited && (
                          <span className="absolute bottom-1.5 left-1.5 text-[9px] px-1.5 py-0.5 rounded-full bg-background/85 backdrop-blur border border-glass-border text-muted-foreground">
                            Inherited
                          </span>
                        )}
                      </>
                    ) : (
                      <ImageIcon className="h-6 w-6 text-muted-foreground" />
                    )}
                    {c && (
                      <div className="absolute top-1.5 left-1.5 flex items-center gap-1 rounded-full bg-background/85 backdrop-blur border border-glass-border pl-1 pr-1.5 py-0.5 max-w-[calc(100%-0.75rem)]">
                        <span
                          className="inline-block h-2 w-2 rounded-full border border-glass-border shrink-0"
                          style={{ backgroundColor: c.hex ?? "transparent" }}
                        />
                        <span className="text-[10px] font-medium truncate" title={c.name}>{c.name}</span>
                      </div>
                    )}
                    {canManage && (
                      <div
                        className={`absolute top-1.5 right-1.5 flex items-center gap-0.5 rounded-full bg-background/85 backdrop-blur border border-glass-border transition-opacity ${activeCardId === r.id ? "opacity-100" : "opacity-0"} group-hover:opacity-100`}
                      >
                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={(e) => { e.stopPropagation(); openEdit(r); }}><Pencil className="h-3 w-3" /></Button>
                        <ConfirmDeleteButton stopPropagation size="icon" className="h-6 w-6 text-destructive" iconClassName="h-3 w-3" description={<>Delete product <span className="font-medium">{r.name}</span>?</>} onConfirm={() => del.mutate(r.id)} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 text-center px-1">
                    <div className="font-semibold text-xs truncate" title={r.name}>{r.name}</div>
                    {r.active === false && (
                      <div className="mt-0.5"><span className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">Inactive</span></div>
                    )}
                    <div className="text-[11px] text-muted-foreground truncate mt-0.5">{v?.name ?? "—"}</div>
                  </div>
                </div>
              );
            })}
          </div>

        ) : (
          <DataTable
            columns={[
              { label: "Photo" },
              { label: "Name / Code", sortKey: "name" },
              { label: "Category", sortKey: "category" },
              { label: "Model", sortKey: "model" },
              { label: "Variant", sortKey: "variant" },
              { label: "Colour", sortKey: "colour" },
              { label: "Status", sortKey: "status" },
              ...(canManage ? [{ label: "Actions" }] : []),
            ]}
            sort={sorter.sort}
            onSortChange={sorter.toggleSort}
          >
            {sorter.sortRows(filteredRows).map((r, idx) => {
              const t = r.category_id ? categoryById.get(r.category_id) : null;
              const m = r.vehicle_model_id ? modelById.get(r.vehicle_model_id) : null;
              const v = r.vehicle_variant_id ? variantById.get(r.vehicle_variant_id) : null;
              const g = r.colour_group_id ? colourGroupById.get(r.colour_group_id) : null;
              const c = r.colour_id ? colourById.get(r.colour_id) : null;
              const resolvedRow = resolvePhotoPath(r);
              return (
                <tr key={r.id} className="border-b border-glass-border/60 last:border-0">
                  <td className="px-4 py-3">
                    <OptimizedProductImage
                      path={resolvedRow.path}
                      alt={r.name}
                      variant="thumb"
                      priority={idx < 16 ? "high" : "low"}
                      className="h-12 w-16 rounded-lg bg-white overflow-hidden flex items-center justify-center p-1"
                      onPreviewClick={
                        resolvedRow.path
                          ? () =>
                              setPreviewTarget({
                                path: resolvedRow.path!,
                                name: r.name,
                                sku: r.sku,
                                subtitle: [m?.name, v?.name, c?.name].filter(Boolean).join(" · "),
                              })
                          : undefined
                      }
                    />
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{r.name}</div>
                    <div className="font-mono text-xs text-muted-foreground">{r.sku}</div>
                  </td>
                  <td className="px-4 py-3 text-sm">
                    {t ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-secondary/60 text-muted-foreground">{t.code}</span>
                        <span>{t.name}</span>
                      </span>
                    ) : "—"}
                  </td>
                  <td className="px-4 py-3 text-sm">{m?.name ?? "—"}</td>
                  <td className="px-4 py-3 text-sm">{v?.name ?? "—"}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-0.5">
                      <ColourSwatch hex={c?.hex ?? null} name={c?.name ?? "—"} />
                      {g && <span className="text-xs text-muted-foreground">{g.name}</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm">
                    {r.active === false
                      ? <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">Inactive</span>
                      : <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">Active</span>}
                  </td>
                  {canManage && (
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(r)}><Pencil className="h-4 w-4" /></Button>
                        <ConfirmDeleteButton description={<>Delete product <span className="font-medium">{r.name}</span>?</>} onConfirm={() => del.mutate(r.id)} />
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </DataTable>
        )}

      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto scrollbar-thin">
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit product" : "New product"}</DialogTitle>
            <DialogDescription>Photo, code and vehicle details.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-3">
            {/* Photo */}
            <div className="space-y-1.5">
              <Label>Photo</Label>
              <div className="flex items-center gap-3">
                <OptimizedProductImage
                  path={form.photo_url}
                  alt="Preview"
                  variant="medium"
                  priority="high"
                  className="h-20 w-20 rounded-xl bg-white overflow-hidden flex items-center justify-center border border-glass-border p-1.5"
                  fallbackIconClassName="h-6 w-6 text-muted-foreground"
                />
                <div className="flex-1">
                  <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => onPickPhoto(e.target.files?.[0] ?? null)} />
                  <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()} disabled={uploading}>
                    <Upload className="h-4 w-4" /> {uploading ? "Optimising & uploading…" : form.photo_url ? "Replace photo" : "Upload photo"}
                  </Button>
                  <div className="text-xs text-muted-foreground mt-1">PNG, JPG or WEBP, up to 5MB. Auto-generates WebP thumbnail.</div>
                </div>
              </div>
            </div>
            <TextField label="Name *" value={form.name} onChange={(v) => setForm((s) => ({ ...s, name: v }))} required />
            <TextField label="Code *" value={form.sku} onChange={(v) => setForm((s) => ({ ...s, sku: v }))} required />
            <VehicleCascadeSelect
              workspaceId={wsId}
              categoryId={form.category_id}
              vehicleModelId={form.vehicle_model_id}
              vehicleVariantId={form.vehicle_variant_id}
              colourGroupId={form.colour_group_id}
              colourId={form.colour_id}
              onChange={(v) => setForm((s) => ({ ...s, ...v }))}
            />
            <label className="flex items-center justify-between gap-3 rounded-xl border border-glass-border p-3 bg-background/30 cursor-pointer">
              <span>
                <span className="text-sm font-medium">Active</span>
                <span className="block text-xs text-muted-foreground">Inactive products are hidden from stock search, bookings and vehicle pickers.</span>
              </span>
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={form.active}
                onChange={(e) => setForm((s) => ({ ...s, active: e.target.checked }))}
              />
            </label>
            <div className="rounded-xl border border-dashed border-glass-border p-3 text-xs text-muted-foreground bg-background/30">
              Specifications, pricing options &amp; fitting details — coming soon.
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={save.isPending || uploading} className="bg-gradient-primary text-white">
                {save.isPending ? "…" : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={(o) => (o ? setImportOpen(true) : closeImportModal())}>
        <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col gap-3">
          <DialogHeader className="shrink-0">
            <DialogTitle>Import products</DialogTitle>
            <DialogDescription>
              {importing
                ? pendingImportFile && parsedSheet
                  ? "Saving validated products to Supabase…"
                  : "Reading your file…"
                : importResult
                  ? importResult.statusMessage
                  : previewPlan
                    ? `Preview of ${pendingImportFile?.name ?? "file"} — verify mappings, resolve missing masters, fix invalid rows, and confirm.`
                    : "Pick an .xlsx, .xls, or .csv file."}
            </DialogDescription>
          </DialogHeader>

          {/* PINNED SUMMARY + TABS (always visible above single scroll area) */}
          {!importing && !importResult && previewPlan && (
            <div className="shrink-0 space-y-2.5">
              {previewPlan.sheetNames.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {previewPlan.sheetNames.map((name) => (
                    <Button
                      key={name}
                      type="button"
                      size="sm"
                      variant={name === previewPlan.sheetName ? "default" : "outline"}
                      disabled={bulkCreatingMasters || Boolean(creatingMasterKey)}
                      onClick={() => void onSwitchImportSheet(name)}
                    >
                      {name}
                    </Button>
                  ))}
                </div>
              )}

              {/* Pinned 7 KPI counters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-center">
                <div className="glass rounded-xl p-2">
                  <div className="text-[11px] text-muted-foreground">Excel rows</div>
                  <div className="text-base font-semibold">{previewPlan.totalSourceRows}</div>
                </div>
                <div className="glass rounded-xl p-2">
                  <div className="text-[11px] text-muted-foreground">Unique products</div>
                  <div className="text-base font-semibold">{previewPlan.uniqueProductsCount}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveImportTab("preview")}
                  className="glass rounded-xl p-2 text-center hover:border-emerald-500/40 transition-colors"
                >
                  <div className="text-[11px] text-muted-foreground">New</div>
                  <div className="text-base font-semibold text-emerald-600 dark:text-emerald-400">{previewPlan.newProductsCount}</div>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveImportTab("preview")}
                  className="glass rounded-xl p-2 text-center hover:border-glass-border transition-colors"
                >
                  <div className="text-[11px] text-muted-foreground">Existing</div>
                  <div className="text-base font-semibold">{previewPlan.existingProductsCount}</div>
                </button>
                <div className="glass rounded-xl p-2">
                  <div className="text-[11px] text-muted-foreground">Duplicate rows</div>
                  <div className="text-base font-semibold text-muted-foreground">{previewPlan.duplicateSourceRowsCount}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveImportTab("missing")}
                  className="glass rounded-xl p-2 text-center hover:border-amber-500/40 transition-colors"
                >
                  <div className="text-[11px] text-muted-foreground">Missing masters</div>
                  <div className="text-base font-semibold text-amber-600 dark:text-amber-400">{previewPlan.missingMastersCount}</div>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveImportTab("invalid")}
                  className="glass rounded-xl p-2 text-center hover:border-destructive/40 transition-colors"
                >
                  <div className="text-[11px] text-muted-foreground">Invalid</div>
                  <div className="text-base font-semibold text-destructive">{previewPlan.invalidCount}</div>
                </button>
              </div>

              {/* Section navigation + collapsible Column Mapping trigger */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-glass-border/60 pb-2">
                <div className="inline-flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveImportTab("missing")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                      activeImportTab === "missing"
                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                        : "bg-muted/40 text-muted-foreground hover:text-foreground border border-transparent"
                    }`}
                  >
                    <span>Missing Masters</span>
                    <span className="font-mono px-1.5 py-0.2 rounded-full bg-background/60 text-[10px]">
                      {previewPlan.missingMasters.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveImportTab("invalid")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                      activeImportTab === "invalid"
                        ? "bg-destructive/20 text-destructive border border-destructive/40"
                        : "bg-muted/40 text-muted-foreground hover:text-foreground border border-transparent"
                    }`}
                  >
                    <span>Invalid Products</span>
                    <span className="font-mono px-1.5 py-0.2 rounded-full bg-background/60 text-[10px]">
                      {previewPlan.invalidCount}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveImportTab("preview")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                      activeImportTab === "preview"
                        ? "bg-secondary text-foreground border border-glass-border"
                        : "bg-muted/40 text-muted-foreground hover:text-foreground border border-transparent"
                    }`}
                  >
                    <span>Product Preview</span>
                    <span className="font-mono px-1.5 py-0.2 rounded-full bg-background/60 text-[10px]">
                      {previewPlan.items.length}
                    </span>
                  </button>
                </div>

                {previewPlan.headers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowColumnMapping((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-glass-border/70 bg-muted/30 px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {showColumnMapping ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                    <span>
                      Column mapping ({Object.values(columnMap).filter((v) => v && v !== "ignore").length}/{previewPlan.headers.length} mapped · {previewPlan.sheetName})
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* SINGLE SCROLLABLE BODY (no nested scroll boxes) */}
          <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin pr-1 space-y-3">
          {importing && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-6">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Please wait…</span>
            </div>
          )}

          {/* PREVIEW STAGE */}
          {!importing && !importResult && previewPlan && (
            <div className="space-y-3">
              {/* Live master resolution progress banner */}
              {bulkCreatingMasters && (
                <div className="flex items-center gap-2.5 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2.5 text-xs text-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
                  <div className="font-medium">{bulkProgress || "Resolving missing masters…"}</div>
                </div>
              )}

              {/* Master resolution feedback banner */}
              {!bulkCreatingMasters && masterActionFeedback && (
                <div
                  className={`rounded-xl border px-3 py-2 text-xs ${
                    masterActionFeedback.failures.length > 0
                      ? "border-destructive/40 bg-destructive/10 text-destructive"
                      : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  }`}
                >
                  <div className="font-medium flex items-center gap-1.5">
                    {masterActionFeedback.failures.length === 0 && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                    <span>
                      {masterActionFeedback.summary}
                      {previewPlan.missingMasters.length === 0 && masterActionFeedback.failures.length === 0
                        ? " — all required masters are now resolved."
                        : ""}
                    </span>
                  </div>
                  {masterActionFeedback.failures.length > 0 && (
                    <ul className="mt-1 list-disc pl-4 space-y-0.5">
                      {masterActionFeedback.failures.slice(0, 8).map((f, idx) => (
                        <li key={idx}>{f.error}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {previewPlan.isVehicleStockFile && (
                <div className="flex items-start gap-2 rounded-xl border border-blue-500/30 bg-blue-500/10 p-3 text-xs text-blue-700 dark:text-blue-300">
                  <Info className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-medium">Vehicle stock file detected:</span> {previewPlan.totalSourceRows} physical vehicle rows were grouped into{" "}
                    <strong>{previewPlan.uniqueProductsCount} unique product master{previewPlan.uniqueProductsCount === 1 ? "" : "s"}</strong>.
                    Product Details imports Product Master records only (no stock units). To upload physical vehicle stock, use{" "}
                    <strong>Upload → Stock Reconciliation</strong>.
                  </div>
                </div>
              )}

              {/* Collapsible Column mapping */}
              {showColumnMapping && previewPlan.headers.length > 0 && (
                <div className="space-y-2 rounded-xl border border-glass-border bg-muted/20 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium">
                      Column mapping (Sheet: {previewPlan.sheetName}
                      {previewPlan.headerRowNumber ? ` · Row ${previewPlan.headerRowNumber}` : ""})
                    </span>
                    <span className="text-muted-foreground">Vehicle columns (Frame #, Engine #) are automatically ignored</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {previewPlan.headers.map((h) => (
                      <div key={h} className="flex items-center justify-between gap-2 rounded-lg border border-glass-border/60 bg-background/60 px-2 py-1.5">
                        <span className="truncate text-xs font-medium" title={h}>{h}</span>
                        <select
                          aria-label={`Map column ${h}`}
                          className="h-7 max-w-[9.5rem] rounded-md border border-input bg-background px-1.5 text-xs"
                          value={columnMap[h] ?? "ignore"}
                          disabled={bulkCreatingMasters || Boolean(creatingMasterKey)}
                          onChange={(e) => setColumnMap((prev) => ({ ...prev, [h]: e.target.value }))}
                        >
                          <option value="ignore">Ignore</option>
                          {PRODUCT_MAPPING_FIELDS.map((f) => (
                            <option key={f.key} value={f.key}>{f.label}</option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Header / fatal errors */}
              {previewPlan.items.length === 0 && previewPlan.errors.length > 0 && (
                <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive space-y-1">
                  {previewPlan.errors.map((e, idx) => (
                    <div key={idx}>{e.Error}</div>
                  ))}
                </div>
              )}

              {/* TAB 1: MISSING MASTERS */}
              {activeImportTab === "missing" && (
                previewPlan.missingMasters.length === 0 ? (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>All master references (Categories, Models, Variants, Colour Groups, and Colours) are resolved.</span>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-medium text-amber-700 dark:text-amber-300">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>
                          {previewPlan.missingMasters.length} missing master reference{previewPlan.missingMasters.length === 1 ? "" : "s"} — colour groups from the Excel file are mapped automatically
                        </span>
                      </div>
                      {canManage && !confirmResolveOpen && (
                        <Button
                          type="button"
                          size="sm"
                          variant="default"
                          className="h-8 px-3 text-xs bg-gradient-primary text-white shadow-glow"
                          disabled={bulkCreatingMasters || Boolean(creatingMasterKey)}
                          onClick={() => setConfirmResolveOpen(true)}
                        >
                          <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                          Resolve All Missing Masters
                        </Button>
                      )}
                    </div>

                    {/* Confirmation Summary before one-click master resolution */}
                    {canManage && confirmResolveOpen && fullResolutionPlan && (
                      <div className="rounded-xl border border-glass-border bg-background/95 p-3 space-y-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-semibold text-foreground">
                            Confirm Master Resolution Plan
                          </div>
                          <span className="text-muted-foreground">
                            Will create <strong>{fullResolutionPlan.totalToCreate}</strong> new master{fullResolutionPlan.totalToCreate === 1 ? "" : "s"} and reuse <strong>{fullResolutionPlan.totalReused}</strong> existing master{fullResolutionPlan.totalReused === 1 ? "" : "s"} in dependency order
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                          {([
                            { label: "Categories", create: fullResolutionPlan.toCreate.categories.length, reuse: fullResolutionPlan.reusedCounts.categories },
                            { label: "Models", create: fullResolutionPlan.toCreate.models.length, reuse: fullResolutionPlan.reusedCounts.models },
                            { label: "Variants", create: fullResolutionPlan.toCreate.variants.length, reuse: fullResolutionPlan.reusedCounts.variants },
                            { label: "Colour Groups", create: fullResolutionPlan.toCreate.colourGroups.length, reuse: fullResolutionPlan.reusedCounts.colourGroups },
                            { label: "Colours", create: fullResolutionPlan.toCreate.colours.length, reuse: fullResolutionPlan.reusedCounts.colours },
                          ] as const).map((s) => (
                            <div key={s.label} className="rounded-lg border border-glass-border/70 bg-muted/30 p-2">
                              <div className="text-[11px] text-muted-foreground">{s.label}</div>
                              <div className="mt-0.5 flex items-baseline gap-2">
                                <span className="font-semibold text-emerald-500">+{s.create} new</span>
                                <span className="text-[11px] text-muted-foreground">{s.reuse} reused</span>
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Manual group selection ONLY for genuinely ambiguous or missing-group colours */}
                        {(fullResolutionPlan.ambiguousColours.length > 0 || fullResolutionPlan.coloursMissingGroup.length > 0) && (
                          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 space-y-2">
                            <div className="space-y-0.5">
                              <div className="font-medium text-amber-700 dark:text-amber-300">
                                Explicit confirmation required for {fullResolutionPlan.totalNeedingGroupChoice} colour{fullResolutionPlan.totalNeedingGroupChoice === 1 ? "" : "s"} (database uniqueness conflict or blank group):
                              </div>
                              {fullResolutionPlan.ambiguousColours.length > 0 && (
                                <p className="text-[11px] text-muted-foreground">
                                  The database enforces <span className="font-mono">UNIQUE (workspace_id, name)</span> on <span className="font-mono">colours</span>, so each colour master stores one primary Colour Group. Choose the primary master group below — <strong>each product row will still preserve its own Excel Colour Group</strong> when imported.
                                </p>
                              )}
                            </div>
                            {[...fullResolutionPlan.ambiguousColours, ...fullResolutionPlan.coloursMissingGroup].map((colRef) => {
                              const availableGroups = [
                                ...colourGroups.map((g) => ({ value: g.id, label: g.name })),
                                ...fullResolutionPlan.toCreate.colourGroups
                                  .filter((cg) => !colourGroups.some((eg) => eg.name.toLowerCase() === cg.label.toLowerCase()))
                                  .map((cg) => ({ value: cg.label, label: `${cg.label} (will be created)` })),
                              ];
                              return (
                                <div key={colRef.key} className="rounded-md border border-glass-border/60 bg-background/80 px-2.5 py-2 space-y-1.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="min-w-0">
                                      <span className="font-medium">{colRef.label}</span>
                                      {colRef.ambiguousColourGroups && colRef.ambiguousColourGroups.length > 1 ? (
                                        <span className="text-amber-600 dark:text-amber-300 ml-1.5">
                                          Conflict across {colRef.productCount} products: {colRef.ambiguousColourGroups.map((o) => `${o.name} (${o.count})`).join(" vs ")}
                                        </span>
                                      ) : (
                                        <span className="text-muted-foreground ml-1.5">No Colour Group in Excel</span>
                                      )}
                                    </div>
                                    <select
                                      aria-label={`Select primary colour group for ${colRef.label}`}
                                      className="h-7 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                                      value={newColourGroupChoice[colRef.key] ?? ""}
                                      onChange={(e) => setNewColourGroupChoice((p) => ({ ...p, [colRef.key]: e.target.value }))}
                                    >
                                      <option value="">Select primary master group…</option>
                                      {colRef.ambiguousColourGroups && colRef.ambiguousColourGroups.length > 1 && (
                                        <optgroup label="From Excel file">
                                          {colRef.ambiguousColourGroups.map((opt) => (
                                            <option key={opt.name} value={opt.id ?? opt.name}>
                                              {opt.name} ({opt.count} product{opt.count === 1 ? "" : "s"})
                                            </option>
                                          ))}
                                        </optgroup>
                                      )}
                                      <optgroup label="Workspace colour groups">
                                        {availableGroups.map((g) => (
                                          <option key={g.value} value={g.value}>{g.label}</option>
                                        ))}
                                      </optgroup>
                                    </select>
                                  </div>
                                  {colRef.affectedRows && colRef.affectedRows.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
                                      {colRef.affectedRows.map((ar) => (
                                        <span key={ar.rowNumber} className="rounded bg-muted/60 px-1.5 py-0.5 font-mono">
                                          Row {ar.rowNumber} · {ar.sku} → <strong className="text-foreground font-sans">{ar.colourGroup}</strong>
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}

                            {/* Optional quick "+ New group" ONLY when a colour has no matching group */}
                            <div className="flex items-center gap-1.5 pt-1">
                              <Input
                                aria-label="New colour group name"
                                value={newColourGroupName}
                                onChange={(e) => setNewColourGroupName(e.target.value)}
                                placeholder="Create new colour group…"
                                className="h-7 max-w-[14rem] px-2 text-xs"
                                disabled={bulkCreatingMasters || creatingColourGroup}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    void createExplicitColourGroup();
                                  }
                                }}
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs"
                                disabled={bulkCreatingMasters || creatingColourGroup || !newColourGroupName.trim()}
                                onClick={() => void createExplicitColourGroup()}
                              >
                                {creatingColourGroup ? "Creating…" : "+ Create Group"}
                              </Button>
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs"
                            disabled={bulkCreatingMasters}
                            onClick={() => setConfirmResolveOpen(false)}
                          >
                            Back
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            className="h-8 px-3 text-xs bg-gradient-primary text-white"
                            disabled={bulkCreatingMasters || Boolean(creatingMasterKey) || fullResolutionPlan.totalToCreate === 0}
                            onClick={() => void resolveAllMissingMasters()}
                          >
                            {bulkCreatingMasters
                              ? bulkProgress || "Resolving…"
                              : fullResolutionPlan.totalNeedingGroupChoice > 0
                                ? `Confirm & Resolve ${fullResolutionPlan.totalToCreate} Ready (${fullResolutionPlan.totalNeedingGroupChoice} pending)`
                                : `Confirm & Resolve All ${fullResolutionPlan.totalToCreate} Masters`}
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Missing master rows (no inner scrollbar; modal body scrolls cleanly) */}
                    <div className="space-y-1.5">
                      {previewPlan.missingMasters.map((m) => {
                        const busyKey = `${m.kind}::${m.key}`;
                        const isCreating = creatingMasterKey === busyKey;
                        const isAmbiguousColour = m.kind === "colour" && Boolean(m.ambiguousColourGroups && m.ambiguousColourGroups.length > 1);
                        const needsGroupChoice = m.kind === "colour" && (isAmbiguousColour || !m.parentId);
                        const chosenGroupId = newColourGroupChoice[m.key] ?? "";
                        const createDisabled =
                          isCreating ||
                          bulkCreatingMasters ||
                          Boolean(creatingMasterKey && creatingMasterKey !== busyKey) ||
                          (needsGroupChoice && !chosenGroupId);
                        return (
                          <div key={busyKey} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-glass-border/60 bg-background/80 px-2.5 py-1.5 text-xs">
                            <div className="min-w-0">
                              <span className="uppercase text-[10px] font-semibold px-1.5 py-0.5 rounded bg-muted mr-1.5">{m.kind}</span>
                              <span className="font-medium">{m.label}</span>
                              {m.kind === "category" && m.suggestedName && m.suggestedCode && (
                                <span className="text-muted-foreground">
                                  {" "}→ {m.suggestedName} ({m.suggestedCode})
                                </span>
                              )}
                              {isAmbiguousColour ? (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px]">
                                  Ambiguous group: {m.parentLabel}
                                </span>
                              ) : m.parentLabel ? (
                                <span className="text-muted-foreground"> (under {m.parentLabel})</span>
                              ) : m.kind === "colour" ? (
                                <span className="ml-1.5 text-amber-600 dark:text-amber-300 text-[10px]">(no group in file)</span>
                              ) : null}
                              <span className="text-muted-foreground"> · {m.productCount} product{m.productCount === 1 ? "" : "s"}</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {m.kind === "category" && (
                                <select
                                  className="h-7 rounded-md border border-input bg-background px-2 text-xs"
                                  value={masterOverrides.categories?.[m.key] ?? ""}
                                  disabled={bulkCreatingMasters || Boolean(creatingMasterKey)}
                                  onChange={(e) => setOverride("categories", m.key, e.target.value)}
                                >
                                  <option value="">Map to existing…</option>
                                  {categories.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
                                </select>
                              )}
                              {m.kind === "model" && (
                                <select
                                  className="h-7 rounded-md border border-input bg-background px-2 text-xs"
                                  value={masterOverrides.models?.[m.key] ?? ""}
                                  disabled={bulkCreatingMasters || Boolean(creatingMasterKey)}
                                  onChange={(e) => setOverride("models", m.key, e.target.value)}
                                >
                                  <option value="">Map to existing…</option>
                                  {models.filter((mod) => !m.parentId || mod.category_id === m.parentId).map((mod) => (
                                    <option key={mod.id} value={mod.id}>{mod.name}</option>
                                  ))}
                                </select>
                              )}
                              {m.kind === "variant" && (
                                <select
                                  className="h-7 rounded-md border border-input bg-background px-2 text-xs"
                                  value={masterOverrides.variants?.[m.key] ?? ""}
                                  disabled={bulkCreatingMasters || Boolean(creatingMasterKey)}
                                  onChange={(e) => setOverride("variants", m.key, e.target.value)}
                                >
                                  <option value="">Map to existing…</option>
                                  {variants.filter((v) => !m.parentId || v.vehicle_model_id === m.parentId).map((v) => (
                                    <option key={v.id} value={v.id}>{v.name}</option>
                                  ))}
                                </select>
                              )}
                              {m.kind === "colourGroup" && (
                                <select
                                  className="h-7 rounded-md border border-input bg-background px-2 text-xs"
                                  value={masterOverrides.colourGroups?.[m.key] ?? ""}
                                  disabled={bulkCreatingMasters || Boolean(creatingMasterKey)}
                                  onChange={(e) => setOverride("colourGroups", m.key, e.target.value)}
                                >
                                  <option value="">Map to existing…</option>
                                  {colourGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                                </select>
                              )}
                              {m.kind === "colour" && (
                                <>
                                  <select
                                    className="h-7 rounded-md border border-input bg-background px-2 text-xs"
                                    value={masterOverrides.colours?.[m.key] ?? ""}
                                    disabled={bulkCreatingMasters || Boolean(creatingMasterKey)}
                                    onChange={(e) => setOverride("colours", m.key, e.target.value)}
                                  >
                                    <option value="">Map to existing…</option>
                                    {colours.map((c) => {
                                      const gName = colourGroupById.get(c.colour_group_id)?.name;
                                      return (
                                        <option key={c.id} value={c.id}>
                                          {gName ? `${c.name} (${gName})` : c.name}
                                        </option>
                                      );
                                    })}
                                  </select>
                                  {needsGroupChoice && canManage && (
                                    <select
                                      aria-label={`Choose colour group for ${m.label}`}
                                      className="h-7 rounded-md border border-amber-500/50 bg-background px-2 text-xs"
                                      value={chosenGroupId}
                                      disabled={bulkCreatingMasters || Boolean(creatingMasterKey)}
                                      onChange={(e) => setNewColourGroupChoice((p) => ({ ...p, [m.key]: e.target.value }))}
                                    >
                                      <option value="">{isAmbiguousColour ? "Choose group…" : "Select group…"}</option>
                                      {m.ambiguousColourGroups && m.ambiguousColourGroups.length > 1 && (
                                        <optgroup label="Found in Excel">
                                          {m.ambiguousColourGroups.map((opt) => (
                                            <option key={opt.name} value={opt.id ?? opt.name}>
                                              {opt.name} ({opt.count})
                                            </option>
                                          ))}
                                        </optgroup>
                                      )}
                                      <optgroup label="All groups">
                                        {colourGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                                      </optgroup>
                                    </select>
                                  )}
                                </>
                              )}
                              {canManage && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-xs"
                                  disabled={createDisabled}
                                  onClick={() => void createMissingMaster(m)}
                                >
                                  {isCreating ? "Creating…" : "Create"}
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )
              )}

              {/* TAB 2: INVALID PRODUCTS (with full row details & inline fix controls) */}
              {activeImportTab === "invalid" && (
                previewPlan.invalidCount === 0 ? (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>No invalid products — every row passes validation.</span>
                  </div>
                ) : (() => {
                  const invalidItems = previewPlan.items.filter((i) => i.status === "invalid");
                  const suggestibleItems = invalidItems.filter((i) => i.suggestedCategory || i.suggestedModel);
                  return (
                  <div className="space-y-2.5">
                    <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>
                          {previewPlan.invalidCount} invalid product{previewPlan.invalidCount === 1 ? "" : "s"} — fix values inline below before importing, or confirm partial import to skip them explicitly.
                        </span>
                      </span>
                      {suggestibleItems.length > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs border-emerald-500/40 text-emerald-600 dark:text-emerald-300 bg-background/80"
                          onClick={() => {
                            setRowEdits((prev) => {
                              const next = { ...prev };
                              for (const item of suggestibleItems) {
                                const patch: Partial<ProductRowEdit> = { ...(next[item.rowNumber] ?? {}) };
                                if (item.suggestedCategory) {
                                  patch.categoryCode = item.suggestedCategory.code;
                                  patch.category = item.suggestedCategory.name;
                                }
                                if (item.suggestedModel) {
                                  patch.model = item.suggestedModel.name;
                                }
                                next[item.rowNumber] = patch;
                              }
                              return next;
                            });
                            setConfirmPartialImport(false);
                            toast.success(`Applied verified suggestions to ${suggestibleItems.length} row${suggestibleItems.length === 1 ? "" : "s"}`);
                          }}
                        >
                          <Sparkles className="h-3.5 w-3.5 mr-1" />
                          Apply All Verified Suggestions ({suggestibleItems.length})
                        </Button>
                      )}
                    </div>
                    {invalidItems.map((item) => {
                        const matchedCat = categories.find(
                          (c) =>
                            (item.categoryCode && c.code.toLowerCase() === item.categoryCode.toLowerCase()) ||
                            (item.categoryName && c.name.toLowerCase() === item.categoryName.toLowerCase()),
                        );
                        const modelsForCat = matchedCat
                          ? models.filter((m) => m.category_id === matchedCat.id)
                          : models;
                        const matchedMod = modelsForCat.find(
                          (m) => item.modelName && m.name.toLowerCase() === item.modelName.toLowerCase(),
                        );
                        const variantsForMod = matchedMod
                          ? variants.filter((v) => v.vehicle_model_id === matchedMod.id)
                          : [];

                        return (
                          <div key={item.rowNumber} className="rounded-xl border border-destructive/30 bg-background/80 p-3 space-y-2.5 text-xs">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono px-1.5 py-0.5 rounded bg-destructive/15 text-destructive font-semibold">
                                    Row {item.rowNumber}
                                  </span>
                                  <span className="font-mono text-muted-foreground">{item.sku || "(blank code)"}</span>
                                  <span className="font-medium text-foreground">{item.name || "(blank name)"}</span>
                                </div>
                                <div className="text-destructive">
                                  <strong>Invalid field{item.invalidFields && item.invalidFields.length > 1 ? "s" : ""}:</strong>{" "}
                                  {item.field ?? "Unknown"} — {item.reason}
                                </div>
                                {item.suggestionReason && (
                                  <div className="text-[11px] text-amber-600 dark:text-amber-300">
                                    <strong>Suggestion reason:</strong> {item.suggestionReason}
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                {(item.suggestedCategory || item.suggestedModel) && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2 text-xs border-emerald-500/40 text-emerald-600 dark:text-emerald-300"
                                    onClick={() =>
                                      updateRowEdit(item.rowNumber, {
                                        ...(item.suggestedCategory
                                          ? {
                                              categoryCode: item.suggestedCategory.code,
                                              category: item.suggestedCategory.name,
                                            }
                                          : {}),
                                        ...(item.suggestedModel ? { model: item.suggestedModel.name } : {}),
                                      })
                                    }
                                  >
                                    Apply{" "}
                                    {[
                                      item.suggestedCategory ? `${item.suggestedCategory.code} · ${item.suggestedCategory.name}` : "",
                                      item.suggestedModel ? item.suggestedModel.name : "",
                                    ]
                                      .filter(Boolean)
                                      .join(" / ")}
                                  </Button>
                                )}
                                {rowEdits[item.rowNumber] && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-2 text-xs"
                                    onClick={() => clearRowEdit(item.rowNumber)}
                                  >
                                    Reset
                                  </Button>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                              <div className="space-y-1">
                                <label className="text-[11px] text-muted-foreground">Product Code *</label>
                                <Input
                                  className="h-8 text-xs font-mono"
                                  value={item.sku}
                                  onChange={(e) => updateRowEdit(item.rowNumber, { code: e.target.value })}
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[11px] text-muted-foreground">Product Name *</label>
                                <Input
                                  className="h-8 text-xs"
                                  value={item.name}
                                  onChange={(e) => updateRowEdit(item.rowNumber, { name: e.target.value })}
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[11px] text-muted-foreground">Category *</label>
                                <select
                                  className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                                  value={matchedCat?.id ?? ""}
                                  onChange={(e) => {
                                    const cat = categories.find((c) => c.id === e.target.value);
                                    updateRowEdit(item.rowNumber, {
                                      categoryCode: cat?.code ?? "",
                                      category: cat?.name ?? "",
                                    });
                                  }}
                                >
                                  <option value="">Select category…</option>
                                  {categories.map((c) => (
                                    <option key={c.id} value={c.id}>{c.code} · {c.name}</option>
                                  ))}
                                </select>
                              </div>
                              <div className="space-y-1">
                                <label className="text-[11px] text-muted-foreground">Model *</label>
                                <select
                                  className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                                  value={matchedMod?.name ?? item.modelName}
                                  onChange={(e) => {
                                    const selectedMod = models.find((m) => m.name === e.target.value);
                                    const parentCat = selectedMod ? categories.find((c) => c.id === selectedMod.category_id) : undefined;
                                    updateRowEdit(item.rowNumber, {
                                      model: e.target.value,
                                      ...(parentCat && !matchedCat
                                        ? { categoryCode: parentCat.code, category: parentCat.name }
                                        : {}),
                                    });
                                  }}
                                >
                                  <option value="">Select model…</option>
                                  {item.modelName && !modelsForCat.some((m) => m.name.toLowerCase() === item.modelName.toLowerCase()) && (
                                    <option value={item.modelName}>{item.modelName} (from Excel)</option>
                                  )}
                                  {modelsForCat.map((m) => (
                                    <option key={m.id} value={m.name}>{m.name}</option>
                                  ))}
                                </select>
                              </div>
                              <div className="space-y-1">
                                <label className="text-[11px] text-muted-foreground">Variant</label>
                                <select
                                  className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                                  value={item.variantName}
                                  onChange={(e) => updateRowEdit(item.rowNumber, { variant: e.target.value })}
                                >
                                  <option value="">(None / Optional)</option>
                                  {item.variantName && !variantsForMod.some((v) => v.name.toLowerCase() === item.variantName.toLowerCase()) && (
                                    <option value={item.variantName}>{item.variantName} (from Excel)</option>
                                  )}
                                  {variantsForMod.map((v) => (
                                    <option key={v.id} value={v.name}>{v.name}</option>
                                  ))}
                                </select>
                              </div>
                              <div className="space-y-1">
                                <label className="text-[11px] text-muted-foreground">Colour Group / Colour</label>
                                <div className="flex gap-1.5">
                                  <select
                                    className="h-8 flex-1 rounded-md border border-input bg-background px-2 text-xs"
                                    value={item.colourGroupName}
                                    onChange={(e) => updateRowEdit(item.rowNumber, { colourGroup: e.target.value })}
                                  >
                                    <option value="">Group…</option>
                                    {colourGroups.map((g) => (
                                      <option key={g.id} value={g.name}>{g.name}</option>
                                    ))}
                                  </select>
                                  <Input
                                    className="h-8 flex-1 text-xs"
                                    placeholder="Colour"
                                    value={item.colourName}
                                    onChange={(e) => updateRowEdit(item.rowNumber, { colour: e.target.value })}
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                  );
                })()
              )}

              {/* TAB 3: PRODUCT PREVIEW TABLE */}
              {activeImportTab === "preview" && previewPlan.items.length > 0 && (() => {
                const autoResolvedItems = previewPlan.items.filter((i) => i.autoResolved && i.autoResolved.length > 0);
                return (
                <div className="space-y-2">
                  {autoResolvedItems.length > 0 && (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs space-y-1">
                      <div className="font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Automatically resolved missing Category/Model on {autoResolvedItems.length} product{autoResolvedItems.length === 1 ? "" : "s"} from verified workspace masters (original Excel values preserved):
                        </span>
                      </div>
                      <ul className="space-y-0.5 pl-5 list-disc text-[11px] text-muted-foreground">
                        {autoResolvedItems.slice(0, 10).map((ai) => (
                          <li key={ai.rowNumber}>
                            <span className="font-mono text-foreground">Row {ai.rowNumber} ({ai.sku})</span>:{" "}
                            {ai.autoResolved!.map((a) => `${a.field} → ${a.value} (${a.reason})`).join(" · ")}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="rounded-xl border border-glass-border overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-secondary/40">
                        <tr className="text-left">
                          <th className="px-2 py-1.5">Row</th>
                          <th className="px-2 py-1.5">Product Name / Code</th>
                          <th className="px-2 py-1.5">Category</th>
                          <th className="px-2 py-1.5">Model</th>
                          <th className="px-2 py-1.5">Variant</th>
                          <th className="px-2 py-1.5">Colour</th>
                          <th className="px-2 py-1.5">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {previewPlan.items.slice(0, 100).map((item, idx) => (
                          <tr key={idx} className="border-t border-glass-border/60">
                            <td className="px-2 py-1.5 font-mono text-muted-foreground">{item.rowNumber}</td>
                            <td className="px-2 py-1.5">
                              <div className="font-medium truncate max-w-[14rem]" title={item.name}>{item.name || "—"}</div>
                              <div className="font-mono text-[10px] text-muted-foreground">{item.sku || "—"}</div>
                            </td>
                            <td className="px-2 py-1.5">{item.categoryName || item.categoryCode || "—"}</td>
                            <td className="px-2 py-1.5">{item.modelName || "—"}</td>
                            <td className="px-2 py-1.5">{item.variantName || "—"}</td>
                            <td className="px-2 py-1.5">
                              <div>{item.colourName || "—"}</div>
                              {item.colourGroupName && <div className="text-[10px] text-muted-foreground">{item.colourGroupName}</div>}
                            </td>
                            <td className="px-2 py-1.5">
                              {item.status === "new" && (
                                <span
                                  className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  title={item.autoResolved?.map((a) => `${a.field}: ${a.reason}`).join("; ")}
                                >
                                  {item.autoResolved?.length ? "New (auto-resolved)" : "New"}
                                </span>
                              )}
                              {item.status === "existing" && <span className="px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">Existing</span>}
                              {item.status === "missing_master" && <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300" title={item.reason}>Missing {item.field}</span>}
                              {item.status === "invalid" && <span className="px-1.5 py-0.5 rounded-full bg-destructive/15 text-destructive" title={item.reason}>Invalid: {item.field}</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {previewPlan.items.length > 100 && (
                    <p className="text-xs text-muted-foreground">Showing first 100 of {previewPlan.items.length} unique products.</p>
                  )}
                </div>
                );
              })()}
            </div>
          )}

          {/* RESULT STAGE */}
          {!importing && importResult && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="glass rounded-xl p-3">
                  <div className="text-xs text-muted-foreground">Source rows</div>
                  <div className="text-lg font-semibold">{importResult.totalSourceRows}</div>
                </div>
                <div className="glass rounded-xl p-3">
                  <div className="text-xs text-muted-foreground">Unique products</div>
                  <div className="text-lg font-semibold">{importResult.uniqueProductsCount}</div>
                </div>
                <div className="glass rounded-xl p-3">
                  <div className="text-xs text-muted-foreground">Inserted</div>
                  <div className="text-lg font-semibold text-emerald-600 dark:text-emerald-400">{importResult.inserted}</div>
                </div>
                <div className="glass rounded-xl p-3">
                  <div className="text-xs text-muted-foreground">Updated</div>
                  <div className="text-lg font-semibold">{importResult.updated}</div>
                </div>
                <div className="glass rounded-xl p-3">
                  <div className="text-xs text-muted-foreground">Existing</div>
                  <div className="text-lg font-semibold">{importResult.existingCount}</div>
                </div>
                <div className="glass rounded-xl p-3">
                  <div className="text-xs text-muted-foreground">Skipped</div>
                  <div className="text-lg font-semibold text-muted-foreground">{importResult.skippedCount}</div>
                </div>
                <div className="glass rounded-xl p-3">
                  <div className="text-xs text-muted-foreground">Failed</div>
                  <div className="text-lg font-semibold text-destructive">{importResult.failedCount}</div>
                </div>
                <div className="glass rounded-xl p-3">
                  <div className="text-xs text-muted-foreground">Warnings</div>
                  <div className="text-lg font-semibold text-amber-600 dark:text-amber-400">{importResult.warnings.length}</div>
                </div>
              </div>

              {importResult.warnings.length > 0 && (
                <div>
                  <div className="text-xs font-medium mb-1 text-muted-foreground">Warnings ({importResult.warnings.length})</div>
                  <div className="rounded-lg border border-glass-border overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-secondary/40">
                        <tr className="text-left">
                          <th className="px-2 py-1.5">Row</th>
                          <th className="px-2 py-1.5">Code</th>
                          <th className="px-2 py-1.5">Kind</th>
                          <th className="px-2 py-1.5">Detail</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importResult.warnings.map((w, i) => (
                          <tr key={i} className="border-t border-glass-border/60">
                            <td className="px-2 py-1.5 font-mono">{w.rowNumber || "—"}</td>
                            <td className="px-2 py-1.5 font-mono">{w.Code || "—"}</td>
                            <td className="px-2 py-1.5 text-amber-700 dark:text-amber-300">{w.Kind}</td>
                            <td className="px-2 py-1.5 text-muted-foreground">{w.Detail}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {importResult.errors.length > 0 && (
                <div>
                  <div className="text-xs font-medium mb-1 text-muted-foreground">Errors / Skipped Invalid Rows ({importResult.errors.length})</div>
                  <div className="rounded-lg border border-glass-border overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-secondary/40">
                        <tr className="text-left">
                          <th className="px-2 py-1.5">Row</th>
                          <th className="px-2 py-1.5">Code</th>
                          <th className="px-2 py-1.5">Name</th>
                          <th className="px-2 py-1.5">Field</th>
                          <th className="px-2 py-1.5">Error</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importResult.errors.map((e, i) => (
                          <tr key={i} className="border-t border-glass-border/60">
                            <td className="px-2 py-1.5 font-mono">{e.rowNumber || "—"}</td>
                            <td className="px-2 py-1.5 font-mono">{e.Code || "—"}</td>
                            <td className="px-2 py-1.5">{e.Name || "—"}</td>
                            <td className="px-2 py-1.5 text-muted-foreground">{e.Field || "—"}</td>
                            <td className="px-2 py-1.5 text-destructive">{e.Error}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
          </div>

          {/* Explicit partial-import confirmation bar when unresolved missing-master or invalid products remain */}
          {!importing &&
            !importResult &&
            previewPlan &&
            confirmPartialImport &&
            previewPlan.newProductsCount > 0 &&
            (previewPlan.invalidCount > 0 || previewPlan.missingMastersCount > 0) && (() => {
              const skippedMissingItems = previewPlan.items.filter((i) => i.status === "missing_master");
              const skippedInvalidItems = previewPlan.items.filter((i) => i.status === "invalid");
              const totalSkipped = skippedMissingItems.length + skippedInvalidItems.length;
              return (
                <div className="shrink-0 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-2">
                  <div className="font-medium text-amber-700 dark:text-amber-300">
                    Confirm partial import: <strong>{previewPlan.newProductsCount}</strong> valid product{previewPlan.newProductsCount === 1 ? "" : "s"} will be saved to Supabase and <strong>{totalSkipped}</strong> unresolved row{totalSkipped === 1 ? "" : "s"} will be skipped:
                  </div>
                  <div className="space-y-1 text-[11px] text-muted-foreground">
                    {skippedMissingItems.length > 0 && (
                      <div>
                        <strong className="text-amber-600 dark:text-amber-300">{skippedMissingItems.length} unresolved missing-master row{skippedMissingItems.length === 1 ? "" : "s"}:</strong>{" "}
                        Excel row{skippedMissingItems.length === 1 ? "" : "s"} {skippedMissingItems.map((i) => i.rowNumber).join(", ")}
                      </div>
                    )}
                    {skippedInvalidItems.length > 0 && (
                      <div>
                        <strong className="text-destructive">{skippedInvalidItems.length} invalid row{skippedInvalidItems.length === 1 ? "" : "s"}:</strong>{" "}
                        {skippedInvalidItems.map((i) => `Row ${i.rowNumber} (${i.sku || "blank"}: ${i.field})`).join(" · ")}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {skippedMissingItems.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => {
                          setConfirmPartialImport(false);
                          setActiveImportTab("missing");
                        }}
                      >
                        Review missing masters ({skippedMissingItems.length})
                      </Button>
                    )}
                    {skippedInvalidItems.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => {
                          setConfirmPartialImport(false);
                          setActiveImportTab("invalid");
                        }}
                      >
                        Review &amp; fix invalid rows ({skippedInvalidItems.length})
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 text-xs bg-gradient-primary text-white"
                      disabled={importing || bulkCreatingMasters}
                      onClick={() => void confirmProductImport()}
                    >
                      Confirm partial import ({previewPlan.newProductsCount} valid, {totalSkipped} skipped)
                    </Button>
                  </div>
                </div>
              );
            })()}

          <DialogFooter className="shrink-0 border-t border-glass-border/60 pt-3">
            {!importing && importResult && (importResult.errors.length > 0 || importResult.warnings.length > 0 || importResult.planItems.length > 0) && (
              <Button variant="outline" onClick={() => void downloadSummaryReport()}>
                <Download className="h-4 w-4" /> Download report
              </Button>
            )}
            {!importing && !importResult && previewPlan ? (
              <>
                <Button variant="outline" onClick={closeImportModal} disabled={bulkCreatingMasters || Boolean(creatingMasterKey) || importing}>
                  Cancel
                </Button>
                {previewPlan.missingMasters.length > 0 && canManage && !confirmResolveOpen && (
                  <Button
                    type="button"
                    variant="outline"
                    className="border-amber-500/40 text-amber-600 dark:text-amber-300"
                    disabled={bulkCreatingMasters || Boolean(creatingMasterKey) || importing}
                    onClick={() => {
                      setActiveImportTab("missing");
                      setConfirmResolveOpen(true);
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                    Resolve All Missing Masters
                  </Button>
                )}
                <Button
                  onClick={() => {
                    if (previewPlan.newProductsCount > 0 && (previewPlan.invalidCount > 0 || previewPlan.missingMastersCount > 0)) {
                      setConfirmPartialImport(true);
                      return;
                    }
                    void confirmProductImport();
                  }}
                  disabled={
                    importing ||
                    bulkCreatingMasters ||
                    Boolean(creatingMasterKey) ||
                    previewPlan.totalSourceRows === 0 ||
                    (previewPlan.newProductsCount === 0 && previewPlan.existingProductsCount === 0)
                  }
                  className="bg-gradient-primary text-white"
                >
                  {previewPlan.newProductsCount > 0
                    ? previewPlan.invalidCount > 0 || previewPlan.missingMastersCount > 0
                      ? `Import ${previewPlan.newProductsCount} valid product${previewPlan.newProductsCount === 1 ? "" : "s"}…`
                      : `Import ${previewPlan.newProductsCount} new product${previewPlan.newProductsCount === 1 ? "" : "s"}`
                    : "Review results"}
                </Button>
              </>
            ) : (
              <Button onClick={closeImportModal} disabled={importing || bulkCreatingMasters}>Close</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ProductImageLightbox target={previewTarget} onClose={() => setPreviewTarget(null)} />
    </div>
  );
}
