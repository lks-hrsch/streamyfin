import { FlashList } from "@shopify/flash-list";
import { act, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import {
  FlatList,
  Platform,
  RefreshControl,
  ScrollView,
  SectionList,
  Text,
} from "react-native";

// Pins patches/react-native-tvos@0.88.1-0.patch. UIKit throws when a Mac
// idiom app attaches a UIRefreshControl before macOS 27
// (`-[UIRefreshControl didMoveToSuperview]` →
// `_throwForUnsupportedMacIdiomBehaviorWithReason:`), and the uncaught
// exception ends the app: the TestFlight Mac build crashed on launch on
// macOS 15.7.4 as soon as Home mounted its pull to refresh. The patch extends
// ScrollView's own tvOS condition, the one place every scroll view's
// `refreshControl` passes on iOS, so no screen has to remember it.
//
// React Native's Jest preset replaces ScrollView with a mock that renders the
// control whatever the platform, so this spec loads the real one. If a
// react-native bump leaves the patch unapplied, the Mac cases below fail.
jest.unmock("react-native/Libraries/Components/ScrollView/ScrollView");
// On Android the control wraps the scroll view. The preset's double drops its
// children, which leaves FlashList measuring rows that never mount, so this
// one keeps them, as the native layout does.
jest.mock(
  "react-native/Libraries/Components/RefreshControl/RefreshControl",
  () => {
    const { createElement } = jest.requireActual("react");
    const RCTRefreshControl = jest
      .requireActual(
        "react-native/Libraries/ReactNative/requireNativeComponent",
      )
      .default("RCTRefreshControl");
    return {
      __esModule: true,
      default: ({ children }: { children?: unknown }) =>
        createElement(RCTRefreshControl, null, children),
    };
  },
);

const original = {
  OS: Platform.OS,
  isTV: Platform.isTV,
  isMacCatalyst: Platform.OS === "ios" && Platform.isMacCatalyst,
  Version: Platform.Version,
};

type Target = {
  OS?: "ios" | "android";
  isTV?: boolean;
  isMacCatalyst?: boolean;
  Version?: string | number;
};

const setPlatform = (target: Target) => {
  for (const [key, value] of Object.entries({ ...original, ...target })) {
    Object.defineProperty(Platform, key, { value, configurable: true });
  }
};

const onRefresh = () => {};

// What RefreshControl mounts natively; the double above draws it as this.
const mountedRefreshControls = () =>
  screen.container.queryAll((node) => node.type === "RCTRefreshControl").length;

const scrollViews = {
  ScrollView: () => (
    <ScrollView
      refreshControl={
        <RefreshControl refreshing={false} onRefresh={onRefresh} />
      }
    >
      <Text>row</Text>
    </ScrollView>
  ),
  // VirtualizedList builds the control from onRefresh and hands it to
  // react-native's ScrollView.
  FlatList: () => (
    <FlatList
      data={["row"]}
      renderItem={({ item }) => <Text>{item}</Text>}
      refreshing={false}
      onRefresh={onRefresh}
    />
  ),
  SectionList: () => (
    <SectionList
      sections={[{ title: "section", data: ["row"] }]}
      renderItem={({ item }) => <Text>{item}</Text>}
      refreshing={false}
      onRefresh={onRefresh}
    />
  ),
  // FlashList builds it from onRefresh too and renders Animated.ScrollView,
  // which is react-native's ScrollView on iOS.
  FlashList: () => (
    <FlashList
      data={["row"]}
      renderItem={({ item }) => <Text>{item}</Text>}
      refreshing={false}
      onRefresh={onRefresh}
    />
  ),
};

// FlashList reports its first layout a frame later; letting that frame run
// inside act keeps its state update from landing after the test.
const renderList = async (List: () => ReactElement) => {
  await render(<List />);
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
};

afterEach(() => setPlatform({}));

describe.each(Object.entries(scrollViews))("%s", (_, List) => {
  it("keeps pull to refresh on an iPhone or iPad", async () => {
    setPlatform({ OS: "ios", Version: "18.7" });
    await renderList(List);
    expect(mountedRefreshControls()).toBe(1);
  });

  it.each(["15.7.4", "15.8.2", "26.1"])(
    "leaves it out on the Mac on macOS %s",
    async (Version) => {
      setPlatform({ OS: "ios", isMacCatalyst: true, Version });
      await renderList(List);
      expect(mountedRefreshControls()).toBe(0);
    },
  );

  it.each(["27.0", "27.2", "28.1"])(
    "keeps it on the Mac on macOS %s",
    async (Version) => {
      setPlatform({ OS: "ios", isMacCatalyst: true, Version });
      await renderList(List);
      expect(mountedRefreshControls()).toBe(1);
    },
  );

  // Guessing wrong crashes the app, so an unknown version counts as too old.
  it("leaves it out on the Mac when the version does not parse", async () => {
    setPlatform({ OS: "ios", isMacCatalyst: true, Version: "" });
    await renderList(List);
    expect(mountedRefreshControls()).toBe(0);
  });

  it("still leaves it out on tvOS", async () => {
    setPlatform({ OS: "ios", isTV: true, Version: "26.0" });
    await renderList(List);
    expect(mountedRefreshControls()).toBe(0);
  });

  it("keeps it on Android", async () => {
    setPlatform({ OS: "android", Version: 35 });
    await renderList(List);
    expect(mountedRefreshControls()).toBe(1);
  });
});
