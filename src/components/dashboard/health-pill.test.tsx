import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HealthPill } from "@/components/dashboard/health-pill";

interface HealthOverrides {
  status: string;
  mode: string;
  database: string;
  ingestion?: string;
  aiEnrichment?: string;
  realtime?: string;
  sources?: { total: number; live: number; demo: number; healthy: number };
}

function healthResponse(overrides: HealthOverrides) {
  return {
    data: {
      status: overrides.status,
      mode: overrides.mode,
      database: overrides.database,
      ingestion: overrides.ingestion ?? "not_connected",
      aiEnrichment: overrides.aiEnrichment ?? "not_connected",
      realtime: overrides.realtime ?? "not_connected",
      lastSuccessfulSync: null,
      datasetVersion: "demo-2026-11-02.1",
      datasetGeneratedAt: "2026-11-02T09:00:00.000Z",
      referenceTime: "2026-11-02T09:00:00.000Z",
      coverage: {
        from: "2026-10-06T02:00:00.000Z",
        to: "2026-11-02T08:47:00.000Z",
        label: "Fictional demo snapshot — not live coverage",
      },
      sources: overrides.sources ?? { total: 8, live: 0, demo: 8, healthy: 0 },
      counts: { events: 74, states: 37 },
      limitations: ["Every event and source in this dataset is fictional."],
      disclaimer: "DEMO DATA — NOT A REAL INCIDENT",
    },
  };
}

function stubHealth(payload: ReturnType<typeof healthResponse>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }),
  );
}

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("health pill", () => {
  it("labels a demo snapshot as static and explains that capture does not feed the dashboard", async () => {
    const user = userEvent.setup();
    stubHealth(
      healthResponse({
        status: "demo",
        mode: "demo",
        database: "not_connected",
      }),
    );

    render(<HealthPill liteMode />, { wrapper });

    const trigger = await screen.findByRole("button", {
      name: /Data status: Demo · static/i,
    });
    await user.click(trigger);

    expect(
      await screen.findByText(
        /Demo snapshot served from the active repository/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("not used (fictional snapshot)")).toBeInTheDocument();
    expect(screen.getByText(/8 sources · 8 demo · 0 live/)).toBeInTheDocument();
    expect(
      screen.getByText(/DEMO DATA — NOT A REAL INCIDENT/),
    ).toBeInTheDocument();
  });

  it("shows degraded instead of a healthy connection when ingestion and AI are absent", async () => {
    const user = userEvent.setup();
    stubHealth(
      healthResponse({
        status: "degraded",
        mode: "production",
        database: "connected",
      }),
    );

    render(<HealthPill liteMode />, { wrapper });

    const trigger = await screen.findByRole("button", {
      name: /Data status: Degraded/i,
    });
    await user.click(trigger);

    // Live site, collector has not run yet: honest about that, and no demo wording anywhere.
    expect(await screen.findByText(/The collector has not completed a run yet/)).toBeInTheDocument();
    expect(screen.getByText("waiting for its first run")).toBeInTheDocument();
    expect(screen.getByText("connected")).toBeInTheDocument();
    expect(screen.queryByText("Data connected")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/DEMO DATA|NOT A REAL INCIDENT/);
  });

  it("describes a healthy live site without any demo warning, even when the server sends none", async () => {
    const user = userEvent.setup();
    const payload = healthResponse({
      status: "healthy",
      mode: "production",
      database: "connected",
      ingestion: "connected",
      sources: { total: 23, live: 23, demo: 0, healthy: 23 },
    });
    payload.data.disclaimer = null as unknown as string;
    payload.data.coverage.label = "Public news reports since collection began";
    stubHealth(payload);
    render(<HealthPill liteMode />, { wrapper });
    await user.click(await screen.findByRole("button", { name: /Data status: Data connected/i }));
    expect(await screen.findByText(/Live data from the production database/)).toBeInTheDocument();
    expect(screen.getByText("running (synced in the last 90 minutes)")).toBeInTheDocument();
    expect(screen.getByText(/23 sources · 0 demo · 23 live/)).toBeInTheDocument();
    expect(screen.getByText(/Coverage: Public news reports since collection began/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/DEMO DATA|NOT A REAL INCIDENT|fictional/i);
  });

  it("says plainly when the collector has fallen behind", async () => {
    const user = userEvent.setup();
    stubHealth(healthResponse({ status: "degraded", mode: "production", database: "connected", ingestion: "stale" }));
    render(<HealthPill liteMode />, { wrapper });
    await user.click(await screen.findByRole("button", { name: /Data status: Degraded/i }));
    expect(await screen.findByText(/the collector is behind/i)).toBeInTheDocument();
    expect(screen.getByText(/behind: last sync was over 90 minutes ago/)).toBeInTheDocument();
  });
});

describe("HealthPill before the first check answers", () => {
  it("never says demo while it is still loading, so a live site does not flash 'Demo'", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
    render(<HealthPill liteMode={false} />, { wrapper });
    const button = screen.getByRole("button", { name: /data status: checking data/i });
    expect(button).toHaveTextContent("Checking data…");
    expect(button).not.toHaveTextContent(/demo/i);
  });

  it("says live data is connected, with no demo wording, once a live site answers", async () => {
    stubHealth(
      healthResponse({ status: "healthy", mode: "production", database: "connected", sources: { total: 8, live: 8, demo: 0, healthy: 8 } }),
    );
    render(<HealthPill liteMode={false} />, { wrapper });
    const button = await screen.findByRole("button", { name: /data status: data connected/i });
    expect(button).not.toHaveTextContent(/demo/i);
  });
});
