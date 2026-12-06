import { useState } from "react";
import { Bell, ChevronRight, Menu, Search, UserCheck } from "lucide-react";
import type { DatasetListItem, NavSection } from "../../types/dataset";
import { Badge, type ToastItem } from "../ui";

interface TopBarProps {
  activeSection: NavSection;
  activeDatasetId: string | null;
  activeDatasetName?: string;
  datasets: DatasetListItem[];
  apiHealthy: boolean | null;
  notifications: ToastItem[];
  onSelectDataset: (datasetId: string) => void;
  onOpenSearch: () => void;
  onOpenMobileMenu: () => void;
  onClearNotifications: () => void;
}

const SECTION_LABELS: Record<NavSection, string> = {
  overview: "Overview",
  datasets: "Data Library",
  analysis: "Analysis Studio",
  insights: "Analysis Studio",
  preparation: "Preparation Lab",
  ml: "Machine Learning",
  agent: "AI Agent",
  verification: "Evidence Vault",
  reports: "Reports",
  settings: "Settings",
};

export function TopBar({
  activeSection,
  activeDatasetId,
  activeDatasetName,
  datasets,
  apiHealthy,
  notifications,
  onSelectDataset,
  onOpenSearch,
  onOpenMobileMenu,
  onClearNotifications,
}: TopBarProps) {
  const [notifOpen, setNotifOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b va-border bg-[#0B0C10]/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      {/* Left: Mobile Menu + Editorial Breadcrumb */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="rounded-lg border va-border va-elevated p-2 va-text-secondary transition hover:text-[#F0F0F2] lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-xs">
          <span className="hidden font-mono text-[11px] uppercase tracking-[0.14em] va-text-muted sm:inline">
            VARIANALYST
          </span>
          <ChevronRight className="hidden h-3.5 w-3.5 va-text-muted sm:inline" />
          <span className="font-editorial text-base font-medium text-[#F0F0F2]">
            {SECTION_LABELS[activeSection]}
          </span>
          {activeDatasetName && (
            <>
              <ChevronRight className="h-3.5 w-3.5 va-text-muted" />
              <span className="max-w-[180px] truncate font-mono text-xs text-[#91B9D9]">
                {activeDatasetName}
              </span>
            </>
          )}
        </nav>
      </div>

      {/* Right: Dataset Selector, Search, Notifications, Real Backend Health */}
      <div className="flex items-center gap-2.5">
        {datasets.length > 0 && (
          <select
            aria-label="Select active dataset"
            value={activeDatasetId || ""}
            onChange={(e) => {
              if (e.target.value) onSelectDataset(e.target.value);
            }}
            className="hidden max-w-[210px] rounded-lg border va-border va-elevated px-2.5 py-1.5 text-xs text-[#F0F0F2] focus:border-[#9274D8] focus:outline-none md:block"
          >
            <option value="" disabled>
              Select dataset...
            </option>
            {datasets.map((ds) => (
              <option key={ds.dataset_id} value={ds.dataset_id}>
                {ds.dataset_name} ({ds.row_count}×{ds.column_count})
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Search datasets and columns"
          className="inline-flex items-center gap-2 rounded-lg border va-border va-elevated px-2.5 py-1.5 text-xs va-text-secondary transition hover:border-[#9274D8]/45 hover:text-[#F0F0F2]"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Search</span>
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            aria-label="Workspace notifications"
            className="relative rounded-lg border va-border va-elevated p-2 va-text-secondary transition hover:border-[#9274D8]/45 hover:text-[#F0F0F2]"
          >
            <Bell className="h-4 w-4" />
            {notifications.length > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#9274D8] px-1 font-mono text-[10px] font-semibold text-[#0B0C10]">
                {notifications.length}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl border va-surface va-border shadow-2xl">
              <div className="flex items-center justify-between border-b va-border px-4 py-2.5">
                <span className="text-xs font-semibold text-[#F0F0F2]">Session Activity</span>
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearNotifications}
                    className="text-[11px] text-[#9274D8] hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="max-h-64 overflow-y-auto p-2">
                {notifications.length === 0 ? (
                  <p className="py-6 text-center text-xs va-text-muted">
                    No activity events recorded in this session yet.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {notifications.map((item) => (
                      <div key={item.id} className="rounded-xl va-elevated p-2.5 text-xs">
                        <p className="font-medium text-[#F0F0F2]">{item.title}</p>
                        {item.description && (
                          <p className="mt-0.5 text-[11px] va-text-secondary">{item.description}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="hidden items-center gap-2 rounded-lg border va-border va-elevated px-2.5 py-1.5 sm:flex">
          <UserCheck className="h-3.5 w-3.5 text-[#9274D8]" />
          <span className="text-xs font-medium text-[#F0F0F2]">Researcher</span>
          <Badge variant={apiHealthy === false ? "rose" : apiHealthy ? "emerald" : "slate"}>
            {apiHealthy === false ? "Offline" : apiHealthy ? "API Online" : "Checking"}
          </Badge>
        </div>
      </div>
    </header>
  );
}
