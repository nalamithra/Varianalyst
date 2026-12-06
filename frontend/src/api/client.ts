import type {
  AgentPlanRequestPayload,
  AgentRunRequestPayload,
  AgentToolsResponse,
  AnalysisReport,
  CleaningPipelineRequestPayload,
  CleaningRecommendations,
  CleaningReport,
  DatasetListResponse,
  DatasetOverview,
  DatasetPreviewResponse,
  DatasetProfile,
  DatasetQuality,
  EvidenceRegistryResponse,
  MLComparisonResponse,
  MLExperimentListResponse,
  MLExperimentReport,
  MLModelDetail,
  MLRecommendations,
  MLTrainRequestPayload,
  UploadDatasetResponse,
  VerificationHistoryResponse,
  VerificationReport,
  WorkflowListResponse,
  WorkflowPlan,
  WorkflowRunResponse,
  WorkflowStateRecord,
  WorkflowAggregatedResults,
  WorkspaceSummary,
} from "../types/dataset";

const EXPLICIT_API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();

export const API_BASE_URL = EXPLICIT_API_BASE_URL
  ? EXPLICIT_API_BASE_URL.replace(/\/+$/, "")
  : import.meta.env.MODE === "test"
    ? "http://127.0.0.1:8000"
    : "";

export class ApiError extends Error {
  status: number;
  errorCode?: string;

  constructor(status: number, message: string, errorCode?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.errorCode = errorCode;
  }
}

const DEFAULT_TIMEOUT_MS = 30_000;
const LONG_TIMEOUT_MS = 120_000;

async function requestJson<T>(
  path: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<T> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, signal: externalSignal, ...fetchInit } = init ?? {};
  const controller = new AbortController();
  const timeoutHandle = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...fetchInit,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError(
        408,
        `Request to ${path} timed out or was cancelled after ${Math.round(timeoutMs / 1000)}s.`,
        "REQUEST_TIMEOUT"
      );
    }
    throw new ApiError(
      0,
      `Unable to reach the Varianalyst backend at ${API_BASE_URL || window.location.origin}. Ensure the FastAPI server is running.`,
      "NETWORK_ERROR"
    );
  } finally {
    globalThis.clearTimeout(timeoutHandle);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const errBody = payload as { detail?: string; error_code?: string } | null;
    throw new ApiError(
      response.status,
      errBody?.detail || `Request failed with status ${response.status}`,
      errBody?.error_code
    );
  }

  return payload as T;
}

/* ---------------- Workspace & Health ---------------- */

export function fetchWorkspaceSummary(): Promise<WorkspaceSummary> {
  return requestJson<WorkspaceSummary>("/api/workspace/summary");
}

export function fetchHealthStatus(): Promise<{ status: string; application: string }> {
  return requestJson<{ status: string; application: string }>("/health");
}

/* ---------------- Phase 2: Dataset Ingestion & Inspection ---------------- */

export function fetchRecentDatasets(): Promise<DatasetListResponse> {
  return requestJson<DatasetListResponse>("/api/datasets");
}

export function fetchDatasetOverview(datasetId: string): Promise<DatasetOverview> {
  return requestJson<DatasetOverview>(`/api/datasets/${encodeURIComponent(datasetId)}`);
}

export function fetchDatasetPreview(
  datasetId: string,
  page = 1,
  pageSize = 15
): Promise<DatasetPreviewResponse> {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  return requestJson<DatasetPreviewResponse>(
    `/api/datasets/${encodeURIComponent(datasetId)}/preview?${params.toString()}`
  );
}

export function fetchDatasetProfile(datasetId: string): Promise<DatasetProfile> {
  return requestJson<DatasetProfile>(`/api/datasets/${encodeURIComponent(datasetId)}/profile`);
}

export function fetchDatasetQuality(datasetId: string): Promise<DatasetQuality> {
  return requestJson<DatasetQuality>(`/api/datasets/${encodeURIComponent(datasetId)}/quality`);
}

export function uploadDataset(
  file: File,
  onProgress?: (percent: number) => void
): Promise<UploadDatasetResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE_URL}/api/datasets/upload`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(percent);
      }
    };

    xhr.onload = () => {
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(xhr.responseText);
      } catch {
        parsed = null;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(parsed as UploadDatasetResponse);
      } else {
        const errBody = parsed as { detail?: string; error_code?: string } | null;
        reject(
          new ApiError(
            xhr.status,
            errBody?.detail || `Upload failed with status ${xhr.status}.`,
            errBody?.error_code
          )
        );
      }
    };

    xhr.onerror = () => {
      reject(
        new ApiError(
          0,
          `Network error while uploading to ${API_BASE_URL}. Ensure the FastAPI server is running.`,
          "NETWORK_ERROR"
        )
      );
    };

    const formData = new FormData();
    formData.append("file", file);
    xhr.send(formData);
  });
}

/* ---------------- Phase 3: Autonomous Analysis ---------------- */

export function runDatasetAnalysis(datasetId: string, force = true): Promise<AnalysisReport> {
  return requestJson<AnalysisReport>(
    `/api/datasets/${encodeURIComponent(datasetId)}/analysis/run?force=${force}`,
    { method: "POST" }
  );
}

export function fetchDatasetAnalysis(datasetId: string): Promise<AnalysisReport> {
  return requestJson<AnalysisReport>(
    `/api/datasets/${encodeURIComponent(datasetId)}/analysis`
  );
}

/* ---------------- Phase 4: Data Cleaning & Preparation ---------------- */

export function fetchCleaningRecommendations(datasetId: string): Promise<CleaningRecommendations> {
  return requestJson<CleaningRecommendations>(
    `/api/datasets/${encodeURIComponent(datasetId)}/cleaning/recommendations`
  );
}

export function runCleaningPipeline(
  datasetId: string,
  payload: CleaningPipelineRequestPayload
): Promise<CleaningReport> {
  return requestJson<CleaningReport>(
    `/api/datasets/${encodeURIComponent(datasetId)}/cleaning/run`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
}

export function fetchCleaningReport(
  datasetId: string,
  preparedId?: string
): Promise<CleaningReport> {
  const qs = preparedId ? `?prepared_id=${encodeURIComponent(preparedId)}` : "";
  return requestJson<CleaningReport>(
    `/api/datasets/${encodeURIComponent(datasetId)}/cleaning/report${qs}`
  );
}

export function fetchPreparedPreview(
  datasetId: string,
  page = 1,
  pageSize = 15,
  preparedId?: string
): Promise<DatasetPreviewResponse> {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  if (preparedId) params.set("prepared_id", preparedId);
  return requestJson<DatasetPreviewResponse>(
    `/api/datasets/${encodeURIComponent(datasetId)}/cleaning/preview?${params.toString()}`
  );
}

export function getPreparedDownloadUrl(datasetId: string, preparedId?: string): string {
  const qs = preparedId ? `?prepared_id=${encodeURIComponent(preparedId)}` : "";
  return `${API_BASE_URL}/api/datasets/${encodeURIComponent(datasetId)}/cleaning/download${qs}`;
}

/* ---------------- Phase 5: Machine Learning ---------------- */

export function fetchMlRecommendations(datasetId: string): Promise<MLRecommendations> {
  return requestJson<MLRecommendations>(
    `/api/datasets/${encodeURIComponent(datasetId)}/ml/recommendations`
  );
}

export function trainMlModels(
  datasetId: string,
  payload: MLTrainRequestPayload
): Promise<MLExperimentReport> {
  return requestJson<MLExperimentReport>(
    `/api/datasets/${encodeURIComponent(datasetId)}/ml/train`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      timeoutMs: LONG_TIMEOUT_MS,
    }
  );
}

export function fetchMlExperiments(datasetId: string): Promise<MLExperimentListResponse> {
  return requestJson<MLExperimentListResponse>(
    `/api/datasets/${encodeURIComponent(datasetId)}/ml/experiments`
  );
}

export function fetchMlEvaluation(
  datasetId: string,
  experimentId?: string
): Promise<MLExperimentReport> {
  const qs = experimentId ? `?experiment_id=${encodeURIComponent(experimentId)}` : "";
  return requestJson<MLExperimentReport>(
    `/api/datasets/${encodeURIComponent(datasetId)}/ml/evaluation${qs}`
  );
}

export function fetchMlComparison(
  datasetId: string,
  experimentId?: string
): Promise<MLComparisonResponse> {
  const qs = experimentId ? `?experiment_id=${encodeURIComponent(experimentId)}` : "";
  return requestJson<MLComparisonResponse>(
    `/api/datasets/${encodeURIComponent(datasetId)}/ml/comparison${qs}`
  );
}

export function fetchMlModelDetail(
  datasetId: string,
  modelName: string,
  experimentId?: string
): Promise<MLModelDetail> {
  const qs = experimentId ? `?experiment_id=${encodeURIComponent(experimentId)}` : "";
  return requestJson<MLModelDetail>(
    `/api/datasets/${encodeURIComponent(datasetId)}/ml/models/${encodeURIComponent(modelName)}${qs}`
  );
}

export function getMlModelDownloadUrl(
  datasetId: string,
  modelName: string,
  experimentId?: string
): string {
  const qs = experimentId ? `?experiment_id=${encodeURIComponent(experimentId)}` : "";
  return `${API_BASE_URL}/api/datasets/${encodeURIComponent(datasetId)}/ml/models/${encodeURIComponent(modelName)}/download${qs}`;
}

/* ---------------- Phase 6: Evidence Verification ---------------- */

export function fetchLatestVerification(datasetId: string): Promise<VerificationReport> {
  return requestJson<VerificationReport>(
    `/api/datasets/${encodeURIComponent(datasetId)}/verification`
  );
}

export function runDatasetVerification(datasetId: string): Promise<VerificationReport> {
  return requestJson<VerificationReport>(
    `/api/datasets/${encodeURIComponent(datasetId)}/verification/run`,
    {
      method: "POST",
      timeoutMs: LONG_TIMEOUT_MS,
    }
  );
}

export function fetchVerificationHistory(
  datasetId: string
): Promise<VerificationHistoryResponse> {
  return requestJson<VerificationHistoryResponse>(
    `/api/datasets/${encodeURIComponent(datasetId)}/verification/history`
  );
}

export function fetchEvidenceRegistry(
  datasetId: string,
  verificationId?: string
): Promise<EvidenceRegistryResponse> {
  const qs = verificationId ? `?verification_id=${encodeURIComponent(verificationId)}` : "";
  return requestJson<EvidenceRegistryResponse>(
    `/api/datasets/${encodeURIComponent(datasetId)}/verification/evidence${qs}`
  );
}

export function fetchVerificationById(
  datasetId: string,
  verificationId: string
): Promise<VerificationReport> {
  return requestJson<VerificationReport>(
    `/api/datasets/${encodeURIComponent(datasetId)}/verification/${encodeURIComponent(verificationId)}`
  );
}

/* ---------------- Phase 7: Autonomous AI Agent ---------------- */

export function fetchAgentTools(): Promise<AgentToolsResponse> {
  return requestJson<AgentToolsResponse>("/api/agent/tools");
}

export function planAgentWorkflow(
  datasetId: string,
  payload: AgentPlanRequestPayload
): Promise<WorkflowPlan> {
  return requestJson<WorkflowPlan>(
    `/api/datasets/${encodeURIComponent(datasetId)}/agent/plan`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
}

export function runAgentWorkflow(
  datasetId: string,
  payload: AgentRunRequestPayload
): Promise<WorkflowRunResponse> {
  return requestJson<WorkflowRunResponse>(
    `/api/datasets/${encodeURIComponent(datasetId)}/agent/run`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      timeoutMs: LONG_TIMEOUT_MS,
    }
  );
}

export function fetchAgentWorkflows(datasetId: string): Promise<WorkflowListResponse> {
  return requestJson<WorkflowListResponse>(
    `/api/datasets/${encodeURIComponent(datasetId)}/agent/workflows`
  );
}

export function fetchAgentWorkflowState(
  datasetId: string,
  workflowId: string
): Promise<WorkflowStateRecord> {
  return requestJson<WorkflowStateRecord>(
    `/api/datasets/${encodeURIComponent(datasetId)}/agent/workflows/${encodeURIComponent(workflowId)}`
  );
}

export function fetchAgentWorkflowResults(
  datasetId: string,
  workflowId: string
): Promise<WorkflowAggregatedResults> {
  return requestJson<WorkflowAggregatedResults>(
    `/api/datasets/${encodeURIComponent(datasetId)}/agent/workflows/${encodeURIComponent(workflowId)}/results`
  );
}

export function cancelAgentWorkflow(
  datasetId: string,
  workflowId: string
): Promise<WorkflowStateRecord> {
  return requestJson<WorkflowStateRecord>(
    `/api/datasets/${encodeURIComponent(datasetId)}/agent/workflows/${encodeURIComponent(workflowId)}/cancel`,
    { method: "POST" }
  );
}
