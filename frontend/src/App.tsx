import { useCallback, useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  ApiError,
  cancelAgentWorkflow,
  fetchAgentTools,
  fetchAgentWorkflows,
  fetchAgentWorkflowState,
  fetchCleaningRecommendations,
  fetchCleaningReport,
  fetchDatasetAnalysis,
  fetchDatasetOverview,
  fetchDatasetPreview,
  fetchDatasetProfile,
  fetchDatasetQuality,
  fetchEvidenceRegistry,
  fetchHealthStatus,
  fetchLatestVerification,
  fetchMlEvaluation,
  fetchMlExperiments,
  fetchMlRecommendations,
  fetchPreparedPreview,
  fetchRecentDatasets,
  fetchVerificationById,
  fetchVerificationHistory,
  fetchWorkspaceSummary,
  planAgentWorkflow,
  runAgentWorkflow,
  runCleaningPipeline,
  runDatasetAnalysis,
  runDatasetVerification,
  trainMlModels,
  uploadDataset,
} from "./api/client";
import { AgentScreen } from "./components/AgentScreen";
import { AnalysisScreen } from "./components/AnalysisScreen";
import { DashboardScreen } from "./components/DashboardScreen";
import { DatasetsPage } from "./components/DatasetsPage";
import { InsightsScreen } from "./components/InsightsScreen";
import { LandingPage } from "./components/Landing/LandingPage";
import { AmbientBackdrop } from "./components/Layout/AmbientBackdrop";
import { Sidebar } from "./components/Layout/Sidebar";
import { TopBar } from "./components/Layout/TopBar";
import { MachineLearningScreen } from "./components/MachineLearningScreen";
import { PreparationScreen } from "./components/PreparationScreen";
import {
  ReportsScreen,
  SettingsScreen,
} from "./components/SupportingScreens";
import { VerificationScreen } from "./components/VerificationScreen";
import { Badge, Modal, SkeletonCards, TextInput, ToastViewport, type ToastItem } from "./components/ui";
import type {
  AgentPlanRequestPayload,
  AgentToolsResponse,
  AnalysisReport,
  CleaningPipelineRequestPayload,
  CleaningRecommendations,
  CleaningReport,
  DatasetListItem,
  DatasetOverview,
  DatasetPreviewResponse,
  DatasetProfile,
  DatasetQuality,
  DatasetSubTab,
  EvidenceRegistryResponse,
  MLExperimentListResponse,
  MLExperimentReport,
  MLRecommendations,
  MLTrainRequestPayload,
  NavSection,
  UploadDatasetResponse,
  VerificationHistoryResponse,
  VerificationReport,
  WorkflowListResponse,
  WorkflowPlan,
  WorkflowStateRecord,
  WorkspaceSummary,
} from "./types/dataset";

const APP_SECTION_ROUTES: NavSection[] = [
  "overview",
  "datasets",
  "analysis",
  "insights",
  "preparation",
  "ml",
  "agent",
  "verification",
  "reports",
  "settings",
];

function parseAppRoute(pathname: string): { view: "landing" | "workspace"; section: NavSection } {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/app") {
    return { view: "workspace", section: "overview" };
  }
  if (clean.startsWith("/app/")) {
    const slug = clean.slice(5) as NavSection;
    if (APP_SECTION_ROUTES.includes(slug)) {
      return { view: "workspace", section: slug };
    }
    return { view: "workspace", section: "overview" };
  }
  return { view: "landing", section: "overview" };
}

function sectionToPath(section: NavSection): string {
  return section === "overview" ? "/app" : `/app/${section}`;
}

export function App() {
  const initialRoute = useMemo(() => parseAppRoute(window.location.pathname), []);
  const [appView, setAppView] = useState<"landing" | "workspace">(initialRoute.view);
  const [activeSection, setActiveSection] = useState<NavSection>(initialRoute.section);
  const [datasetSubTab, setDatasetSubTab] = useState<DatasetSubTab>("workspace");

  const navigateToSection = useCallback((section: NavSection) => {
    setAppView("workspace");
    setActiveSection(section);
    const nextPath = sectionToPath(section);
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, "", nextPath);
    }
  }, []);

  const returnToLanding = useCallback(() => {
    setAppView("landing");
    if (window.location.pathname !== "/") {
      window.history.pushState({}, "", "/");
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseAppRoute(window.location.pathname);
      setAppView(parsed.view);
      if (parsed.view === "workspace") {
        setActiveSection(parsed.section);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [apiHealthy, setApiHealthy] = useState<boolean | null>(null);
  const [workspaceSummary, setWorkspaceSummary] = useState<WorkspaceSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [recentDatasets, setRecentDatasets] = useState<DatasetListItem[]>([]);
  const [recentLoading, setRecentLoading] = useState(true);
  const [recentError, setRecentError] = useState<string | null>(null);
  const [maxUploadMb, setMaxUploadMb] = useState(25);

  const [activeDatasetId, setActiveDatasetId] = useState<string | null>(null);
  const [overview, setOverview] = useState<DatasetOverview | null>(null);
  const [preview, setPreview] = useState<DatasetPreviewResponse | null>(null);
  const [profile, setProfile] = useState<DatasetProfile | null>(null);
  const [quality, setQuality] = useState<DatasetQuality | null>(null);

  const [datasetLoading, setDatasetLoading] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<number>(() => {
    const saved = Number(window.localStorage.getItem("varianalyst_page_size"));
    return [10, 15, 25, 50].includes(saved) ? saved : 15;
  });

  // Phase 3 state
  const [analysisReport, setAnalysisReport] = useState<AnalysisReport | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisRunning, setAnalysisRunning] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  // Phase 4 state
  const [cleaningRecs, setCleaningRecs] = useState<CleaningRecommendations | null>(null);
  const [cleaningReport, setCleaningReport] = useState<CleaningReport | null>(null);
  const [preparedPreview, setPreparedPreview] = useState<DatasetPreviewResponse | null>(null);
  const [cleaningLoading, setCleaningLoading] = useState(false);
  const [cleaningRunning, setCleaningRunning] = useState(false);
  const [preparedPreviewLoading, setPreparedPreviewLoading] = useState(false);
  const [cleaningError, setCleaningError] = useState<string | null>(null);

  // Phase 5 state (Machine Learning)
  const [mlUsePrepared, setMlUsePrepared] = useState(true);
  const [mlRecs, setMlRecs] = useState<MLRecommendations | null>(null);
  const [mlExperiments, setMlExperiments] = useState<MLExperimentListResponse | null>(null);
  const [mlReport, setMlReport] = useState<MLExperimentReport | null>(null);
  const [mlLoading, setMlLoading] = useState(false);
  const [mlTraining, setMlTraining] = useState(false);
  const [mlError, setMlError] = useState<string | null>(null);

  // Phase 6 state (Evidence Verification)
  const [verReport, setVerReport] = useState<VerificationReport | null>(null);
  const [verHistory, setVerHistory] = useState<VerificationHistoryResponse | null>(null);
  const [verEvidence, setVerEvidence] = useState<EvidenceRegistryResponse | null>(null);
  const [verLoading, setVerLoading] = useState(false);
  const [verRunning, setVerRunning] = useState(false);
  const [verError, setVerError] = useState<string | null>(null);

  // Phase 7 state (AI Agent)
  const [agentTools, setAgentTools] = useState<AgentToolsResponse | null>(null);
  const [agentPlan, setAgentPlan] = useState<WorkflowPlan | null>(null);
  const [agentWorkflows, setAgentWorkflows] = useState<WorkflowListResponse | null>(null);
  const [activeWorkflow, setActiveWorkflow] = useState<WorkflowStateRecord | null>(null);
  const [agentLoading, setAgentLoading] = useState(false);
  const [agentPlanning, setAgentPlanning] = useState(false);
  const [agentRunning, setAgentRunning] = useState(false);
  const [agentError, setAgentError] = useState<string | null>(null);

  // Session notifications & toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [notifications, setNotifications] = useState<ToastItem[]>([]);

  const pushToast = useCallback(
    (type: ToastItem["type"], title: string, description?: string) => {
      const item: ToastItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type,
        title,
        description,
        timestamp: new Date().toISOString(),
      };
      setToasts((prev) => [item, ...prev].slice(0, 4));
      setNotifications((prev) => [item, ...prev].slice(0, 15));
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== item.id));
      }, 5000);
    },
    []
  );

  const refreshGlobalState = useCallback(async () => {
    setSummaryLoading(true);
    setRecentLoading(true);
    setSummaryError(null);
    setRecentError(null);

    try {
      const [healthRes, wsRes, listRes] = await Promise.allSettled([
        fetchHealthStatus(),
        fetchWorkspaceSummary(),
        fetchRecentDatasets(),
      ]);

      setApiHealthy(healthRes.status === "fulfilled" && healthRes.value.status === "healthy");

      if (wsRes.status === "fulfilled") {
        setWorkspaceSummary(wsRes.value);
      } else {
        setSummaryError(
          wsRes.reason instanceof Error
            ? wsRes.reason.message
            : "Failed to load workspace summary."
        );
      }

      if (listRes.status === "fulfilled") {
        setRecentDatasets(listRes.value.datasets);
        if (typeof listRes.value.max_upload_mb === "number") {
          setMaxUploadMb(listRes.value.max_upload_mb);
        }
      } else {
        setRecentError(
          listRes.reason instanceof Error
            ? listRes.reason.message
            : "Failed to load recent datasets."
        );
      }
    } finally {
      setSummaryLoading(false);
      setRecentLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshGlobalState();
  }, [refreshGlobalState]);

  const loadPhase3ForDataset = useCallback(async (datasetId: string) => {
    setAnalysisLoading(true);
    setAnalysisError(null);
    try {
      const report = await fetchDatasetAnalysis(datasetId);
      setAnalysisReport(report);
    } catch (err) {
      setAnalysisReport(null);
      setAnalysisError(
        err instanceof Error ? err.message : "Failed to load analysis report."
      );
    } finally {
      setAnalysisLoading(false);
    }
  }, []);

  const loadPhase5ForDataset = useCallback(async (mlTargetDatasetId: string) => {
    setMlLoading(true);
    setMlError(null);
    try {
      const [recs, expList] = await Promise.all([
        fetchMlRecommendations(mlTargetDatasetId),
        fetchMlExperiments(mlTargetDatasetId),
      ]);
      setMlRecs(recs);
      setMlExperiments(expList);

      if (expList.experiments.length > 0) {
        try {
          const evalRep = await fetchMlEvaluation(
            mlTargetDatasetId,
            expList.experiments[0].experiment_id
          );
          setMlReport(evalRep);
        } catch (err) {
          if (err instanceof ApiError && err.status === 404) {
            setMlReport(null);
          } else {
            throw err;
          }
        }
      } else {
        setMlReport(null);
      }
    } catch (err) {
      setMlError(
        err instanceof Error ? err.message : "Failed to load ML recommendations."
      );
    } finally {
      setMlLoading(false);
    }
  }, []);

  const loadPhase4ForDataset = useCallback(
    async (datasetId: string) => {
      setCleaningLoading(true);
      setCleaningError(null);
      try {
        const recs = await fetchCleaningRecommendations(datasetId);
        setCleaningRecs(recs);

        try {
          const rep = await fetchCleaningReport(datasetId);
          setCleaningReport(rep);
          const prepPrev = await fetchPreparedPreview(
            datasetId,
            1,
            pageSize,
            rep.prepared_dataset_id
          );
          setPreparedPreview(prepPrev);
          if (mlUsePrepared) {
            void loadPhase5ForDataset(rep.prepared_dataset_id);
          }
        } catch (err) {
          if (err instanceof ApiError && err.status === 404) {
            setCleaningReport(null);
            setPreparedPreview(null);
          } else {
            throw err;
          }
        }
      } catch (err) {
        setCleaningError(
          err instanceof Error ? err.message : "Failed to load data preparation state."
        );
      } finally {
        setCleaningLoading(false);
      }
    },
    [loadPhase5ForDataset, mlUsePrepared, pageSize]
  );

  const loadPhase6ForDataset = useCallback(async (datasetId: string) => {
    setVerLoading(true);
    setVerError(null);
    try {
      const hist = await fetchVerificationHistory(datasetId);
      setVerHistory(hist);
      if (hist.history.length > 0) {
        const [latest, ev] = await Promise.all([
          fetchLatestVerification(datasetId),
          fetchEvidenceRegistry(datasetId),
        ]);
        setVerReport(latest);
        setVerEvidence(ev);
      } else {
        setVerReport(null);
        setVerEvidence(null);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setVerReport(null);
        setVerEvidence(null);
      } else {
        setVerError(
          err instanceof Error ? err.message : "Failed to load verification state."
        );
      }
    } finally {
      setVerLoading(false);
    }
  }, []);

  const loadPhase7ForDataset = useCallback(async (datasetId: string) => {
    setAgentLoading(true);
    setAgentError(null);
    try {
      const [toolsRes, wfRes] = await Promise.all([
        fetchAgentTools(),
        fetchAgentWorkflows(datasetId),
      ]);
      setAgentTools(toolsRes);
      setAgentWorkflows(wfRes);
      if (wfRes.workflows.length > 0) {
        const latestState = await fetchAgentWorkflowState(
          datasetId,
          wfRes.workflows[0].workflow_id
        );
        setActiveWorkflow(latestState);
      } else {
        setActiveWorkflow(null);
      }
    } catch (err) {
      setAgentError(
        err instanceof Error ? err.message : "Failed to load AI agent workspace."
      );
    } finally {
      setAgentLoading(false);
    }
  }, []);

  const loadDatasetById = useCallback(
    async (
      datasetId: string,
      targetSection?: NavSection,
      targetSubTab?: DatasetSubTab
    ) => {
      setDatasetLoading(true);
      setPreviewError(null);
      setActiveDatasetId(datasetId);
      setAnalysisReport(null);
      setCleaningReport(null);
      setPreparedPreview(null);
      setMlRecs(null);
      setMlExperiments(null);
      setMlReport(null);
      setVerReport(null);
      setVerHistory(null);
      setVerEvidence(null);
      setAgentPlan(null);
      setAgentWorkflows(null);
      setActiveWorkflow(null);

      try {
        const [ov, pv, pf, ql] = await Promise.all([
          fetchDatasetOverview(datasetId),
          fetchDatasetPreview(datasetId, 1, pageSize),
          fetchDatasetProfile(datasetId),
          fetchDatasetQuality(datasetId),
        ]);
        setOverview(ov);
        setPreview(pv);
        setProfile(pf);
        setQuality(ql);

        if (targetSection) navigateToSection(targetSection);
        if (targetSubTab) setDatasetSubTab(targetSubTab);

        // Load Phases 3-7 state in parallel in background
        void loadPhase3ForDataset(datasetId);
        void loadPhase4ForDataset(datasetId);
        void loadPhase5ForDataset(datasetId);
        void loadPhase6ForDataset(datasetId);
        void loadPhase7ForDataset(datasetId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to load dataset.";
        pushToast("error", "Dataset Load Failed", msg);
      } finally {
        setDatasetLoading(false);
      }
    },
    [
      loadPhase3ForDataset,
      loadPhase4ForDataset,
      loadPhase5ForDataset,
      loadPhase6ForDataset,
      loadPhase7ForDataset,
      navigateToSection,
      pageSize,
      pushToast,
    ]
  );

  const handleUploadFile = useCallback(
    async (
      file: File,
      onProgress: (percent: number) => void
    ): Promise<UploadDatasetResponse> => {
      const result = await uploadDataset(file, onProgress);
      pushToast(
        "success",
        "Dataset Ingested",
        `${result.dataset_name} (${result.summary.row_count}×${result.summary.column_count})`
      );
      await Promise.all([refreshGlobalState(), loadDatasetById(result.dataset_id)]);
      return result;
    },
    [loadDatasetById, pushToast, refreshGlobalState]
  );

  const handlePageChange = useCallback(
    async (nextPage: number) => {
      if (!activeDatasetId) return;
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const nextPreview = await fetchDatasetPreview(activeDatasetId, nextPage, pageSize);
        setPreview(nextPreview);
      } catch (err) {
        setPreviewError(
          err instanceof Error ? err.message : "Failed to load preview page."
        );
      } finally {
        setPreviewLoading(false);
      }
    },
    [activeDatasetId, pageSize]
  );

  const handlePageSizeChange = useCallback(
    async (nextSize: number) => {
      setPageSize(nextSize);
      window.localStorage.setItem("varianalyst_page_size", String(nextSize));
      if (!activeDatasetId) return;
      setPreviewLoading(true);
      try {
        const nextPreview = await fetchDatasetPreview(activeDatasetId, 1, nextSize);
        setPreview(nextPreview);
      } finally {
        setPreviewLoading(false);
      }
    },
    [activeDatasetId]
  );

  const handleRunAnalysis = useCallback(async () => {
    if (!activeDatasetId) return;
    setAnalysisRunning(true);
    setAnalysisError(null);
    try {
      const report = await runDatasetAnalysis(activeDatasetId, true);
      setAnalysisReport(report);
      pushToast(
        "success",
        "Analysis Completed",
        `${report.automated_insights.length} insight(s) generated for ${report.dataset_overview.dataset_name}.`
      );
      void refreshGlobalState();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Analysis execution failed.";
      setAnalysisError(msg);
      pushToast("error", "Analysis Failed", msg);
    } finally {
      setAnalysisRunning(false);
    }
  }, [activeDatasetId, pushToast, refreshGlobalState]);

  const handleRunCleaning = useCallback(
    async (payload: CleaningPipelineRequestPayload) => {
      if (!activeDatasetId) return;
      setCleaningRunning(true);
      setCleaningError(null);
      try {
        const report = await runCleaningPipeline(activeDatasetId, payload);
        setCleaningReport(report);
        const prepPrev = await fetchPreparedPreview(
          activeDatasetId,
          1,
          pageSize,
          report.prepared_dataset_id
        );
        setPreparedPreview(prepPrev);
        pushToast(
          "success",
          "Prepared Dataset Ready",
          `${report.prepared_dataset_name} (${report.rows_after} rows, ${report.missing_values_after} missing)`
        );
        void refreshGlobalState();
        void loadPhase5ForDataset(
          mlUsePrepared ? report.prepared_dataset_id : activeDatasetId
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Cleaning pipeline failed.";
        setCleaningError(msg);
        pushToast("error", "Cleaning Failed", msg);
      } finally {
        setCleaningRunning(false);
      }
    },
    [activeDatasetId, loadPhase5ForDataset, mlUsePrepared, pageSize, pushToast, refreshGlobalState]
  );

  const effectiveMlDatasetId =
    mlUsePrepared && cleaningReport?.prepared_dataset_id
      ? cleaningReport.prepared_dataset_id
      : activeDatasetId;

  const handleToggleMlSource = useCallback(
    (usePrepared: boolean) => {
      setMlUsePrepared(usePrepared);
      if (activeDatasetId) {
        const targetId =
          usePrepared && cleaningReport?.prepared_dataset_id
            ? cleaningReport.prepared_dataset_id
            : activeDatasetId;
        void loadPhase5ForDataset(targetId);
      }
    },
    [activeDatasetId, cleaningReport?.prepared_dataset_id, loadPhase5ForDataset]
  );

  const handleTrainMl = useCallback(
    async (payload: MLTrainRequestPayload) => {
      if (!effectiveMlDatasetId) return;
      setMlTraining(true);
      setMlError(null);
      try {
        const report = await trainMlModels(effectiveMlDatasetId, payload);
        setMlReport(report);
        const expList = await fetchMlExperiments(effectiveMlDatasetId);
        setMlExperiments(expList);
        pushToast(
          "success",
          "ML Training Completed",
          `Best model: ${report.comparison.best_model_name} (${report.comparison.primary_metric}: ${report.comparison.best_model_score ?? "—"})`
        );
        void refreshGlobalState();
      } catch (err) {
        const msg = err instanceof Error ? err.message : "ML training failed.";
        setMlError(msg);
        pushToast("error", "ML Training Failed", msg);
      } finally {
        setMlTraining(false);
      }
    },
    [effectiveMlDatasetId, pushToast, refreshGlobalState]
  );

  const handleSelectMlExperiment = useCallback(
    async (experimentId: string) => {
      if (!effectiveMlDatasetId) return;
      setMlLoading(true);
      setMlError(null);
      try {
        const report = await fetchMlEvaluation(effectiveMlDatasetId, experimentId);
        setMlReport(report);
      } catch (err) {
        setMlError(err instanceof Error ? err.message : "Failed to load experiment.");
      } finally {
        setMlLoading(false);
      }
    },
    [effectiveMlDatasetId]
  );

  const handleRunVerification = useCallback(async () => {
    if (!activeDatasetId) return;
    setVerRunning(true);
    setVerError(null);
    try {
      const report = await runDatasetVerification(activeDatasetId);
      setVerReport(report);
      const [hist, ev] = await Promise.all([
        fetchVerificationHistory(activeDatasetId),
        fetchEvidenceRegistry(activeDatasetId, report.verification_id),
      ]);
      setVerHistory(hist);
      setVerEvidence(ev);
      pushToast(
        report.overall_status === "FAIL" ? "error" : "success",
        `Verification ${report.overall_status}`,
        `${report.passed_checks}/${report.total_checks} checks passed · ${report.evidence_references.length} evidence item(s)`
      );
      void refreshGlobalState();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Verification audit failed.";
      setVerError(msg);
      pushToast("error", "Verification Failed", msg);
    } finally {
      setVerRunning(false);
    }
  }, [activeDatasetId, pushToast, refreshGlobalState]);

  const handleSelectVerification = useCallback(
    async (verificationId: string) => {
      if (!activeDatasetId) return;
      setVerLoading(true);
      setVerError(null);
      try {
        const [rep, ev] = await Promise.all([
          fetchVerificationById(activeDatasetId, verificationId),
          fetchEvidenceRegistry(activeDatasetId, verificationId),
        ]);
        setVerReport(rep);
        setVerEvidence(ev);
      } catch (err) {
        setVerError(err instanceof Error ? err.message : "Failed to load verification report.");
      } finally {
        setVerLoading(false);
      }
    },
    [activeDatasetId]
  );

  const handlePlanAgent = useCallback(
    async (payload: AgentPlanRequestPayload) => {
      if (!activeDatasetId) return;
      setAgentPlanning(true);
      setAgentError(null);
      try {
        const plan = await planAgentWorkflow(activeDatasetId, payload);
        setAgentPlan(plan);
        pushToast(
          "info",
          "Execution Plan Generated",
          `${plan.steps.length} step(s) staged (${plan.detected_intents.join(", ")})`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to generate execution plan.";
        setAgentError(msg);
        pushToast("error", "Planning Failed", msg);
      } finally {
        setAgentPlanning(false);
      }
    },
    [activeDatasetId, pushToast]
  );

  const handleRunAgent = useCallback(
    async (payload: AgentPlanRequestPayload, existingWorkflowId?: string | null) => {
      if (!activeDatasetId) return;
      setAgentRunning(true);
      setAgentError(null);
      try {
        const runRes = await runAgentWorkflow(activeDatasetId, {
          ...payload,
          workflow_id: existingWorkflowId ?? undefined,
        });
        const [wfState, wfList] = await Promise.all([
          fetchAgentWorkflowState(activeDatasetId, runRes.workflow_id),
          fetchAgentWorkflows(activeDatasetId),
        ]);
        setActiveWorkflow(wfState);
        setAgentWorkflows(wfList);
        pushToast(
          runRes.status === "failed" ? "error" : "success",
          `Agent Workflow ${runRes.status}`,
          `${runRes.results.completed_steps.length} step(s) completed (${runRes.progress_percentage}%)`
        );
        // Refresh global counts & downstream phase reports produced by agent
        void refreshGlobalState();
        void loadPhase3ForDataset(activeDatasetId);
        void loadPhase4ForDataset(activeDatasetId);
        void loadPhase5ForDataset(activeDatasetId);
        void loadPhase6ForDataset(activeDatasetId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Agent execution failed.";
        setAgentError(msg);
        pushToast("error", "Agent Run Failed", msg);
      } finally {
        setAgentRunning(false);
      }
    },
    [
      activeDatasetId,
      loadPhase3ForDataset,
      loadPhase4ForDataset,
      loadPhase5ForDataset,
      loadPhase6ForDataset,
      pushToast,
      refreshGlobalState,
    ]
  );

  const handleCancelAgent = useCallback(
    async (workflowId: string) => {
      if (!activeDatasetId) return;
      try {
        const updated = await cancelAgentWorkflow(activeDatasetId, workflowId);
        setActiveWorkflow(updated);
        pushToast("info", "Workflow Cancelled", `Workflow ${workflowId.slice(0, 10)} stopped.`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to cancel workflow.";
        setAgentError(msg);
      }
    },
    [activeDatasetId, pushToast]
  );

  const handleSelectAgentWorkflow = useCallback(
    async (workflowId: string) => {
      if (!activeDatasetId) return;
      try {
        const state = await fetchAgentWorkflowState(activeDatasetId, workflowId);
        setActiveWorkflow(state);
      } catch (err) {
        setAgentError(err instanceof Error ? err.message : "Failed to load workflow state.");
      }
    },
    [activeDatasetId]
  );

  const handlePagePreparedPreview = useCallback(
    async (nextPage: number) => {
      if (!activeDatasetId || !cleaningReport) return;
      setPreparedPreviewLoading(true);
      try {
        const prepPrev = await fetchPreparedPreview(
          activeDatasetId,
          nextPage,
          pageSize,
          cleaningReport.prepared_dataset_id
        );
        setPreparedPreview(prepPrev);
      } finally {
        setPreparedPreviewLoading(false);
      }
    },
    [activeDatasetId, cleaningReport, pageSize]
  );

  // Search modal results across datasets and active columns
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchedDatasets = recentDatasets.filter(
      (d) =>
        !q ||
        d.dataset_name.toLowerCase().includes(q) ||
        d.dataset_id.toLowerCase().includes(q)
    );
    const matchedColumns = (profile?.columns ?? []).filter(
      (c) => !q || c.name.toLowerCase().includes(q) || c.dtype.toLowerCase().includes(q)
    );
    return { matchedDatasets, matchedColumns };
  }, [profile?.columns, recentDatasets, searchQuery]);

  if (appView === "landing") {
    return (
      <LandingPage
        apiHealthy={apiHealthy}
        onEnterWorkspace={(section = "overview") => navigateToSection(section)}
      />
    );
  }

  return (
    <div className="relative min-h-screen bg-[var(--va-bg)] text-[var(--va-text)]">
      <AmbientBackdrop />
      <div className="relative z-10 flex min-h-screen">
        <Sidebar
          activeSection={activeSection}
          onSelectSection={navigateToSection}
          onReturnHome={returnToLanding}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          activeDatasetName={overview?.dataset_name}
          insightsCount={analysisReport?.automated_insights.length}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar
            activeSection={activeSection}
            activeDatasetId={activeDatasetId}
            activeDatasetName={overview?.dataset_name}
            datasets={recentDatasets}
            apiHealthy={apiHealthy}
            notifications={notifications}
            onSelectDataset={(id) => void loadDatasetById(id)}
            onOpenSearch={() => setSearchOpen(true)}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onClearNotifications={() => setNotifications([])}
          />

          <main className="va-subtle-grid flex-1 px-4 py-6 sm:px-6 lg:px-8">
            {datasetLoading && !(activeSection === "datasets" && datasetSubTab === "workspace") ? (
              <div className="mx-auto max-w-7xl">
                <SkeletonCards count={4} />
              </div>
            ) : (
              <div key={activeSection} className="va-page-enter">
              {activeSection === "overview" && (
                <DashboardScreen
                  summary={workspaceSummary}
                  loading={summaryLoading}
                  error={summaryError}
                  activeOverview={overview}
                  activeAnalysis={analysisReport}
                  activeCleaning={cleaningReport}
                  activeMlExperiment={mlReport}
                  activeVerification={verReport}
                  activeWorkflow={activeWorkflow}
                  onRetry={() => void refreshGlobalState()}
                  onNavigate={navigateToSection}
                  onSelectDataset={(id, sec) =>
                    void loadDatasetById(id, sec || "datasets", sec === "datasets" ? "overview" : undefined)
                  }
                />
              )}

              {activeSection === "datasets" && (
                <DatasetsPage
                  activeSubTab={datasetSubTab}
                  onChangeSubTab={setDatasetSubTab}
                  recentDatasets={recentDatasets}
                  recentLoading={recentLoading}
                  recentError={recentError}
                  maxUploadMb={maxUploadMb}
                  activeDatasetId={activeDatasetId}
                  overview={overview}
                  preview={preview}
                  profile={profile}
                  quality={quality}
                  previewLoading={previewLoading}
                  previewError={previewError}
                  pageSize={pageSize}
                  onRefreshRecent={() => void refreshGlobalState()}
                  onUploadFile={handleUploadFile}
                  onSelectDataset={(id) => void loadDatasetById(id, "datasets", "overview")}
                  onPageChange={(p) => void handlePageChange(p)}
                  onPageSizeChange={(s) => void handlePageSizeChange(s)}
                  onRunAnalysisShortcut={() => navigateToSection("analysis")}
                />
              )}

              {activeSection === "analysis" && (
                <AnalysisScreen
                  overview={overview}
                  report={analysisReport}
                  loading={analysisLoading}
                  running={analysisRunning}
                  error={analysisError}
                  onRunAnalysis={() => void handleRunAnalysis()}
                  onRetry={() => activeDatasetId && void loadPhase3ForDataset(activeDatasetId)}
                  onGoToDatasets={() => navigateToSection("datasets")}
                />
              )}

              {activeSection === "insights" && (
                <InsightsScreen
                  overview={overview}
                  report={analysisReport}
                  running={analysisRunning}
                  onRunAnalysis={() => void handleRunAnalysis()}
                  onGoToDatasets={() => navigateToSection("datasets")}
                />
              )}

              {activeSection === "preparation" && (
                <PreparationScreen
                  overview={overview}
                  profile={profile}
                  recommendations={cleaningRecs}
                  report={cleaningReport}
                  preparedPreview={preparedPreview}
                  loading={cleaningLoading}
                  running={cleaningRunning}
                  previewLoading={preparedPreviewLoading}
                  error={cleaningError}
                  onRunCleaning={handleRunCleaning}
                  onPagePreparedPreview={(p) => void handlePagePreparedPreview(p)}
                  onRetry={() => activeDatasetId && void loadPhase4ForDataset(activeDatasetId)}
                  onGoToDatasets={() => navigateToSection("datasets")}
                />
              )}

              {activeSection === "ml" && (
                <MachineLearningScreen
                  overview={overview}
                  recommendations={mlRecs}
                  experiments={mlExperiments}
                  experimentReport={mlReport}
                  usePreparedSource={mlUsePrepared}
                  loading={mlLoading}
                  training={mlTraining}
                  error={mlError}
                  onToggleSource={handleToggleMlSource}
                  onRefresh={() =>
                    effectiveMlDatasetId && void loadPhase5ForDataset(effectiveMlDatasetId)
                  }
                  onTrain={handleTrainMl}
                  onSelectExperiment={handleSelectMlExperiment}
                  onGoToDatasets={() => navigateToSection("datasets")}
                />
              )}

              {activeSection === "agent" && (
                <AgentScreen
                  overview={overview}
                  profile={profile}
                  tools={agentTools}
                  plan={agentPlan}
                  workflows={agentWorkflows}
                  activeWorkflow={activeWorkflow}
                  loading={agentLoading}
                  planning={agentPlanning}
                  running={agentRunning}
                  error={agentError}
                  onPlan={handlePlanAgent}
                  onRun={handleRunAgent}
                  onCancelWorkflow={handleCancelAgent}
                  onSelectWorkflow={handleSelectAgentWorkflow}
                  onRefresh={() => activeDatasetId && void loadPhase7ForDataset(activeDatasetId)}
                  onGoToDatasets={() => navigateToSection("datasets")}
                />
              )}

              {activeSection === "verification" && (
                <VerificationScreen
                  overview={overview}
                  report={verReport}
                  history={verHistory}
                  evidence={verEvidence}
                  loading={verLoading}
                  running={verRunning}
                  error={verError}
                  onRunVerification={handleRunVerification}
                  onRefresh={() => activeDatasetId && void loadPhase6ForDataset(activeDatasetId)}
                  onSelectVerification={handleSelectVerification}
                  onGoToDatasets={() => navigateToSection("datasets")}
                />
              )}

              {activeSection === "reports" && (
                <ReportsScreen
                  overview={overview}
                  profile={profile}
                  quality={quality}
                  analysis={analysisReport}
                  cleaningReport={cleaningReport}
                  mlExperiment={mlReport}
                  verificationReport={verReport}
                  workflowReport={activeWorkflow}
                  onGoToDatasets={() => navigateToSection("datasets")}
                />
              )}

              {activeSection === "settings" && (
                <SettingsScreen
                  summary={workspaceSummary}
                  pageSize={pageSize}
                  onChangePageSize={(s) => void handlePageSizeChange(s)}
                />
              )}
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Functional Search Modal */}
      <Modal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        title="Search Workspace"
        subtitle="Filter uploaded datasets and columns in the active dataset"
      >
        <div className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 va-text-muted" />
            <TextInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Type a dataset name or column name..."
              className="pl-9"
              autoFocus
            />
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider va-text-muted">
              Datasets ({searchResults.matchedDatasets.length})
            </p>
            {searchResults.matchedDatasets.length === 0 ? (
              <p className="text-xs va-text-muted">No matching datasets.</p>
            ) : (
              <div className="space-y-1.5">
                {searchResults.matchedDatasets.slice(0, 5).map((ds) => (
                  <button
                    key={ds.dataset_id}
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      void loadDatasetById(ds.dataset_id, "datasets", "overview");
                    }}
                    className="flex w-full items-center justify-between rounded-xl border va-border va-elevated px-3 py-2 text-left text-xs hover:border-violet-500/45"
                  >
                    <span className="font-medium text-slate-100">{ds.dataset_name}</span>
                    <Badge variant="cyan" mono>
                      {ds.row_count}×{ds.column_count}
                    </Badge>
                  </button>
                ))}
              </div>
            )}
          </div>

          {profile && (
            <div className="space-y-2 border-t va-border pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider va-text-muted">
                Columns in {profile.dataset_name} ({searchResults.matchedColumns.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {searchResults.matchedColumns.slice(0, 12).map((col) => (
                  <button
                    key={col.name}
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      navigateToSection("datasets");
                      setDatasetSubTab("columns");
                    }}
                    className="rounded-lg border va-border va-elevated px-2.5 py-1 font-mono text-[11px] text-slate-200 hover:border-cyan-500/45"
                  >
                    {col.name} <span className="va-text-muted">({col.inferred_kind})</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>

      <ToastViewport
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}

export default App;
