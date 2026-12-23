'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type Variants,
} from 'framer-motion';
import {
  ArrowUpRight,
  Braces,
  ChevronLeft,
  ChevronRight,
  MoveHorizontal,
  Sparkles,
} from 'lucide-react';
import { Renderer } from '@openuidev/react-lang';
import { corridorOpenUILibrary } from '@/lib/openui-corridor';
import { Reveal } from '@/web/components/motion/Reveal';
import { Section } from '@/web/components/visuals/Section';
import { PanelLabel, StatusDot, Tag } from '@/web/components/visuals/Panel';

const GENERAL_OPENUI_SAMPLE = `root = Stack([heading, kpis, charts], "column", "m")
heading = CardHeader("Settlement volume, outcomes and mix", "A broader OpenUI Lang dashboard sample")
kpis = AuditGrid([volume, matchRate, reviewQueue], 3)
volume = MetricTile("Payment volume", "184", "Illustrative transfers", "neutral")
matchRate = MetricTile("Matched", "97.8%", "Sample match rate", "ok")
reviewQueue = MetricTile("For review", "14", "Illustrative exceptions", "warn")
charts = Stack([payments, lowerCharts], "column", "m")
lowerCharts = AuditGrid([outcomeCard, timingCard], 2)
outcomeCard = Card([outcomes], "clear")
timingCard = Card([timing], "clear")
payments = AreaChart(["Mon", "Tue", "Wed", "Thu", "Fri"], [Series("Payments", [28, 34, 31, 46, 52]), Series("Fees reviewed", [12, 15, 13, 20, 23])], "natural", "Day", "Sample units", 170)
outcomes = PieChart(["Matched", "Review", "Escalated"], [72, 21, 7], "donut", "circular")
timing = LineChart(["Mon", "Tue", "Wed", "Thu", "Fri"], [Series("Match rate", [95, 96, 94, 97, 98])], "natural", "Day", "Percent", 170)`;

const CORRIDOR_AUDIT_SAMPLE = `root = Stack([banner, metrics, fx, chart, note], "column", "m")
banner = Banner("Settlement review", "A sample answer assembled from CorridorAudit components.", "ILLUSTRATIVE CASE", "info")
metrics = AuditGrid([variance, fees, status], 3)
variance = MetricTile("Ledger variance", "EUR 12.40", "Sample amount to review", "warn")
fees = MetricTile("Statement fees", "EUR 18.00", "Illustrative total", "neutral")
status = MetricTile("Review status", "Check", "Human review recommended", "warn")
fx = FxSpreadCard("EUR / USD", "1.0842", "1.0809", 30, "EUR 9.18", "Sample benchmark", "Illustrative rates; check actual source evidence.")
chart = CorridorBarChart("Sample fee comparison", "Illustrative amounts by item", [{"label":"Transfer fee","value":12.4,"displayValue":"EUR 12.40","tone":"warn"},{"label":"FX impact","value":9.18,"displayValue":"EUR 9.18","tone":"info"},{"label":"Other fees","value":5.5,"displayValue":"EUR 5.50","tone":"ok"}])
note = CalloutNote("Evidence context", "A live response can use the selected case records and explain which evidence supports each finding.", "info")`;

const SETTLEMENT_FLOW_SAMPLE = `root = Stack([banner, flow, steps], "column", "m")
banner = Banner("Payment to settlement", "A branching sample path through a payment review.", "FLOW DIAGRAM", "info")
flow = FlowDiagram("Cross-border settlement route", "Illustrative payment and review states", "horizontal", [{"id":"received","title":"Payment received","detail":"Source records ingested","stage":0,"lane":0,"status":"complete"},{"id":"validated","title":"Payment validated","detail":"Reference and amount match","stage":1,"lane":0,"status":"complete"},{"id":"review","title":"Fee review","detail":"Compare expected and charged fees","stage":1,"lane":1,"status":"active"},{"id":"reconciled","title":"Ledger reconciled","detail":"Outcome ready to record","stage":2,"lane":0,"status":"pending"}], [{"from":"received","to":"validated","label":"parse"},{"from":"validated","to":"reconciled","label":"clear"},{"from":"validated","to":"review","label":"fee signal"},{"from":"review","to":"reconciled","label":"decision"}])
steps = AuditGrid([matchStep, feeStep, recordStep], 3)
matchStep = MetricTile("01 / Match payment", "Match", "References, currency and amount", "neutral")
feeStep = MetricTile("02 / Review fee", "Review", "Compare charged and expected fees", "warn")
recordStep = MetricTile("03 / Record result", "Record", "Keep the decision with its evidence", "ok")`;

const CORRIDOR_HEALTH_SAMPLE = `root = ThemeFrame([summary, visuals], "mint", "comfortable")
summary = Infographic("Corridor health", "Illustrative 30-day portfolio snapshot", "Strong matching with a small review queue.", "mint", [{"label":"Match rate","value":"97.8%","detail":"Sample average","tone":"ok"},{"label":"Review queue","value":"14","detail":"Illustrative items","tone":"warn"},{"label":"FX drift","value":"0.32%","detail":"Sample median","tone":"neutral"}], [{"heading":"Flow quality","body":"Most sample transfers reconcile without manual edits.","tag":"STABLE"},{"heading":"Action focus","body":"Review high-spread events before approval.","tag":"REVIEW"}])
visuals = Stack([health, activity, trend], "row", "m", "stretch", "start", true)
health = Gauge("Settlement health", 98, 100, "98%", "ok")
activity = Heatmap("Daily review activity", [1,2,0,3,4,1,2,0,3,2,5,4,1,0,2,3,2,1,4,6,3,0,2,3,4,1,2,3], 7, "info")
trend = Sparkline("Review volume", [19,16,14,17,11,12,8], "8 cases", "warn")`;

const EVIDENCE_REVIEW_SAMPLE = `root = Stack([banner, fees, evidence], "column", "m")
banner = Banner("Source-linked fee review", "Sample records show how a generated view can place findings beside their evidence.", "ILLUSTRATIVE EVIDENCE", "warning")
fees = FeeAuditTable("Fee lines", "DEMO-CASE-04", [{"item":"Bank handling","expected":"EUR 5.00","charged":"EUR 8.00","status":"review","note":"Illustrative statement fee"},{"item":"Transfer fee","expected":"EUR 12.00","charged":"EUR 12.00","status":"ok","note":"Sample fee matches"},{"item":"FX service","expected":"EUR 0.00","charged":"EUR 4.50","status":"review","note":"Sample line needs a clause check"}])
evidence = EvidenceList("Sample evidence records", [{"sourceType":"Statement","recordId":"DEMO-STMT-01","field":"Fee line 08","excerpt":"Sample: bank handling fee EUR 8.00"},{"sourceType":"Invoice","recordId":"DEMO-INV-02","field":"Payment terms","excerpt":"Sample: transfer fee expected at EUR 12.00"}])`;

const PORTFOLIO_ANALYTICS_SAMPLE = `root = ThemeFrame([banner, charts, note], "ocean", "comfortable")
banner = Banner("Corridor portfolio", "A compact comparison across illustrative settlement corridors.", "SAMPLE PORTFOLIO", "info")
charts = AuditGrid([mixCard, leakageCard, profileCard], 3)
mixCard = Card([mix], "clear")
leakageCard = Card([leakage], "clear")
profileCard = Card([profile], "clear")
mix = PieChart(["Matched", "Review", "Escalated"], [71, 22, 7], "donut", "circular")
leakage = HorizontalBarChart(["EUR / USD", "GBP / EUR", "USD / JPY"], [Series("Sample leakage", [9.18, 5.50, 3.20])], "grouped", "EUR", "Corridor")
profile = RadarChart(["Fee clarity", "FX quality", "Speed", "Evidence"], [Series("EUR / USD", [82, 73, 91, 67]), Series("GBP / EUR", [66, 81, 75, 84])])
note = CalloutNote("Portfolio view", "Donut, corridor comparison, and radar profile are selected together for this illustrative snapshot.", "info")`;

const EXCEPTION_SIGNAL_SAMPLE = `root = Stack([banner, summary, scatter, note], "column", "m")
banner = Banner("Exceptions to inspect", "A sample scatter view separates routine settlements from higher-spread outliers.", "ANOMALY VIEW", "warning")
summary = AuditGrid([rate, coverage, trend], 3)
rate = Gauge("Review rate", 23, 100, "23%", "warn")
coverage = ProgressBar("Evidence coverage", 86, 100, "86% sourced", "ok")
trend = Sparkline("New review items", [3,5,4,8,7,10], "10 this week", "warn")
scatter = ScatterChart([matched, review], "FX spread (bps)", "Unmatched amount (EUR)")
matched = ScatterSeries("Matched", [Point(12,1),Point(18,2),Point(24,2),Point(31,3),Point(38,2)])
review = ScatterSeries("Review", [Point(48,5),Point(63,8),Point(78,6),Point(96,12)])
note = CalloutNote("How to read it", "Each mark is illustrative. Points farther up and right are candidates for a closer evidence review.", "warn")`;

type DemoConfig = {
  label: string;
  title: string;
  description: string;
  program: string;
};

const demos: DemoConfig[] = [
  {
    label: '01 / OpenUI Lang / General UI',
    title: 'Volume, outcomes and settlement quality',
    description: 'A full-width volume chart with KPI tiles, then a responsive two-column outcomes and match-rate view.',
    program: GENERAL_OPENUI_SAMPLE,
  },
  {
    label: '02 / CorridorAudit / Settlement',
    title: 'Settlement review, composed for a case',
    description: 'A domain-specific sample combining CorridorAudit metrics, FX analysis, and a fee comparison.',
    program: CORRIDOR_AUDIT_SAMPLE,
  },
  {
    label: '03 / FlowDiagram / Process',
    title: 'Follow a payment through review',
    description: 'A connected process diagram with a fee-review branch and a compact three-step summary.',
    program: SETTLEMENT_FLOW_SAMPLE,
  },
  {
    label: '04 / Infographic / Corridor health',
    title: 'A visual summary of corridor health',
    description: 'An infographic, settlement gauge, activity heatmap, and compact trend line in one view.',
    program: CORRIDOR_HEALTH_SAMPLE,
  },
  {
    label: '05 / Evidence / Fee review',
    title: 'Put fee findings next to their sources',
    description: 'An illustrative fee table with sample statement and invoice references.',
    program: EVIDENCE_REVIEW_SAMPLE,
  },
  {
    label: '06 / Charts / Corridor portfolio',
    title: 'Compare the portfolio from three angles',
    description: 'Three evenly sized chart cards compare corridor mix, leakage ranking, and risk profile.',
    program: PORTFOLIO_ANALYTICS_SAMPLE,
  },
  {
    label: '07 / ScatterChart / Exceptions',
    title: 'Find the outliers in a settlement stream',
    description: 'A scatter plot connects FX spread to unmatched amount, with review coverage and trend context.',
    program: EXCEPTION_SIGNAL_SAMPLE,
  },
];

function DemoPanel({
  demo,
  index,
  stageHeight,
}: {
  demo: DemoConfig;
  index: number;
  stageHeight: number;
}) {
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  return (
    <article
      className="flex h-full w-full min-h-0 flex-col overflow-hidden rounded-2xl border border-lp-line bg-[#080d12] shadow-lp-card"
      style={{ height: stageHeight }}
      role="group"
      aria-roledescription="slide"
      aria-label={`${index + 1} of ${demos.length}: ${demo.title}`}
    >
      <div className="border-b border-[#1c2a33] px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PanelLabel className="text-[#8aa0a8]">{demo.label}</PanelLabel>
          <Tag tone="neutral" className="border-[#243642] bg-[#101820] text-[#9fb3ba]">
            Sample data
          </Tag>
        </div>
        <h3 className="mt-2 text-base font-semibold text-white">{demo.title}</h3>
        <p className="mt-1 text-xs leading-5 text-[#8aa0a8]">{demo.description}</p>
      </div>
      <div
        data-openui-demo-scroll
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4"
      >
        <Renderer
          library={corridorOpenUILibrary}
          response={demo.program}
          isStreaming={false}
          onAction={() =>
            setActionNotice('Sample interaction only. Use OpenUI Live to act on a real case.')
          }
        />
        {actionNotice && (
          <p
            className="mt-3 rounded-lg border border-[#225b51] bg-[#0d2725] px-3 py-2 text-xs text-[#9fe8d4]"
            role="status"
          >
            {actionNotice}
          </p>
        )}
      </div>
    </article>
  );
}

export function OpenUI() {
  const galleryRef = useRef<HTMLDivElement>(null);
  const [activeDemo, setActiveDemo] = useState(0);
  const [slideDirection, setSlideDirection] = useState<1 | -1>(1);
  const [stageHeight, setStageHeight] = useState(640);
  const activeDemoRef = useRef(0);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const updateStageHeight = () => {
      const { innerHeight, innerWidth } = window;
      const clamp = (value: number, min: number, max: number) =>
        Math.round(Math.min(max, Math.max(min, value)));

      if (innerWidth <= 639) {
        setStageHeight(clamp(innerHeight - 150, 480, 620));
      } else if (innerWidth <= 1023) {
        setStageHeight(clamp(innerHeight - 120, 560, 700));
      } else {
        setStageHeight(clamp(innerHeight - 10, 640, 780));
      }
    };

    updateStageHeight();
    window.addEventListener('resize', updateStageHeight);
    return () => window.removeEventListener('resize', updateStageHeight);
  }, []);

  const slideVariants: Variants = {
    enter: (direction: number) => ({
      opacity: 0,
      x: reduceMotion ? 0 : direction > 0 ? 190 : -190,
      z: reduceMotion ? 0 : -110,
      rotateY: reduceMotion ? 0 : direction > 0 ? -25 : 25,
      rotateX: reduceMotion ? 0 : direction > 0 ? 2 : -2,
      scale: reduceMotion ? 1 : 0.93,
      filter: reduceMotion ? 'blur(0px)' : 'blur(8px)',
    }),
    center: {
      opacity: 1,
      x: 0,
      z: 0,
      rotateY: 0,
      rotateX: 0,
      scale: 1,
      filter: 'blur(0px)',
    },
    exit: (direction: number) => ({
      opacity: 0,
      x: reduceMotion ? 0 : direction > 0 ? -150 : 150,
      z: reduceMotion ? 0 : -90,
      rotateY: reduceMotion ? 0 : direction > 0 ? 23 : -23,
      scale: reduceMotion ? 1 : 0.94,
      filter: reduceMotion ? 'blur(0px)' : 'blur(6px)',
      transition: {
        duration: reduceMotion ? 0.1 : 0.28,
        ease: [0.4, 0, 0.8, 1],
      },
    }),
  };

  const showDemo = (index: number) => {
    const next = Math.max(0, Math.min(demos.length - 1, index));
    const current = activeDemoRef.current;
    if (next === current) return;

    activeDemoRef.current = next;
    setSlideDirection(next > current ? 1 : -1);
    setActiveDemo(next);
  };

  useEffect(() => {
    const gallery = galleryRef.current;
    if (!gallery) return;

    let accumulatedDelta = 0;
    let wheelLockedUntil = 0;
    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return;

      const horizontalGesture = event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY);
      const rawDelta = horizontalGesture ? event.deltaX || event.deltaY : event.deltaY;
      const multiplier = event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? window.innerHeight : 1;
      const delta = rawDelta * multiplier;
      if (Math.abs(delta) < 4) return;

      const now = performance.now();
      const direction: 1 | -1 = delta > 0 ? 1 : -1;
      const target = activeDemoRef.current + direction;
      // Let the page resume immediately once the gallery reaches either end,
      // including while the previous slide transition is still settling.
      if (target < 0 || target >= demos.length) {
        accumulatedDelta = 0;
        return;
      }

      if (now < wheelLockedUntil) {
        event.preventDefault();
        accumulatedDelta = 0;
        return;
      }

      event.preventDefault();
      accumulatedDelta += delta;
      if (Math.abs(accumulatedDelta) < 30) return;

      const step: 1 | -1 = accumulatedDelta > 0 ? 1 : -1;
      accumulatedDelta = 0;
      const next = activeDemoRef.current + step;
      if (next < 0 || next >= demos.length) return;

      activeDemoRef.current = next;
      setSlideDirection(step);
      setActiveDemo(next);
      wheelLockedUntil = now + 420;
    };

    gallery.addEventListener('wheel', handleWheel, { passive: false, capture: true });
    return () => gallery.removeEventListener('wheel', handleWheel, true);
  }, []);

  const handleGalleryKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight' && activeDemo < demos.length - 1) {
      event.preventDefault();
      showDemo(activeDemo + 1);
    } else if (event.key === 'ArrowLeft' && activeDemo > 0) {
      event.preventDefault();
      showDemo(activeDemo - 1);
    }
  };

  return (
    <Section id="openui" labelledBy="openui-heading" className="overflow-hidden">
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -right-36 top-12 h-[420px] w-[600px] rounded-full bg-lp-glow opacity-60 blur-[120px]" />
        <div className="absolute inset-0 bg-lp-grid bg-[size:56px_56px] opacity-20" />
      </div>

      <div className="relative z-10">
        <Reveal>
          <div className="mb-10 grid gap-8 lg:mb-12 lg:grid-cols-[1.05fr_.95fr] lg:items-end lg:gap-14">
            <div>
              <div className="mb-5 flex items-center gap-3">
                <span className="font-mono text-[10px] font-bold tracking-[0.18em] text-lp-accent">
                  08
                </span>
                <span className="h-px w-9 bg-lp-accent-line" aria-hidden="true" />
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.24em] text-lp-faint">
                  OpenUI Live
                </span>
              </div>
              <h2
                id="openui-heading"
                className="text-balance text-[clamp(2rem,4vw,3.4rem)] font-semibold leading-[1.02] tracking-[-0.045em] text-lp-ink"
              >
                The interface can
                <br />
                <span className="text-lp-accent">fit the question.</span>
              </h2>
              <p className="mt-5 max-w-2xl text-[15px] leading-7 text-lp-muted">
                OpenUI Live lets the model compose a response from registered OpenUI and
                CorridorAudit components, guided by the question and available case evidence. It
                can choose charts, tables, diagrams, infographics, and settlement visuals to suit
                the answer.
              </p>
            </div>

            <div className="rounded-2xl border border-lp-line bg-lp-panel p-5 shadow-lp-card sm:p-6">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-lp-accent" aria-hidden="true" />
                <PanelLabel>How it works</PanelLabel>
              </div>
              <p className="mt-3 text-sm leading-6 text-lp-soft">
                The model selects a composition for each request from the available component
                library. These seven previews are illustrative OpenUI Lang programs rendered by
                the same library; their figures are sample data.
              </p>
              <Link
                href="/workspace/openui-live"
                className="group mt-5 inline-flex items-center gap-2 text-sm font-semibold text-lp-accent transition-colors hover:text-lp-ink"
              >
                Try OpenUI Live
                <ArrowUpRight
                  className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Link>
            </div>
          </div>
        </Reveal>

        <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <PanelLabel>OpenUI Lang demo gallery</PanelLabel>
              <span className="rounded-full border border-lp-accent-line bg-lp-accent-soft px-2 py-1 font-mono text-[9px] font-semibold uppercase tracking-[0.12em] text-lp-accent">
                7 visual compositions
              </span>
            </div>
            <p className="mt-2 text-xs text-lp-muted">
              Scroll to move one demo at a time; page scrolling resumes after demo 7.
            </p>
          </div>

          <div className="flex items-center gap-3 self-end sm:self-auto">
            <div className="min-w-[58px] text-right font-mono text-[11px] tabular-nums text-lp-muted" aria-live="polite">
              <span className="font-semibold text-lp-accent">
                {String(activeDemo + 1).padStart(2, '0')}
              </span>
              <span className="text-lp-faint"> / {String(demos.length).padStart(2, '0')}</span>
            </div>
            <button
              type="button"
              onClick={() => showDemo(activeDemo - 1)}
              disabled={activeDemo === 0}
              aria-label="Previous OpenUI demo"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-lp-line bg-lp-panel text-lp-soft transition-colors hover:border-lp-accent-line hover:text-lp-accent disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => showDemo(activeDemo + 1)}
              disabled={activeDemo === demos.length - 1}
              aria-label="Next OpenUI demo"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-lp-accent-line bg-lp-accent-soft text-lp-accent transition-colors hover:border-lp-accent hover:bg-lp-accent hover:text-lp-bg disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div
          ref={galleryRef}
          onKeyDown={handleGalleryKeyDown}
          role="region"
          aria-label="OpenUI demo gallery. Scroll down to advance through the demos."
          tabIndex={0}
          style={{ height: stageHeight }}
          className="openui-demo-stage relative outline-none [perspective:1400px] focus-visible:rounded-2xl"
        >
          <AnimatePresence mode="wait" initial={false} custom={slideDirection}>
            <motion.div
              key={activeDemo}
              custom={slideDirection}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{
                duration: reduceMotion ? 0.1 : 0.52,
                ease: [0.22, 0.61, 0.36, 1],
              }}
              style={{
                height: stageHeight,
                transformStyle: 'preserve-3d',
                transformOrigin: 'center center',
                willChange: 'transform, opacity',
              }}
              className="h-full w-full min-h-0"
            >
              <DemoPanel
                demo={demos[activeDemo]}
                index={activeDemo}
                stageHeight={stageHeight}
              />
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="mt-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-1.5" role="group" aria-label="Choose an OpenUI demo">
            {demos.map((demo, index) => (
              <button
                key={demo.label}
                type="button"
                onClick={() => showDemo(index)}
                aria-label={`Go to demo ${index + 1}: ${demo.title}`}
                aria-current={activeDemo === index ? 'true' : undefined}
                className={`h-1.5 rounded-full transition-all duration-200 ${activeDemo === index ? 'w-8 bg-lp-accent' : 'w-1.5 bg-lp-line-strong hover:bg-lp-faint'}`}
              />
            ))}
          </div>
          <span className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-lp-faint">
            <MoveHorizontal className="h-3 w-3" aria-hidden="true" />
            Scroll-driven 3D gallery
          </span>
        </div>

        <div className="mt-5 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-lp-faint">
          <StatusDot tone="neutral" />
          <Braces className="h-3 w-3" aria-hidden="true" />
          Illustrative OpenUI Lang output / not a live audit result
        </div>
      </div>
    </Section>
  );
}
