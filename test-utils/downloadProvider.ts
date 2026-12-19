/**
 * The downloads a spec says are on the device, by item id: `useDownload`'s
 * `getDownloadedItemById` answers from it. Set a record for a scenario and
 * call `clearDownloadedRecords()` in `beforeEach`.
 */
export const downloadedRecords: Record<string, object> = {};

export const clearDownloadedRecords = () => {
  for (const id of Object.keys(downloadedRecords)) delete downloadedRecords[id];
};

/**
 * `@/providers/DownloadProvider` for a spec that only looks a download up by
 * id: the real one reads the file system and native storage. Not wired; a
 * spec adds it with one line:
 *
 * ```ts
 * jest.mock("@/providers/DownloadProvider", () =>
 *   jest.requireActual("@/test-utils/downloadProvider").downloadProviderModule,
 * );
 * ```
 */
export const downloadProviderModule = {
  useDownload: () => ({
    getDownloadedItemById: (id: string) => downloadedRecords[id],
  }),
};
