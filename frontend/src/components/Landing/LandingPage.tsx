import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { ArrowUpRight, Play } from "lucide-react";
import type { NavSection } from "../../types/dataset";
import { CustomCursor } from "./CustomCursor";
import { HeroFallback2DCanvas } from "./HeroFallback2DCanvas";
import { HeroStaticPoster } from "./HeroStaticPoster";
import { MagneticButton } from "./MagneticButton";
import { WebGLErrorBoundary } from "./WebGLErrorBoundary";
import {
  createHeroPointerState,
  detectWebGLSupport,
} from "./heroPointerStore";

const LazyParticleVortexR3F = lazy(() => import("./ParticleVortexR3F"));

interface LandingPageProps {
  apiHealthy: boolean | null;
  onEnterWorkspace: (targetSection?: NavSection) => void;
}

const PIPELINE_STAGES: { code: string; name: string; route: NavSection }[] = [
  { code: "01", name: "Ingest", route: "datasets" },
  { code: "02", name: "Profile", route: "datasets" },
  { code: "03", name: "Plan", route: "agent" },
  { code: "04", name: "Prepare", route: "preparation" },
  { code: "05", name: "Analyse", route: "analysis" },
  { code: "06", name: "Model", route: "ml" },
  { code: "07", name: "Verify", route: "verification" },
  { code: "08", name: "Report", route: "reports" },
];

export function LandingPage({ apiHealthy, onEnterWorkspace }: LandingPageProps) {
  const heroSectionRef = useRef<HTMLElement | null>(null);
  const pointerState = useRef(createHeroPointerState());

  const [reducedMotion, setReducedMotion] = useState(false);
  const [isCoarsePointer, setIsCoarsePointer] = useState(false);
  const [tabHidden, setTabHidden] = useState(false);
  const [heroOffscreen, setHeroOffscreen] = useState(false);
  const [webglLost, setWebglLost] = useState(false);

  const [hoveredStage, setHoveredStage] = useState<string | null>(null);
  const [activeStage, setActiveStage] = useState<string>("01");

  const webglSupported = useMemo(() => detectWebGLSupport(), []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const motionMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const coarseMq = window.matchMedia("(pointer: coarse)");

    const sync = () => {
      setReducedMotion(motionMq.matches);
      setIsCoarsePointer(coarseMq.matches);
    };
    sync();

    motionMq.addEventListener?.("change", sync);
    coarseMq.addEventListener?.("change", sync);
    return () => {
      motionMq.removeEventListener?.("change", sync);
      coarseMq.removeEventListener?.("change", sync);
    };
  }, []);

  // Pause GPU frame loop when tab is hidden or hero scrolls off-screen
  useEffect(() => {
    const onVisibility = () => setTabHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined" && heroSectionRef.current) {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) setHeroOffscreen(!entry.isIntersecting);
        },
        { threshold: 0.05 }
      );
      observer.observe(heroSectionRef.current);
    }

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      observer?.disconnect();
    };
  }, []);

  // Track pointer world coordinates & interactive hover labels globally inside Hero
  useEffect(() => {
    const handlePointerMove = (e: globalThis.PointerEvent) => {
      if (e.pointerType && e.pointerType !== "mouse") return;
      const vw = Math.max(window.innerWidth, 1);
      const vh = Math.max(window.innerHeight, 1);
      pointerState.current.clientX = e.clientX;
      pointerState.current.clientY = e.clientY;
      pointerState.current.ndcX = (e.clientX / vw) * 2 - 1;
      pointerState.current.ndcY = -((e.clientY / vh) * 2 - 1);
      pointerState.current.hasPointer = true;
      pointerState.current.lastPointerTime = performance.now();

      const target = e.target instanceof Element ? e.target.closest("[data-cursor-label]") : null;
      const lbl = target?.getAttribute("data-cursor-label") ?? null;
      pointerState.current.cursorLabel = lbl;
      pointerState.current.cursorExpanded = Boolean(lbl);
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", handlePointerMove);
  }, []);

  function triggerShockwave(clientX: number, clientY: number) {
    if (reducedMotion || typeof window === "undefined") return;
    const vw = Math.max(window.innerWidth, 1);
    const vh = Math.max(window.innerHeight, 1);
    pointerState.current.shockNdcX = (clientX / vw) * 2 - 1;
    pointerState.current.shockNdcY = -((clientY / vh) * 2 - 1);
    pointerState.current.shockStartSec = performance.now() * 0.001;
  }

  function handleHeroClick(e: MouseEvent<HTMLElement>) {
    triggerShockwave(e.clientX, e.clientY);
  }

  function handleExploreClick(e: MouseEvent<HTMLButtonElement>) {
    e.stopPropagation();
    const anchor = document.getElementById("pipeline-anchor");
    if (!anchor) return;
    anchor.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  }

  function handleStageClick(stage: (typeof PIPELINE_STAGES)[number], e: MouseEvent<HTMLButtonElement>) {
    e.stopPropagation();
    setActiveStage(stage.code);
    const anchor = document.getElementById("pipeline-anchor");
    if (anchor) {
      anchor.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
    }
  }

  const customCursorEnabled = !reducedMotion && !isCoarsePointer;
  const isPaused = tabHidden || heroOffscreen;
  const activeStageMeta =
    PIPELINE_STAGES.find((s) => s.code === (hoveredStage || activeStage)) ?? PIPELINE_STAGES[0];

  const fallbackCanvas = (
    <HeroFallback2DCanvas
      pointerState={pointerState}
      reducedMotion={reducedMotion}
      isCoarsePointer={isCoarsePointer}
      paused={isPaused}
    />
  );

  return (
    <div
      className={`relative min-h-screen bg-[#03030C] text-[#F6F6FB] ${
        customCursorEnabled ? "va-custom-cursor-active" : ""
      }`}
    >
      <CustomCursor pointerState={pointerState} enabled={customCursorEnabled} />

      {/* Hero Viewport */}
      <section
        ref={heroSectionRef}
        onClick={handleHeroClick}
        className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-[#03030C]"
      >
        {/* Background Layer: GPU Particle Field ONLY (Static Poster -> Lazy R3F -> 2D Fallback) */}
        <div className="pointer-events-none fixed inset-0 z-[1] h-screen w-full overflow-hidden">
          {!webglSupported || webglLost ? (
            fallbackCanvas
          ) : (
            <WebGLErrorBoundary fallback={fallbackCanvas}>
              <Suspense fallback={<HeroStaticPoster />}>
                <LazyParticleVortexR3F
                  pointerState={pointerState}
                  reducedMotion={reducedMotion}
                  isCoarsePointer={isCoarsePointer}
                  paused={isPaused}
                  onContextLost={() => setWebglLost(true)}
                />
              </Suspense>
            </WebGLErrorBoundary>
          )}

          {/* Subtle left scrim for WCAG AA contrast behind headline */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#03030C]/80 via-[#03030C]/35 to-transparent lg:w-3/5"
          />
        </div>

        {/* Slim Editorial Navigation Bar */}
        <header className="relative z-20 mx-auto flex h-20 w-full max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
            }}
            data-cursor-label="Home"
            className="inline-flex items-baseline font-grotesk text-sm font-semibold uppercase tracking-[0.22em] transition hover:opacity-90"
          >
            <span className="text-[#F6F6FB]">VARIAN</span>
            <span className="text-[#B58CFF]">ALYST</span>
          </a>

          <div className="flex items-center gap-3 sm:gap-4">
            {/* Real backend /health status indicator */}
            <div
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#0B0B1C]/80 px-3 py-1.5 backdrop-blur-sm"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  apiHealthy === true
                    ? "bg-[#4FD1B5]"
                    : apiHealthy === false
                      ? "bg-[#D78383]"
                      : "bg-[#8B89A8]"
                }`}
              />
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#DCE6FF]">
                {apiHealthy === true
                  ? "API ONLINE"
                  : apiHealthy === false
                    ? "API OFFLINE"
                    : "CHECKING API"}
              </span>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEnterWorkspace("overview");
              }}
              data-cursor-label="Enter"
              className="rounded-full border border-white/15 bg-white/[0.06] px-4 py-1.5 font-sans text-xs font-medium text-[#F6F6FB] backdrop-blur-sm transition hover:border-[#B58CFF]/60 hover:bg-[#8B6CF0]/20"
            >
              Enter workspace
            </button>
          </div>
        </header>

        {/* Hero Content Grid */}
        <div className="relative z-20 mx-auto flex w-full max-w-7xl flex-1 items-center px-5 py-10 sm:px-8">
          <div className="max-w-2xl space-y-6">
            {/* Tiny mono eyebrow with short hairline rule before it */}
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="inline-block h-px w-7 bg-[#8B89A8]" />
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.26em] text-[#8B89A8]">
                AN INTELLIGENCE PLATFORM
              </span>
            </div>

            {/* Large Grotesk Sans Headline + Italic Violet Serif Accent Word */}
            <h1 className="font-grotesk text-5xl font-medium leading-[1.03] tracking-tight text-[#F6F6FB] sm:text-6xl lg:text-[4.65rem]">
              Beyond data.
              <span className="mt-1.5 block">
                Into{" "}
                <em className="font-editorial font-normal italic tracking-normal text-[#B58CFF]">
                  intelligence.
                </em>
              </span>
            </h1>

            <p className="max-w-lg text-sm leading-relaxed text-[#8B89A8] sm:text-base">
              Transform raw datasets into meaningful, reproducible and evidence-verified discoveries.
            </p>

            {/* Primary & Secondary CTAs */}
            <div className="flex flex-wrap items-center gap-5 pt-2">
              <MagneticButton enabled={customCursorEnabled}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEnterWorkspace("overview");
                  }}
                  data-cursor-label="Enter"
                  className="inline-flex items-center gap-2 rounded-full bg-[#F6F6FB] px-6 py-3.5 text-sm font-semibold text-[#03030C] shadow-[0_8px_32px_rgba(246,246,251,0.14)] transition hover:bg-white"
                >
                  <span>Enter the workspace</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </MagneticButton>

              <MagneticButton enabled={customCursorEnabled} strength={0.28}>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Explore the platform"
                    data-cursor-label="Explore"
                    onClick={handleExploreClick}
                    className="flex h-12 w-12 items-center justify-center rounded-full border border-white/25 bg-white/[0.03] text-[#F6F6FB] backdrop-blur-xs transition hover:border-[#B58CFF]/75 hover:bg-[#8B6CF0]/15"
                  >
                    <Play className="ml-0.5 h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    data-cursor-label="Explore"
                    onClick={handleExploreClick}
                    className="font-mono text-xs uppercase tracking-[0.16em] text-[#8B89A8] transition hover:text-[#F6F6FB]"
                  >
                    Explore
                  </button>
                </div>
              </MagneticButton>
            </div>
          </div>
        </div>

        {/* Bottom Bar: Architectural Metadata & 01-08 Pipeline Stage Boxes */}
        <div className="relative z-20 mx-auto flex w-full max-w-7xl flex-col items-start justify-between gap-4 px-5 pb-7 sm:flex-row sm:items-end sm:px-8">
          <div className="font-mono text-[11px] text-[#8B89A8]">
            <span className="text-[#DCE6FF]">VARIANALYST</span> · Intelligence, with evidence.
          </div>

          <div className="flex flex-col items-start gap-2 sm:items-end">
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em]">
              <span className="text-[#8B89A8]">Stage</span>
              <span className="text-[#B58CFF]">{activeStageMeta.code}</span>
              <span className="text-[#F6F6FB]">{activeStageMeta.name}</span>
            </div>

            <nav aria-label="Pipeline stages" className="flex flex-wrap items-center gap-1.5">
              {PIPELINE_STAGES.map((stage) => {
                const isSelected = activeStage === stage.code;
                const isHover = hoveredStage === stage.code;
                return (
                  <button
                    key={stage.code}
                    type="button"
                    aria-label={`Stage ${stage.code}: ${stage.name}`}
                    title={`${stage.code} · ${stage.name}`}
                    data-cursor-label={stage.name}
                    onMouseEnter={() => setHoveredStage(stage.code)}
                    onMouseLeave={() => setHoveredStage(null)}
                    onFocus={() => setHoveredStage(stage.code)}
                    onBlur={() => setHoveredStage(null)}
                    onClick={(e) => handleStageClick(stage, e)}
                    className={`flex h-8 w-8 items-center justify-center rounded-md border font-mono text-[11px] transition ${
                      isSelected || isHover
                        ? "border-[#B58CFF]/80 bg-[#8B6CF0]/20 text-[#F6F6FB]"
                        : "border-white/15 bg-[#0B0B1C]/75 text-[#8B89A8] hover:border-white/35 hover:text-[#F6F6FB]"
                    }`}
                  >
                    {stage.code}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      </section>

      {/* Pipeline Anchor Placeholder for Hero Review Checkpoint */}
      <div
        id="pipeline-anchor"
        className="relative z-20 border-t border-white/10 bg-[#0B0B1C]/95 px-5 py-12 text-center backdrop-blur-md sm:px-8"
      >
        <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#B58CFF]">
          STAGE {activeStageMeta.code} · {activeStageMeta.name}
        </p>
        <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-[#8B89A8]">
          Scroll storytelling (01 Ingest → 08 Report), Evidence Vault explainer, and AI Agent section
          continue cleanly right below the Hero checkpoint once reviewed.
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => onEnterWorkspace(activeStageMeta.route)}
            className="rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 font-mono text-xs text-[#F6F6FB] transition hover:border-[#B58CFF]/60"
          >
            Open {activeStageMeta.name} in Workspace ↗
          </button>
        </div>
      </div>
    </div>
  );
}
