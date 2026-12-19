import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import type { ReactNode } from "react";
import { clearMmkv } from "@/test-utils/mmkv";
import { clearSecureStore } from "@/test-utils/secureStore";
import {
  addServerToList,
  credentialKey,
  getAccountCredential,
  getPreviousServers,
  type ServerCredential,
  saveAccountCredential,
} from "@/utils/secureCredentials";
import { getSeerrPassword, saveSeerrPassword } from "@/utils/seerrPassword";
import { PreviousServersList } from "./PreviousServersList";

// The wired MMKV double's hook never changes its value, so the list would
// stay empty: this one starts from what the saved servers hold and follows
// only its own setter, not writes made to storage behind its back.
jest.mock("react-native-mmkv", () => {
  const { useState } = jest.requireActual("react");
  const double = jest.requireActual("@/test-utils/mmkv").mmkvModule;
  const mmkv = double.createMMKV();
  return {
    ...double,
    useMMKVString: (key: string) => {
      const [value, setValue] = useState(() => mmkv.getString(key));
      return [
        value,
        (next: string) => {
          mmkv.set(key, next);
          setValue(next);
        },
      ];
    },
  };
});
// The swipeable needs the native worklets runtime, which has no jest surface;
// the rows inside it are what the spec reads.
jest.mock("react-native-gesture-handler/ReanimatedSwipeable", () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }) => children,
}));
jest.mock(
  "@/providers/GlobalModalProvider",
  () => jest.requireActual("@/test-utils/appProviders").globalModalModule,
);
// The provider's removal also ends the sessions on the server, which its own
// spec covers: what it forgets on the device is the real thing here.
jest.mock("@/providers/JellyfinProvider", () => {
  const credentials = jest.requireActual("@/utils/secureCredentials");
  return {
    useJellyfin: () => ({
      removeSavedCredential: credentials.deleteAccountCredential,
      removeSavedServer: credentials.removeServerFromList,
    }),
  };
});

const SERVER = "https://jellyfin.example.com";
const OTHER_SERVER = "https://other.example.com";
const EMPTY_SERVER = "https://empty.example.com";
const FAILING_SERVER = "https://failing.example.com";

const credential = (serverUrl: string, userId: string): ServerCredential => ({
  serverUrl,
  serverName: "Home",
  token: `token-${userId}`,
  userId,
  username: `user-${userId}`,
  savedAt: 1,
  securityType: "none",
});

let refuse: jest.SpyInstance | undefined;

beforeEach(() => {
  clearMmkv();
  clearSecureStore();
});

afterEach(() => {
  refuse?.mockRestore();
  refuse = undefined;
});

describe("PreviousServersList", () => {
  // Clear all only emptied the list: the credentials and the Seerr passwords
  // stayed in the keychain, under keys nothing could reach any more.
  test("clear all forgets what the keychain holds for every saved server", async () => {
    await saveAccountCredential(credential(SERVER, "a"));
    await saveAccountCredential(credential(OTHER_SERVER, "b"));
    await saveSeerrPassword(SERVER, "a", "seerr-a");
    await saveSeerrPassword(OTHER_SERVER, "b", "seerr-b");
    addServerToList(EMPTY_SERVER);
    await render(<PreviousServersList onServerSelect={jest.fn()} />);

    await fireEvent.press(screen.getByText("server.clear_button"));

    await waitFor(() =>
      expect(screen.queryByText("server.clear_button")).toBeNull(),
    );
    expect(getPreviousServers()).toEqual([]);
    expect(await getAccountCredential(SERVER, "a")).toBeNull();
    expect(await getAccountCredential(OTHER_SERVER, "b")).toBeNull();
    expect(await getSeerrPassword(SERVER, "a")).toBeNull();
    expect(await getSeerrPassword(OTHER_SERVER, "b")).toBeNull();
  });

  // A refused delete must not keep the servers after it in the keychain. The
  // list keeps the order the servers were saved in, so the refusing one is
  // saved first: a loop that stopped at it would leave both others behind.
  test("clear all goes on past a server whose removal fails", async () => {
    await saveAccountCredential(credential(FAILING_SERVER, "x"));
    await saveAccountCredential(credential(SERVER, "a"));
    await saveAccountCredential(credential(OTHER_SERVER, "b"));
    await saveSeerrPassword(SERVER, "a", "seerr-a");
    await saveSeerrPassword(OTHER_SERVER, "b", "seerr-b");
    const deleteItem = SecureStore.deleteItemAsync;
    refuse = jest
      .spyOn(SecureStore, "deleteItemAsync")
      .mockImplementation((key, options) =>
        key === credentialKey(FAILING_SERVER, "x")
          ? Promise.reject(new Error("User interaction is not allowed"))
          : deleteItem(key, options),
      );
    await render(<PreviousServersList onServerSelect={jest.fn()} />);

    await fireEvent.press(screen.getByText("server.clear_button"));

    await waitFor(() =>
      expect(screen.queryByText("user-a • server.saved")).toBeNull(),
    );
    expect(getPreviousServers().map((server) => server.address)).toEqual([
      FAILING_SERVER,
    ]);
    expect(await getAccountCredential(SERVER, "a")).toBeNull();
    expect(await getAccountCredential(OTHER_SERVER, "b")).toBeNull();
    expect(await getSeerrPassword(SERVER, "a")).toBeNull();
    expect(await getSeerrPassword(OTHER_SERVER, "b")).toBeNull();
    // The one that would not go stays listed, so the user can try again.
    expect(screen.getByText("user-x • server.saved")).toBeTruthy();
    expect(await getAccountCredential(FAILING_SERVER, "x")).not.toBeNull();
  });
});
