import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FolderOpen,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  UploadCloud,
} from "lucide-react";
import type { DatasetListItem, UploadDatasetResponse } from "../types/dataset";
import {
  formatBytes,
  formatInteger,
  formatPercent,
  formatTimestamp,
  validateClientFile,
} from "../utils/format";

interface WorkspaceScreenProps {
  recentDatasets: DatasetListItem[];
  recentLoading: boolean;
  recentError: string | null;
  maxUploadMb: number;
  activeDatasetId: string | null;
  onRefreshRecent: () => void;
  onUploadFile: (
    file: File,
    onProgress: (percent: number) => void
  ) => Promise<UploadDatasetResponse>;
  onSelectDataset: (datasetId: string) => void;
  onOpenOverview: () => void;
}

type UploadPhase = "idle" | "uploading" | "processing" | "success" | "error";

export function WorkspaceScreen({
  recentDatasets,
  recentLoading,
  recentError,
  maxUploadMb,
  activeDatasetId,
  onRefreshRecent,
  onUploadFile,
  onSelectDataset,
  onOpenOverview,
}: WorkspaceScreenProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadPhase, setUploadPhase] = useState<UploadPhase>("idle");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [selectedFileMeta, setSelectedFileMeta] = useState<{ name: string; size: number } | null>(
    null
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<UploadDatasetResponse | null>(null);

  const [libraryQuery, setLibraryQuery] = useState("");
  const [formatFilter, setFormatFilter] = useState<"all" | "csv" | "xlsx">("all");

  const filteredDatasets = useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    return recentDatasets.filter((ds) => {
      const matchFormat = formatFilter === "all" || ds.file_type.toLowerCase() === formatFilter;
      const matchQuery =
        !q ||
        ds.dataset_name.toLowerCase().includes(q) ||
        ds.dataset_id.toLowerCase().includes(q);
      return matchFormat && matchQuery;
    });
  }, [recentDatasets, libraryQuery, formatFilter]);

  async function handleFileSelection(file: File | undefined) {
    if (!file) return;

    setUploadError(null);
    setUploadSuccess(null);
    setSelectedFileMeta({ name: file.name, size: file.size });

    const check = validateClientFile(file, maxUploadMb);
    if (!check.valid) {
      setUploadPhase("error");
      setUploadError(check.error || "Invalid file.");
      return;
    }

    setUploadPhase("uploading");
    setUploadProgress(0);

    try {
      const response = await onUploadFile(file, (percent) => {
        setUploadProgress(percent);
        if (percent >= 100) {
          setUploadPhase("processing");
        }
      });
      setUploadProgress(100);
      setUploadPhase("success");
      setUploadSuccess(response);
    } catch (err) {
      setUploadPhase("error");
      const message =
        err instanceof Error ? err.message : "Failed to upload and process the dataset.";
      setUploadError(message);
    }
  }

  function onInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    void handleFileSelection(file);
    event.target.value = "";
  }

  function onDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragging) setIsDragging(true);
  }

  function onDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    void handleFileSelection(file);
  }

  const isBusy = uploadPhase === "uploading" || uploadPhase === "processing";

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Editorial Upload Dropzone */}
      <section className="rounded-2xl border va-surface va-border p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-editorial text-lg font-medium text-[#F0F0F2]">
              Ingest Structured Dataset
            </h2>
            <p className="mt-0.5 text-xs va-text-secondary">
              Files are SHA-256 fingerprinted upon arrival and isolated from direct code execution.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="rounded-lg border va-border va-elevated px-3 py-1.5 font-mono text-[#A1A5B3]">
              .CSV / .XLSX
            </span>
            <span className="rounded-lg border va-border va-elevated px-3 py-1.5 font-mono text-[#A1A5B3]">
              Max {maxUploadMb} MB
            </span>
          </div>
        </div>

        <div
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          data-testid="upload-dropzone"
          className={`mt-5 rounded-xl border border-dashed p-8 text-center transition sm:p-10 ${
            isDragging
              ? "border-[#9274D8] bg-[#9274D8]/10"
              : "va-border va-elevated hover:border-[#9274D8]/50"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx"
            onChange={onInputChange}
            disabled={isBusy}
            aria-label="Upload dataset file"
            data-testid="file-input"
            className="hidden"
          />

          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#9274D8]/30 bg-[#9274D8]/12 text-[#C4B2ED]">
            {isBusy ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <UploadCloud className="h-6 w-6" />
            )}
          </div>

          <h3 className="mt-4 font-editorial text-lg font-medium text-[#F0F0F2]">
            {isDragging
              ? "Drop dataset to upload"
              : isBusy
                ? uploadPhase === "processing"
                  ? "Profiling dataset & verifying quality..."
                  : "Uploading dataset..."
                : "Drag and drop a CSV or Excel file"}
          </h3>
          <p className="mt-1.5 text-xs va-text-secondary">
            Generates automatic column profiles, descriptive bounds, and duplicate/missing diagnostics.
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#9274D8] px-4 py-2 text-xs font-semibold text-[#0B0C10] transition hover:bg-[#A187DF] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FolderOpen className="h-4 w-4" />
              Browse Files
            </button>
          </div>

          {(uploadPhase === "uploading" || uploadPhase === "processing") && selectedFileMeta && (
            <div className="mx-auto mt-6 max-w-md rounded-xl border va-border va-surface p-4 text-left">
              <div className="flex items-center justify-between text-xs">
                <span className="truncate font-medium text-[#F0F0F2]">{selectedFileMeta.name}</span>
                <span className="font-mono va-text-secondary">
                  {uploadPhase === "processing" ? "Profiling..." : `${uploadProgress}%`}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#9274D8] transition-all duration-200"
                  style={{ width: `${uploadPhase === "processing" ? 100 : uploadProgress}%` }}
                />
              </div>
              <p className="mt-1.5 font-mono text-[11px] va-text-muted">
                {formatBytes(selectedFileMeta.size)}
              </p>
            </div>
          )}
        </div>

        {uploadPhase === "error" && uploadError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-3 rounded-xl border border-[#D78383]/35 bg-[#D78383]/10 p-4 text-sm text-[#EAB0B0]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D78383]" />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-[#F2CACA]">Dataset Upload Rejected</p>
              <p className="mt-0.5 text-xs leading-relaxed text-[#EAB0B0]/90">{uploadError}</p>
            </div>
          </div>
        )}

        {uploadPhase === "success" && uploadSuccess && (
          <div
            role="status"
            className="mt-4 flex flex-col justify-between gap-4 rounded-xl border border-[#79B99B]/35 bg-[#79B99B]/10 p-4 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#79B99B]" />
              <div>
                <p className="text-sm font-medium text-[#CBE8DA]">
                  {uploadSuccess.dataset_name} processed successfully
                </p>
                <p className="mt-0.5 font-mono text-xs text-[#9FD3BA]">
                  {formatInteger(uploadSuccess.summary.row_count)} rows ·{" "}
                  {uploadSuccess.summary.column_count} columns ·{" "}
                  {uploadSuccess.quality_summary.total_detected_issues} detected issue(s)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenOverview}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#79B99B] px-3.5 py-2 text-xs font-semibold text-[#0B0C10] transition hover:bg-[#8DC6AC]"
            >
              <span>Inspect Dataset</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* Searchable & Filterable Dataset Library */}
      <section className="rounded-2xl border va-surface va-border p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-editorial text-lg font-medium text-[#F0F0F2]">
              Dataset Archive
            </h3>
            <p className="mt-0.5 text-xs va-text-secondary">
              Filter stored datasets by name, identifier, or format.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 va-text-muted" />
              <input
                type="search"
                aria-label="Filter datasets"
                value={libraryQuery}
                onChange={(e) => setLibraryQuery(e.target.value)}
                placeholder="Search datasets..."
                className="w-48 rounded-lg border va-border va-elevated py-1.5 pl-8 pr-3 text-xs text-[#F0F0F2] placeholder:text-[#707585] focus:border-[#9274D8] focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by format"
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value as "all" | "csv" | "xlsx")}
              className="rounded-lg border va-border va-elevated px-2.5 py-1.5 text-xs text-[#F0F0F2] focus:border-[#9274D8] focus:outline-none"
            >
              <option value="all">All formats</option>
              <option value="csv">CSV only</option>
              <option value="xlsx">Excel only</option>
            </select>

            <button
              type="button"
              onClick={onRefreshRecent}
              disabled={recentLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border va-border va-elevated px-3 py-1.5 text-xs font-medium va-text-secondary transition hover:border-[#9274D8]/45 hover:text-[#F0F0F2] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${recentLoading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {recentError && (
          <div className="mt-4 rounded-xl border border-[#D6B477]/35 bg-[#D6B477]/10 p-3.5 text-xs text-[#E6CE9F]">
            {recentError}
          </div>
        )}

        {!recentLoading && !recentError && filteredDatasets.length === 0 && (
          <div className="mt-5 rounded-xl border border-dashed va-border va-elevated px-6 py-10 text-center">
            <FileSpreadsheet className="mx-auto h-7 w-7 va-text-muted" />
            <p className="mt-3 text-sm font-medium text-[#F0F0F2]">
              {recentDatasets.length === 0
                ? "No datasets ingested yet"
                : "No datasets match your search filter"}
            </p>
            <p className="mt-1 text-xs va-text-muted">
              {recentDatasets.length === 0
                ? "Upload a CSV or Excel file above to generate your first dataset profile and quality audit."
                : "Clear or adjust the filter criteria above."}
            </p>
          </div>
        )}

        {filteredDatasets.length > 0 && (
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredDatasets.map((ds) => {
              const isSelected = ds.dataset_id === activeDatasetId;
              return (
                <button
                  key={ds.dataset_id}
                  type="button"
                  onClick={() => onSelectDataset(ds.dataset_id)}
                  className={`va-card-interactive flex flex-col justify-between rounded-xl border p-4 text-left transition ${
                    isSelected
                      ? "border-[#9274D8]/60 bg-[#9274D8]/12"
                      : "va-border va-elevated hover:border-[#9274D8]/40"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="truncate text-sm font-medium text-[#F0F0F2]">
                        {ds.dataset_name}
                      </span>
                      <span className="shrink-0 rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] uppercase va-text-secondary">
                        {ds.file_type}
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs va-text-secondary">
                      <span>{formatInteger(ds.row_count)} rows</span>
                      <span>{ds.column_count} cols</span>
                      <span>{formatPercent(ds.total_missing_percentage)} missing</span>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t va-border pt-3 text-[11px]">
                    <span className="flex items-center gap-1 va-text-muted">
                      <Clock className="h-3 w-3" />
                      {formatTimestamp(ds.uploaded_at)}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono font-medium text-[#79B99B]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {ds.quality_score}/100
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
