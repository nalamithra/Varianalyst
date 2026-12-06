# Varianalyst UI Redesign Audit (Design Override v3)

## 1. Repository & Dependency Audit

- **Frontend Stack (`frontend/package.json`)**:
  - React `^18.3.1`, React DOM `^18.3.1`, TypeScript `~5.7.2`, Vite `^6.0.11`, Tailwind CSS `^4.0.9`, `lucide-react@^0.468.0`, Vitest `^3.0.5`.
  - No third-party router package is installed; History API routing (`/`, `/app`, `/app/datasets`, `/app/analysis`, `/app/preparation`, `/app/ml`, `/app/agent`, `/app/verification`, `/app/reports`, `/app/settings`) lives inside `frontend/src/App.tsx`.
- **Backend FastAPI Routes (`backend/app/api/`) Preserved Untouched**:
  - Health & Summary: `GET /health`, `GET /api/workspace/summary`
  - Phase 2 Datasets: `GET /api/datasets`, `POST /api/datasets/upload`, `GET /api/datasets/{id}`, `/preview`, `/profile`, `/quality`
  - Phase 3 Analysis: `POST /api/datasets/{id}/analysis/run`, `GET /api/datasets/{id}/analysis`
  - Phase 4 Cleaning: `GET /cleaning/recommendations`, `POST /cleaning/run`, `GET /cleaning/report`, `GET /cleaning/preview`, `GET /cleaning/download`
  - Phase 5 ML: `GET /ml/recommendations`, `POST /ml/train`, `GET /ml/experiments`, `GET /ml/evaluation`, `GET /ml/comparison`, `GET /ml/models/{name}`, `GET /ml/models/{name}/download`
  - Phase 6 Verification: `GET /verification`, `POST /verification/run`, `GET /verification/history`, `GET /verification/evidence`, `GET /verification/{verification_id}`
  - Phase 7 AI Agent: `GET /api/agent/tools`, `POST /agent/plan`, `POST /agent/run`, `GET /agent/workflows`, `GET /agent/workflows/{id}`, `GET /agent/workflows/{id}/results`, `POST /agent/workflows/{id}/cancel`

## 2. Pinned Dependencies Added & Justification

Only the minimal WebGL/GPU particle stack required by Design Override v3 is added, pinned cleanly to exact versions compatible with React `18.3.1`:

| Package | Version Pinned | Role | Justification |
| --- | --- | --- | --- |
| `three` | `0.172.0` | WebGL math & GPU `THREE.Points` + GLSL `ShaderMaterial` | Required for GPU-animated 40k–100k additive particle vortex with vertex-shader curl/orbital motion and zero per-frame JS particle loops. |
| `@react-three/fiber` | `8.18.0` | React 18 Three.js renderer (`Canvas`, `useFrame`) | React 18 peer-compatible declarative WebGL canvas lifecycle, adaptive DPR capping (`dpr={[1, 2]}`), pause-on-hidden/offscreen framing, and lazy `React.lazy` code splitting exclusively on `/`. |
| `@types/three` (dev) | `0.172.0` | TypeScript declarations for `three` | Strict `tsc -b` type checking across buffer geometry attributes and shader uniforms. |

**Deliberately omitted**:
- `@react-three/drei`: omitted (custom `ShaderMaterial` renders points directly without prebuilt helper overhead).
- `framer-motion` / `lenis`: omitted (vanilla CSS transitions + `requestAnimationFrame` lerp deliver buttery cursor spotlight, magnetic CTAs, and smooth anchor scroll with zero extra bundle bloat).

## 3. Architecture Decisions (Hero Override v3)

- **Replaced Previous Hero Visual**: `ConstellationCanvas.tsx` (wireframe/geodesic orb) is superseded by a dedicated GPU particle-only scene (`ParticleVortexCanvas.tsx` lazy-loaded on `/`, `HeroStaticPoster.tsx` CSS ring poster while chunks initialize, and `HeroFallback2DCanvas.tsx` 2D canvas particle fallback if WebGL is unavailable).
- **Cursor Force-Field & Custom Cursor**: `LandingCursor.tsx` implements pointer repulsion + tangential swirl uniforms, click/tap radial shockwaves, idle Lissajous virtual cursor drift, trailing faint `#9274D8` spotlight, magnetic CTAs (leaning within ~80px), and a precision dot+ring cursor displaying hover micro-labels (`"Enter"`, `"Explore"`) while never hiding native text/input cursors.
- **WCAG AA Readability & Graceful Degradation**: Particles behind the left hero editorial column are attenuated (~45%) in the fragment/vertex shader so `"Beyond data. Into intelligence."` maintains high contrast against `#03030C`. Honors `prefers-reduced-motion`, disables cursor force on `(pointer: coarse)` while retaining gentle motion + tap shockwaves, and pauses animation when `document.hidden` or hero is off-screen.
