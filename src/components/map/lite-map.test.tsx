import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LiteMap } from "@/components/map/lite-map";
import { STATES } from "@/lib/geo/states";

const SVG_MAP = readFileSync(resolve(process.cwd(), "public/data/nigeria-svg-map.json"), "utf8");

function renderMap(extra: Partial<React.ComponentProps<typeof LiteMap>> = {}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(SVG_MAP, { status: 200, headers: { "content-type": "application/json" } })),
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LiteMap
        states={STATES}
        stats={{}}
        events={[]}
        selectedStateId={null}
        selectedEventId={null}
        onSelectState={vi.fn()}
        onSelectEvent={vi.fn()}
        onHoverState={vi.fn()}
        onHoverEvent={vi.fn()}
        {...extra}
      />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("LiteMap community layer", () => {
  it("draws no community markers unless the layer is on", async () => {
    renderMap();
    await screen.findByTestId("state-path-NG-RI");
    expect(screen.queryByTestId("community-layer")).not.toBeInTheDocument();
  });

  it("draws one labelled marker per state with reports, and none for states without", async () => {
    renderMap({ communityCounts: { "NG-RI": 3, "NG-LA": 120 }, onOpenCommunity: vi.fn() });
    const layer = await screen.findByTestId("community-layer");
    expect(within(layer).getAllByRole("link")).toHaveLength(2);
    expect(screen.getByLabelText(/3 unverified community reports in Rivers/)).toBeInTheDocument();
    expect(screen.getByLabelText(/120 unverified community reports in Lagos/)).toBeInTheDocument();
    expect(screen.queryByTestId("community-bubble-NG-KN")).not.toBeInTheDocument();
  });

  it("uses singular wording for one report", async () => {
    renderMap({ communityCounts: { "NG-RI": 1 }, onOpenCommunity: vi.fn() });
    expect(await screen.findByLabelText(/1 unverified community report in Rivers/)).toBeInTheDocument();
  });

  it("opens that state's reports by click and by keyboard, without selecting the state", async () => {
    const onOpenCommunity = vi.fn();
    const onSelectState = vi.fn();
    renderMap({ communityCounts: { "NG-RI": 3 }, onOpenCommunity, onSelectState });
    const bubble = await screen.findByTestId("community-bubble-NG-RI");
    await userEvent.click(bubble);
    expect(onOpenCommunity).toHaveBeenCalledWith("NG-RI");
    bubble.focus();
    await userEvent.keyboard("{Enter}");
    expect(onOpenCommunity).toHaveBeenCalledTimes(2);
    expect(onSelectState).not.toHaveBeenCalled();
  });

  it("draws reports that named a local government at that LGA, and opens that LGA's reports", async () => {
    const onOpenCommunity = vi.fn();
    renderMap({
      communityCounts: {},
      communityPlaces: [
        { stateId: "NG-RI", lga: "Port-Harcourt", count: 4, lat: 4.8156, lng: 7.0498 },
        { stateId: "NG-LA", lga: "Ikeja", count: 1, lat: 6.6018, lng: 3.3515 },
      ],
      onOpenCommunity,
    });
    const place = await screen.findByTestId("community-place-NG-RI-Port-Harcourt");
    expect(screen.getByLabelText(/4 unverified community reports in Port-Harcourt, Rivers/)).toBeInTheDocument();
    expect(screen.getByLabelText(/1 unverified community report in Ikeja, Lagos/)).toBeInTheDocument();
    await userEvent.click(place);
    expect(onOpenCommunity).toHaveBeenCalledWith("NG-RI", "Port-Harcourt");
    // Keyboard works too, and a state-wide bubble opens the state without a local government.
    place.focus();
    await userEvent.keyboard("{Enter}");
    expect(onOpenCommunity).toHaveBeenCalledTimes(2);
  });

  it("says state-wide bubbles are for reports that named no local government", async () => {
    renderMap({ communityCounts: { "NG-RI": 2 }, communityPlaces: [], onOpenCommunity: vi.fn() });
    expect(await screen.findByLabelText(/2 unverified community reports in Rivers that did not name a local government/)).toBeInTheDocument();
  });
});
