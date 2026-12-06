import {
  AlertTriangle,
  Columns3,
  Database,
  UploadCloud,
} from "lucide-react";
import type {
  DatasetListItem,
  DatasetOverview,
  DatasetPreviewResponse,
  DatasetProfile,
  DatasetQuality,
  DatasetSubTab,
  UploadDatasetResponse,
} from "../types/dataset";
import { ColumnExplorerScreen } from "./ColumnExplorerScreen";
import { OverviewScreen } from "./OverviewScreen";
import { QualityScreen } from "./QualityScreen";
import { EditorialHeading, EmptyState, Tabs, type TabItem } from "./ui";
import { WorkspaceScreen } from "./WorkspaceScreen";

interface DatasetsPageProps {
  activeSubTab: DatasetSubTab;
  onChangeSubTab: (tab: DatasetSubTab) => void;
  recentDatasets: DatasetListItem[];
  recentLoading: boolean;
  recentError: string | null;
  maxUploadMb: number;
  activeDatasetId: string | null;
  overview: DatasetOverview | null;
  preview: DatasetPreviewResponse | null;
  profile: DatasetProfile | null;
  quality: DatasetQuality | null;
  previewLoading: boolean;
  previewError: string | null;
  pageSize: number;
  onRefreshRecent: () => void;
  onUploadFile: (
    file: File,
    onProgress: (percent: number) => void
  ) => Promise<UploadDatasetResponse>;
  onSelectDataset: (datasetId: string) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onRunAnalysisShortcut: () => void;
}

export function DatasetsPage({
  activeSubTab,
  onChangeSubTab,
  recentDatasets,
  recentLoading,
  recentError,
  maxUploadMb,
  activeDatasetId,
  overview,
  preview,
  profile,
  quality,
  previewLoading,
  previewError,
  pageSize,
  onRefreshRecent,
  onUploadFile,
  onSelectDataset,
  onPageChange,
  onPageSizeChange,
}: DatasetsPageProps) {
  const tabItems: TabItem<DatasetSubTab>[] = [
    {
      id: "workspace",
      label: "Upload & Library",
      icon: <UploadCloud className="h-3.5 w-3.5" />,
      badge: recentDatasets.length,
    },
    {
      id: "overview",
      label: "Overview & Preview",
      icon: <Database className="h-3.5 w-3.5" />,
    },
    {
      id: "columns",
      label: "Column Explorer",
      icon: <Columns3 className="h-3.5 w-3.5" />,
      badge: profile?.column_count,
    },
    {
      id: "quality",
      label: "Data Quality",
      icon: <AlertTriangle className="h-3.5 w-3.5" />,
      badge: quality?.summary.total_detected_issues,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <EditorialHeading
        eyebrow="DATA LIBRARY"
        title="Dataset Registry & Inspection"
        subtitle="Ingest CSV or Excel datasets, explore paginated records, inspect column statistics, and audit detected data-quality anomalies."
        actions={<Tabs items={tabItems} activeId={activeSubTab} onChange={onChangeSubTab} />}
      />

      {activeSubTab === "workspace" && (
        <WorkspaceScreen
          recentDatasets={recentDatasets}
          recentLoading={recentLoading}
          recentError={recentError}
          maxUploadMb={maxUploadMb}
          activeDatasetId={activeDatasetId}
          onRefreshRecent={onRefreshRecent}
          onUploadFile={onUploadFile}
          onSelectDataset={onSelectDataset}
          onOpenOverview={() => onChangeSubTab("overview")}
        />
      )}

      {activeSubTab === "overview" &&
        (overview ? (
          <OverviewScreen
            overview={overview}
            preview={preview}
            previewLoading={previewLoading}
            previewError={previewError}
            pageSize={pageSize}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
            onGoToColumns={() => onChangeSubTab("columns")}
            onGoToQuality={() => onChangeSubTab("quality")}
          />
        ) : (
          <EmptyState
            title="No active dataset selected"
            description="Upload a CSV or Excel dataset in Upload & Library, or choose one from your recent datasets."
            actionLabel="Go to Upload & Library"
            onAction={() => onChangeSubTab("workspace")}
          />
        ))}

      {activeSubTab === "columns" &&
        (profile ? (
          <ColumnExplorerScreen profile={profile} />
        ) : (
          <EmptyState
            title="Column Explorer requires an active dataset"
            description="Select or upload a dataset first to inspect column data types, missingness, and summary statistics."
            actionLabel="Go to Upload & Library"
            onAction={() => onChangeSubTab("workspace")}
          />
        ))}

      {activeSubTab === "quality" &&
        (quality ? (
          <QualityScreen quality={quality} />
        ) : (
          <EmptyState
            title="Data Quality requires an active dataset"
            description="Select or upload a dataset first to view verified missing-value, duplicate, and suspicious-type diagnostics."
            actionLabel="Go to Upload & Library"
            onAction={() => onChangeSubTab("workspace")}
          />
        ))}
    </div>
  );
}
