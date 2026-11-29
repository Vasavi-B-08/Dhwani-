import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";

describe("approval API action", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts approval only to the approve endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ advisory: { status: "approved" }, plan: {} }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await api.approve(23);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/advisories\/23\/approve$/),
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock.mock.calls[0][0]).not.toMatch(/\/later|\/decline/);
  });
});
