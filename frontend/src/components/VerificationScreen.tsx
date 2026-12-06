import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileSearch,
  Fingerprint,
  History,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type {
  DatasetOverview,
  EvidenceRegistryResponse,
  VerificationHistoryResponse,
  VerificationReport,
  VerificationStatus,
} from "../types/dataset";
import { formatInteger, formatTimestamp } from "../utils/format";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  DataTableBody,
  DataTableHead,
  DataTableWrapper,
  EditorialHeading,
  EmptyState,
  ErrorState,
  SelectInput,
  SkeletonCards,
  Tabs,
  TextInput,
  type TabItem,
} from "./ui";

interface VerificationScreenProps {
  overview: DatasetOverview | null;
  report: VerificationReport | null;
  history: VerificationHistoryResponse | null;
  evidence: EvidenceRegistryResponse | null;
  loading: boolean;
  running: boolean;
  error: string | null;
  onRunVerification: () => Promise<void>;
  onRefresh: () => void;
  onSelectVerification: (verificationId: string) => Promise<void>;
  onGoToDatasets: () => void;
}

type VerTab = "checks" | "evidence" | "history";

function statusBadgeVariant(status: VerificationStatus): "emerald" | "amber" | "rose" {
  if (status === "PASS") return "emerald";
  if (status === "WARNING") return "amber";
  return "rose";
}

function StatusIcon({ status }: { status: VerificationStatus }) {
  if (status === "PASS") return <CheckCircle2 className="h-4 w-4 text-emerald-400" />;
  if (status === "WARNING") return <AlertTriangle className="h-4 w-4 text-amber-400" />;
  return <XCircle className="h-4 w-4 text-rose-400" />;
}

function formatCheckValue(val: unknown): string {
  if (val === null || val === undefined) return "—";
  if (typeof val === "boolean") return val ? "true" : "false";
  if (typeof val === "number") return Number.isInteger(val) ? String(val) : val.toFixed(4);
  if (typeof val === "string") return val.length > 24 ? `${val.slice(0, 22)}…` : val;
  return JSON.stringify(val);
}

export function VerificationScreen({
  overview,
  report,
  history,
  evidence,
  loading,
  running,
  error,
  onRunVerification,
  onRefresh,
  onSelectVerification,
  onGoToDatasets,
}: VerificationScreenProps) {
  const [activeTab, setActiveTab] = useState<VerTab>("checks");
  const [statusFilter, setStatusFilter] = useState<"ALL" | VerificationStatus>("ALL");
  const [evidenceQuery, setEvidenceQuery] = useState("");
  const [expandedEvidenceId, setExpandedEvidenceId] = useState<string | null>(null);

  const filteredChecks = useMemo(() => {
    const checks = report?.detailed_checks ?? [];
    if (statusFilter === "ALL") return checks;
    return checks.filter((c) => c.status === statusFilter);
  }, [report, statusFilter]);

  const evidenceItems = evidence?.evidence_registry ?? report?.evidence_registry ?? [];
  const filteredEvidence = useMemo(() => {
    const q = evidenceQuery.trim().toLowerCase();
    if (!q) return evidenceItems;
    return evidenceItems.filter(
      (ev) =>
        ev.claim.toLowerCase().includes(q) ||
        ev.source_phase.toLowerCase().includes(q) ||
        ev.operation.toLowerCase().includes(q) ||
        ev.evidence_id.toLowerCase().includes(q)
    );
  }, [evidenceItems, evidenceQuery]);

  if (!overview) {
    return (
      <div className="mx-auto max-w-4xl">
        <EmptyState
          title="No dataset selected for Verification"
          description="Upload or select a dataset first to independently recompute statistics, inspect SHA-256 fingerprints, and audit cleaning or ML artifacts."
          actionLabel="Go to Datasets"
          onAction={onGoToDatasets}
          icon={<ShieldCheck className="h-6 w-6" />}
        />
      </div>
    );
  }

  if (loading && !report && !history) {
    return (
      <div className="mx-auto max-w-7xl space-y-6">
        <SkeletonCards count={4} />
      </div>
    );
  }

  const tabItems: TabItem<VerTab>[] = [
    {
      id: "checks",
      label: "Verification Checks",
      icon: <ShieldCheck className="h-3.5 w-3.5" />,
      badge: report?.total_checks,
    },
    {
      id: "evidence",
      label: "Evidence Registry",
      icon: <FileSearch className="h-3.5 w-3.5" />,
      badge: evidenceItems.length || undefined,
    },
    {
      id: "history",
      label: "Audit History",
      icon: <History className="h-3.5 w-3.5" />,
      badge: history?.count,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Editorial Vault Header */}
      <EditorialHeading
        eyebrow="EVIDENCE VAULT"
        title={`${overview.dataset_name} — Independent Evidence & Integrity Audit`}
        subtitle="Recomputes row/column counts, statistical summaries, SHA-256 dataset fingerprints, cleaning provenance, and ML leakage-safety invariants from stored artifacts."
        badges={
          report && (
            <Badge variant={statusBadgeVariant(report.overall_status)} mono>
              Verdict: {report.overall_status}
            </Badge>
          )
        }
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              loading={loading}
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={onRefresh}
            >
              Refresh
            </Button>
            <Button
              variant="primary"
              loading={running}
              icon={<Play className="h-3.5 w-3.5" />}
              onClick={() => void onRunVerification()}
            >
              {running ? "Verifying..." : "Run Verification Audit"}
            </Button>
          </>
        }
      />

      {error && <ErrorState title="Verification Error" message={error} onRetry={onRefresh} />}

      {!report ? (
        <EmptyState
          title="No verification report generated for this dataset yet"
          description="Click Run Verification Audit to independently verify raw SHA-256 integrity, statistical claims, cleaning lineage, and ML artifacts."
          actionLabel={running ? "Verifying..." : "Run Verification Audit"}
          onAction={() => void onRunVerification()}
          icon={<ShieldAlert className="h-6 w-6" />}
        />
      ) : (
        <>
          {/* Summary Strip */}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Card
              className={`p-5 ${
                report.overall_status === "PASS"
                  ? "border-emerald-500/35 bg-emerald-500/[0.06]"
                  : report.overall_status === "WARNING"
                    ? "border-amber-500/35 bg-amber-500/[0.06]"
                    : "border-rose-500/35 bg-rose-500/[0.06]"
              }`}
            >
              <div className="flex items-center justify-between text-xs va-text-muted">
                <span>Overall Status</span>
                <StatusIcon status={report.overall_status} />
              </div>
              <p className="mt-2 font-mono text-xl font-bold text-slate-100">
                {report.overall_status}
              </p>
              <p className="mt-1 font-mono text-[11px] va-text-secondary">
                {formatTimestamp(report.verification_timestamp)}
              </p>
            </Card>

            <Card className="p-5">
              <p className="text-xs va-text-muted">Passed Checks</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-emerald-300">
                {formatInteger(report.passed_checks)}
              </p>
              <p className="mt-1 text-xs va-text-secondary">
                of {formatInteger(report.total_checks)} total checks
              </p>
            </Card>

            <Card className="p-5">
              <p className="text-xs va-text-muted">Warnings</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-amber-300">
                {formatInteger(report.warning_checks)}
              </p>
              <p className="mt-1 text-xs va-text-secondary">Needs reviewer note</p>
            </Card>

            <Card className="p-5">
              <p className="text-xs va-text-muted">Failed Checks</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-rose-300">
                {formatInteger(report.failed_checks)}
              </p>
              <p className="mt-1 text-xs va-text-secondary">Integrity mismatches</p>
            </Card>

            <Card className="p-5">
              <p className="text-xs va-text-muted">Evidence Items</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-cyan-300">
                {formatInteger(report.evidence_references.length)}
              </p>
              <p className="mt-1 text-xs va-text-secondary">Traceable proof records</p>
            </Card>
          </section>

          {/* Lineage & Cryptographic Fingerprints */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Cryptographic Provenance &amp; Pipeline Lineage</CardTitle>
                <CardDescription>
                  Immutable SHA-256 dataset fingerprints and verified stage coverage
                </CardDescription>
              </div>
              <Fingerprint className="h-4 w-4 text-cyan-400" />
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 text-xs">
              <div className="rounded-xl border va-border va-elevated p-3.5">
                <p className="flex items-center gap-1.5 font-semibold text-slate-200">
                  <Database className="h-3.5 w-3.5 text-violet-400" /> Raw Dataset SHA-256
                </p>
                <p className="mt-1.5 break-all font-mono text-[11px] text-cyan-300">
                  {report.lineage.original_sha256 || "Not fingerprinted"}
                </p>
              </div>

              <div className="rounded-xl border va-border va-elevated p-3.5">
                <p className="font-semibold text-slate-200">Prepared Dataset SHA-256</p>
                <p className="mt-1.5 break-all font-mono text-[11px] text-teal-300">
                  {report.lineage.prepared_sha256 || "No prepared dataset yet"}
                </p>
                {report.lineage.prepared_dataset_id && (
                  <p className="mt-1 font-mono text-[10px] va-text-muted">
                    Prepared ID: {report.lineage.prepared_dataset_id}
                  </p>
                )}
              </div>

              <div className="rounded-xl border va-border va-elevated p-3.5 space-y-1.5">
                <p className="font-semibold text-slate-200">Stage Audit Coverage</p>
                <div className="flex flex-wrap gap-2">
                  <Badge variant={report.lineage.analysis_verified ? "emerald" : "slate"}>
                    Analysis: {report.lineage.analysis_verified ? "Verified" : "Pending"}
                  </Badge>
                  <Badge
                    variant={report.lineage.ml_experiments_verified.length > 0 ? "emerald" : "slate"}
                    mono
                  >
                    ML Runs Verified: {report.lineage.ml_experiments_verified.length}
                  </Badge>
                </div>
              </div>
            </CardContent>
          </Card>

          {report.limitations_and_warnings.length > 0 && (
            <Card className="border-white/[0.08] p-4 text-xs va-text-secondary">
              <p className="font-semibold text-slate-200">Verification Methodology Notes</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-5">
                {report.limitations_and_warnings.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </Card>
          )}

          <Tabs items={tabItems} activeId={activeTab} onChange={setActiveTab} />

          {/* TAB 1: Checks */}
          {activeTab === "checks" && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Individual Verification Checks</CardTitle>
                  <CardDescription>
                    Expected reported values compared against independently recomputed truths
                  </CardDescription>
                </div>
                <div className="w-44">
                  <SelectInput
                    aria-label="Filter checks by status"
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(e.target.value as "ALL" | VerificationStatus)
                    }
                  >
                    <option value="ALL">All statuses ({report.total_checks})</option>
                    <option value="PASS">PASS ({report.passed_checks})</option>
                    <option value="WARNING">WARNING ({report.warning_checks})</option>
                    <option value="FAIL">FAIL ({report.failed_checks})</option>
                  </SelectInput>
                </div>
              </CardHeader>
              <DataTableWrapper>
                <DataTable>
                  <DataTableHead>
                    <tr>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Phase / Target</th>
                      <th className="px-4 py-3">Metric</th>
                      <th className="px-4 py-3">Expected</th>
                      <th className="px-4 py-3">Recomputed</th>
                      <th className="px-4 py-3">Diff / Tol</th>
                      <th className="px-4 py-3">Details</th>
                    </tr>
                  </DataTableHead>
                  <DataTableBody>
                    {filteredChecks.map((chk) => (
                      <tr key={chk.check_id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3">
                          <Badge variant={statusBadgeVariant(chk.status)} mono>
                            {chk.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-mono text-[11px] text-violet-300">{chk.phase}</p>
                          <p className="text-xs text-slate-200">{chk.target}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-200">{chk.metric}</td>
                        <td className="px-4 py-3 font-mono text-xs va-text-secondary">
                          {formatCheckValue(chk.expected_value)}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-cyan-300">
                          {formatCheckValue(chk.recomputed_value)}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] va-text-muted">
                          {chk.difference !== null ? chk.difference.toExponential(2) : "—"}
                          {chk.tolerance !== null ? ` / ${chk.tolerance}` : ""}
                        </td>
                        <td className="max-w-xs px-4 py-3 text-xs va-text-secondary">
                          {chk.details}
                        </td>
                      </tr>
                    ))}
                  </DataTableBody>
                </DataTable>
              </DataTableWrapper>
            </Card>
          )}

          {/* TAB 2: Evidence Registry */}
          {activeTab === "evidence" && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Evidence Registry</CardTitle>
                  <CardDescription>
                    Structured evidence linking every platform claim to artifact references &amp;
                    dataset hashes
                  </CardDescription>
                </div>
                <div className="w-64">
                  <TextInput
                    placeholder="Filter claims, phases, or ops..."
                    value={evidenceQuery}
                    onChange={(e) => setEvidenceQuery(e.target.value)}
                  />
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {filteredEvidence.length === 0 ? (
                  <p className="py-6 text-center text-xs va-text-muted">
                    No matching evidence entries found.
                  </p>
                ) : (
                  filteredEvidence.map((ev) => {
                    const isExpanded = expandedEvidenceId === ev.evidence_id;
                    return (
                      <div
                        key={ev.evidence_id}
                        className="rounded-xl border va-border va-elevated p-4 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="cyan" mono>
                              {ev.evidence_id}
                            </Badge>
                            <Badge variant="violet">{ev.source_phase}</Badge>
                            <Badge variant="slate" mono>
                              {ev.operation}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] va-text-muted">
                              {formatTimestamp(ev.timestamp)}
                            </span>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setExpandedEvidenceId(isExpanded ? null : ev.evidence_id)
                              }
                            >
                              {isExpanded ? "Hide Details" : "Inspect Proof"}
                            </Button>
                          </div>
                        </div>
                        <p className="mt-2 font-medium text-[#F0F0F2]">{ev.claim}</p>
                        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 font-mono text-[11px] va-text-secondary">
                          <span>Value: {formatCheckValue(ev.actual_value)}</span>
                          <span>Artifact: {ev.source_artifact_ref}</span>
                          {ev.dataset_fingerprint && (
                            <span>Hash: {ev.dataset_fingerprint.slice(0, 14)}…</span>
                          )}
                        </div>
                        {isExpanded && (
                          <div className="mt-3 space-y-2 border-t va-border pt-3">
                            <p className="font-mono text-[10px] uppercase tracking-wider va-text-muted">
                              Supporting Parameters &amp; Provenance Metadata
                            </p>
                            <pre className="max-h-48 overflow-auto rounded-lg border va-border bg-[#0B0C10] p-3 font-mono text-[11px] text-[#A1A5B3]">
                              {JSON.stringify(
                                {
                                  evidence_id: ev.evidence_id,
                                  dataset_id: ev.dataset_id,
                                  prepared_dataset_id: ev.prepared_dataset_id ?? null,
                                  dataset_fingerprint: ev.dataset_fingerprint,
                                  source_artifact_ref: ev.source_artifact_ref,
                                  supporting_parameters: ev.supporting_parameters,
                                },
                                null,
                                2
                              )}
                            </pre>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          )}

          {/* TAB 3: Verification History */}
          {activeTab === "history" && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Verification Run History</CardTitle>
                  <CardDescription>
                    Previous immutable verification reports saved for {overview.dataset_name}
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {!history || history.history.length === 0 ? (
                  <p className="py-6 text-center text-xs va-text-muted">No verification history.</p>
                ) : (
                  history.history.map((item) => (
                    <div
                      key={item.verification_id}
                      className="flex flex-col justify-between gap-3 rounded-xl border va-border va-elevated p-4 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <Badge variant={statusBadgeVariant(item.overall_status)} mono>
                            {item.overall_status}
                          </Badge>
                          <span className="font-mono text-xs text-slate-100">
                            {item.verification_id.slice(0, 12)}
                          </span>
                        </div>
                        <p className="text-xs va-text-secondary">
                          {item.passed_checks}/{item.total_checks} passed · {item.warning_checks}{" "}
                          warnings · {item.failed_checks} failed ·{" "}
                          {formatTimestamp(item.verification_timestamp)}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          void onSelectVerification(item.verification_id).then(() =>
                            setActiveTab("checks")
                          );
                        }}
                      >
                        Inspect Report
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
