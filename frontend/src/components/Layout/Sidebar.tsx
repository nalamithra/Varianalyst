import {
  BarChart3,
  Bot,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Database,
  FileText,
  Layers,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Wrench,
  X,
} from "lucide-react";
import type { NavSection } from "../../types/dataset";

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  onReturnHome?: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  activeDatasetName?: string;
  insightsCount?: number;
}

const NAV_GROUPS: {
  label: string;
  items: {
    id: NavSection;
    label: string;
    icon: typeof LayoutDashboard;
  }[];
}[] = [
  {
    label: "Workspace",
    items: [
      { id: "overview", label: "Overview", icon: LayoutDashboard },
      { id: "datasets", label: "Data Library", icon: Database },
      { id: "analysis", label: "Analysis Studio", icon: BarChart3 },
      { id: "preparation", label: "Preparation Lab", icon: Wrench },
    ],
  },
  {
    label: "Intelligence & Audit",
    items: [
      { id: "ml", label: "Machine Learning", icon: Cpu },
      { id: "agent", label: "AI Agent", icon: Bot },
      { id: "verification", label: "Evidence Vault", icon: ShieldCheck },
      { id: "reports", label: "Reports", icon: FileText },
      { id: "settings", label: "Settings", icon: Settings },
    ],
  },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  onReturnHome,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  activeDatasetName,
  insightsCount,
}: SidebarProps) {
  const sidebarBody = (
    <div className="flex h-full flex-col justify-between bg-[#101219]/95">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* Editorial Brand Identity */}
        <div className="flex h-16 items-center justify-between border-b va-border px-4">
          <button
            type="button"
            onClick={onReturnHome}
            title="Return to Varianalyst home"
            className="flex min-w-0 items-center gap-3 overflow-hidden text-left transition hover:opacity-85"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#9274D8]/35 bg-[#9274D8]/12 text-[#C4B2ED]">
              <Layers className="h-4 w-4" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <span className="block truncate font-editorial text-base font-semibold tracking-wide text-[#F0F0F2]">
                  VARIANALYST
                </span>
                <span className="block truncate text-[10px] tracking-wide va-text-muted">
                  Intelligence, with evidence.
                </span>
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden rounded-lg p-1.5 va-text-muted transition hover:bg-white/[0.05] hover:text-[#F0F0F2] lg:inline-flex"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 va-text-muted transition hover:bg-white/[0.05] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Groups */}
        <nav aria-label="Primary navigation" className="space-y-6 p-3">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              {!collapsed && (
                <p className="mb-2 px-3 font-mono text-[10px] font-medium uppercase tracking-[0.16em] va-text-muted">
                  {group.label}
                </p>
              )}
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    activeSection === item.id ||
                    (item.id === "analysis" && activeSection === "insights");
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectSection(item.id);
                        onCloseMobile();
                      }}
                      title={collapsed ? item.label : undefined}
                      aria-current={isActive ? "page" : undefined}
                      className={`group flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
                        isActive
                          ? "bg-[#9274D8]/14 text-[#F0F0F2] ring-1 ring-[#9274D8]/35"
                          : "va-text-secondary hover:bg-white/[0.04] hover:text-[#F0F0F2]"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 overflow-hidden">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            isActive
                              ? "text-[#9274D8]"
                              : "va-text-muted group-hover:text-[#A1A5B3]"
                          }`}
                        />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </span>

                      {!collapsed &&
                        item.id === "analysis" &&
                        typeof insightsCount === "number" &&
                        insightsCount > 0 && (
                          <span className="rounded bg-[#91B9D9]/15 px-1.5 py-0.5 font-mono text-[10px] text-[#B8D4EA]">
                            {insightsCount}
                          </span>
                        )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* Bottom Active Dataset Pin */}
      {!collapsed && (
        <div className="border-t va-border p-3.5">
          <div className="rounded-xl border va-border bg-[#151821] px-3.5 py-3">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] va-text-muted">
              Active Dataset
            </p>
            <p className="mt-1 truncate font-mono text-xs font-medium text-[#91B9D9]">
              {activeDatasetName || "No dataset loaded"}
            </p>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside
        className={`relative z-20 hidden shrink-0 border-r va-border transition-all duration-200 lg:block ${
          collapsed ? "w-16" : "w-64"
        }`}
      >
        {sidebarBody}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-72 border-r va-border">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}
