import {
  accessibilityLabel,
  background,
  frame,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { act, render } from "@testing-library/react-native";
import type React from "react";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { MediaSourceButton } from "@/components/MediaSourceButton";
import {
  type SelectedOptions,
  useDefaultPlayOptions,
} from "@/hooks/useDefaultPlaySettings";
import {
  DIRECTORS_CUT,
  THEATRICAL,
  TWO_VERSION_MOVIE,
} from "@/test-utils/mediaVersions";
import { stubReactNative } from "@/test-utils/reactNative";
import { useSettings } from "@/utils/atoms/settings";
import type { OptionGroup } from "./PlatformDropdown";

// What the button hands the dropdown: the native label and the options.
let mockDropdownProps: {
  nativeLabel?: React.ReactNode;
  groups?: OptionGroup[];
} = {};
jest.mock("./PlatformDropdown", () => ({
  PlatformDropdown: (props: typeof mockDropdownProps) => {
    mockDropdownProps = props;
    return null;
  },
}));
// The SwiftUI views stand in as views that keep what they were given.
jest.mock("@expo/ui/swift-ui", () => {
  const { View } = jest.requireActual("react-native");
  return {
    Image: (props: object) => <View testID='swiftui-image' {...props} />,
    ProgressView: (props: object) => (
      <View testID='swiftui-progress' {...props} />
    ),
  };
});
// One object for every render: the page seeds its selection anew when the
// settings change identity.
const mockSettings = {
  subtitleMode: "Always",
  defaultSubtitleLanguage: { ThreeLetterISOLanguageName: "ger" },
};
jest.mock("@/utils/atoms/settings", () => ({
  useSettings: () => ({ settings: mockSettings }),
}));
jest.mock(
  "@/providers/DownloadProvider",
  () => jest.requireActual("@/test-utils/appProviders").downloadModule,
);

const MOVIE: BaseItemDto = {
  Id: "movie-1",
  Type: "Movie",
  MediaSources: [{ Id: "source-1", MediaStreams: [] }],
};
const COLORS = { primary: "#7c3aed", text: "#ffffff" };

const renderButton = async (item?: BaseItemDto) => {
  await render(
    <MediaSourceButton
      item={item}
      selectedOptions={{} as never}
      setSelectedOptions={jest.fn()}
      colors={COLORS}
    />,
  );
  return render(<View>{mockDropdownProps.nativeLabel}</View>);
};

beforeEach(() => {
  mockDropdownProps = {};
  stubReactNative({ OS: "ios" });
});

describe("MediaSourceButton", () => {
  // A React Native trigger inside the SwiftUI menu is hosted in a view whose
  // frame both layout engines set, and the button could be left below its
  // place on the page. A label drawn by SwiftUI has nothing to be hosted.
  test("draws its label in SwiftUI on iOS: the list symbol on the poster's color", async () => {
    const { getByTestId } = await renderButton(MOVIE);

    const image = getByTestId("swiftui-image");
    expect(image.props.systemName).toBe("list.bullet");
    expect(image.props.color).toBe(COLORS.text);
    expect(image.props.modifiers).toEqual([
      frame({ width: 48, height: 48 }),
      background("#7c3aedb3", shapes.circle()),
      accessibilityLabel("item_card.media_options"),
    ]);
  });

  // The progress view stands for the button while it loads, so a screen
  // reader names it as the button, not as a bare progress indicator.
  test("shows a native progress view on that circle until the item is there", async () => {
    const { getByTestId, queryByTestId } = await renderButton(undefined);

    expect(queryByTestId("swiftui-image")).toBeNull();
    expect(getByTestId("swiftui-progress").props.modifiers).toEqual([
      frame({ width: 48, height: 48 }),
      background("#7c3aedb3", shapes.circle()),
      accessibilityLabel("item_card.media_options"),
    ]);
  });

  test("keeps its React Native trigger alone on Android", async () => {
    stubReactNative({ OS: "android" });
    await renderButton(MOVIE);

    expect(mockDropdownProps.nativeLabel).toBeUndefined();
  });
});

/** The button as the item page holds it, the page's defaults effect included. */
let current: SelectedOptions;
const Page = ({ item }: { item: BaseItemDto }) => {
  const { settings } = useSettings();
  const [options, setOptions] = useState<SelectedOptions>();
  const defaults = useDefaultPlayOptions(item, settings);
  useEffect(() => setOptions(defaults), [defaults]);
  if (!options) return null;
  current = options;
  return (
    <MediaSourceButton
      item={item}
      selectedOptions={options}
      setSelectedOptions={setOptions}
    />
  );
};

const selected = () => ({
  version: current.mediaSource?.Id,
  audio: current.audioIndex,
  subtitle: current.subtitleIndex,
});

/** Presses an option of the menu, as the user would. */
const choose = async (title: string, value: unknown) => {
  const option = mockDropdownProps.groups
    ?.find((group) => group.title === title)
    ?.options.find((o) => "value" in o && o.value === value);
  if (!option || !("onPress" in option)) {
    throw new Error(`no option in ${title}`);
  }
  await act(async () => option.onPress?.());
};
const chooseVersion = (version: typeof THEATRICAL) =>
  choose("item_card.video", version);
const chooseAudio = (index: number) => choose("item_card.audio", index);
const chooseSubtitle = (index: number) =>
  choose("item_card.subtitles.label", index);

describe("switching the version", () => {
  test("turns on the preferred subtitle language only the new version has", async () => {
    await render(<Page item={TWO_VERSION_MOVIE} />);
    expect(selected()).toEqual({ version: "movie-1", audio: 1, subtitle: -1 });

    await chooseVersion(DIRECTORS_CUT);

    expect(selected()).toEqual({
      version: "movie-1-cut",
      audio: 2,
      subtitle: 4,
    });
  });

  test("takes a picked audio track along, there and back", async () => {
    await render(<Page item={TWO_VERSION_MOVIE} />);
    await chooseAudio(2);

    await chooseVersion(DIRECTORS_CUT);
    expect(selected().audio).toBe(1);

    await chooseVersion(THEATRICAL);
    expect(selected().audio).toBe(2);
  });

  test("keeps subtitles off when the user turned them off", async () => {
    await render(<Page item={TWO_VERSION_MOVIE} />);
    await chooseVersion(DIRECTORS_CUT);
    await chooseSubtitle(-1);

    await chooseVersion(THEATRICAL);
    await chooseVersion(DIRECTORS_CUT);

    expect(selected().subtitle).toBe(-1);
  });

  test("forgets the picks of the item before", async () => {
    const view = await render(<Page item={TWO_VERSION_MOVIE} />);
    await chooseAudio(2);

    const next = structuredClone(TWO_VERSION_MOVIE);
    next.Id = "movie-2";
    await view.rerender(<Page item={next} />);
    await chooseVersion(next.MediaSources![1]);

    expect(selected().audio).toBe(2);
  });

  // Marking the item played refetches it: a new item object, the same
  // versions. The button used to put the first version back under the other
  // version's track indexes.
  test("stays on the chosen version when the item is fetched again", async () => {
    const view = await render(<Page item={TWO_VERSION_MOVIE} />);
    await chooseVersion(DIRECTORS_CUT);
    const before = selected();

    await view.rerender(
      <Page
        item={{ ...TWO_VERSION_MOVIE, UserData: { Played: true, Key: "x" } }}
      />,
    );

    expect(selected()).toEqual(before);
  });
});
