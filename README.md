# VARIANALYST

**Evidence-Verified Autonomous AI Data Analytics Platform**  
*"Intelligence, with evidence."*

[![GitHub Repository](https://img.shields.io/badge/GitHub-nalamithra%2FVarianalyst-181717?logo=github)](https://github.com/nalamithra/Varianalyst)
[![Backend](https://img.shields.io/badge/Backend-Python%20%7C%20FastAPI-009688?logo=fastapi)](https://fastapi.tiangolo.com/)
[![Frontend](https://img.shields.io/badge/Frontend-React%20%7C%20TypeScript%20%7C%20Vite-3178C6?logo=react)](https://vitejs.dev/)

---

## Overview

**VARIANALYST** is a research-oriented AI and Data Science platform designed to operate as an autonomous AI data analyst. Users can upload datasets in **CSV** or **Excel** format, ask analytical questions in natural language, and obtain statistical insights, visualizations, conditional machine learning results, and evidence-backed analytical reports.

Rather than functioning solely as a dashboard or automated data-cleaning utility, VARIANALYST investigates how **independent numerical verification** and **row-level evidence traceability** improve the reliability of autonomous data analytics workflows.

### Core Principles
* **Conditional, Non-Destructive Preparation:** Not every dataset requires cleaning. If an uploaded dataset is already clean, VARIANALYST preserves it and proceeds directly to analysis. When preparation is needed, transformations are applied to a separate prepared copy while keeping the raw source immutable.
* **Independent Verification:** Critical numerical calculations and findings are cross-checked through independent recalculation rather than blindly trusting generated text.
* **Evidence Traceability:** Findings are linked to their underlying source dataset, target columns, calculation methods, and supporting records.
* **Epistemic Guardrails:** The platform avoids conflating statistical correlation with causation, treating every outlier as an error, or presenting verified arithmetic as proof that raw input data is factually error-free.

---

## Six-Stage Analytical Pipeline

1. **Dataset Validation (`Data Library`)** – Validates CSV/Excel files, assigns dataset identifiers, infers column types, and profiles missing values, duplicates, and structural anomalies.
2. **Non-Destructive Cleaning (`Preparation Lab`)** – Evaluates data quality, recommends preparation steps when necessary, and builds a separate prepared dataset with tracked lineage.
3. **Statistical Analysis (`Analysis Studio`)** – Computes descriptive statistics (mean, median, mode, standard deviation, min/max, quartiles), explores distributions and correlations, detects potential outliers, and analyzes date patterns.
4. **Selective Machine Learning (`Machine Learning`)** – Detects suitable ML tasks based on the dataset and question, handles preprocessing, trains baseline models, and evaluates performance only when appropriate.
5. **Independent Verification (`Evidence Vault`)** – Recalculates key outputs independently and links findings to source datasets, columns, formulas, and supporting rows.
6. **Agent Orchestration & Reporting (`AI Agent` & `Reports`)** – Coordinates the end-to-end analytical workflow autonomously and compiles findings, charts, verification statuses, and methodological limitations into structured reports.

---

## System Architecture

```text
User
 └──► React + TypeScript Frontend (Landing Page `/` & Workspace `/app`)
       └──► FastAPI + Uvicorn Backend (`[http://127.0.0.1:8000](http://127.0.0.1:8000)`)
             ├── Dataset Validation & Profiling
             ├── Non-Destructive Cleaning Engine
             ├── Statistical Analysis Engine
             ├── Conditional Machine Learning Engine
             ├── Independent Verification Engine
             ├── AI Agent & Orchestration Layer
             └── Reporting & Storage Layer
