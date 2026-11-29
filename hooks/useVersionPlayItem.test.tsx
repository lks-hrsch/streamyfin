import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { getDefaultStore } from "jotai";
import { apiAtom } from "@/providers/JellyfinProvider";
import type { makeApi } from "@/test-utils/jellyfinApi";
import { JotaiQueryWrapper } from "@/test-utils/queryWrapper";
import { useVersionPlayItem } from "./useVersionPlayItem";

jest.mock(
  "@/providers/JellyfinProvider",
  () =>
    jest.requireActual("@/test-utils/jellyfinProvider").jellyfinProviderModule,
);
// The downloads database is file system and native storage; whether the
// item is downloaded is all this spec needs of it.
const mockDownloads: Record<string, object> = {};
jest.mock("@/providers/DownloadProvider", () => ({
  useDownload: () => ({
    getDownloadedItemById: (id: string) => mockDownloads[id],
  }),
}));

const api = getDefaultStore().get(apiAtom) as ReturnType<typeof makeApi>;

const primary: BaseItemDto = {
  Id: "primary",
  Type: "Episode",
  RunTimeTicks: 1_000,
  UserData: { Key: "primary", PlaybackPositionTicks: 100, Played: false },
};
const alternate: BaseItemDto = {
  Id: "alt",
  Type: "Episode",
  RunTimeTicks: 2_000,
  UserData: { Key: "alt", PlaybackPositionTicks: 900, Played: false },
};
const versions = [{ Id: "primary" }, { Id: "alt" }];

const render = (mediaSourceId: string) =>
  renderHook(() => useVersionPlayItem(primary, versions, mediaSourceId), {
    wrapper: JotaiQueryWrapper,
  });

const askedForTheVersion = () =>
  api.mock.history.get.some((request) =>
    /\/Items\/alt\b/.test(request.url ?? ""),
  );

/**
 * Waits for the server's version, and lets a version item request it allows
 * answer: before the version is in, nothing is asked for whatever the item,
 * which would pass without the gate under test being tried at all.
 */
const settle = async () => {
  await waitFor(() =>
    expect(
      api.mock.history.get.some((request) =>
        /\/System\/Info\/Public/.test(request.url ?? ""),
      ),
    ).toBe(true),
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

beforeEach(() => {
  for (const id of Object.keys(mockDownloads)) delete mockDownloads[id];
  api.mock.reset();
  api.mock
    .onGet(/\/System\/Info\/Public/)
    .reply(200, { Version: "12.0.0", ProductName: "Jellyfin Server" });
  api.mock.onGet(/\/Items\/alt\b/).reply(200, alternate);
});

// Jellyfin 12 keeps a resume point per version: the primary's would start
// the alternate cut at a position that belongs to another version.
test("hands Play the selected version's resume point and runtime", async () => {
  const { result } = await render("alt");

  await waitFor(() =>
    expect(result.current.playItem?.UserData?.PlaybackPositionTicks).toBe(900),
  );
  expect(result.current.playItem).toMatchObject({
    Id: "primary",
    RunTimeTicks: 2_000,
  });
  expect(result.current.isPending).toBe(false);
});

test("hands Play the item as it is for its primary version", async () => {
  const { result } = await render("primary");
  await settle();

  expect(result.current.playItem).toBe(primary);
  expect(askedForTheVersion()).toBe(false);
});

// Play can open the download, whose position is the item's.
test("keeps a downloaded item's own resume point", async () => {
  mockDownloads.primary = { item: primary };

  const { result } = await render("alt");
  await settle();

  expect(result.current.playItem).toBe(primary);
  expect(result.current.isPending).toBe(false);
  expect(askedForTheVersion()).toBe(false);
});
