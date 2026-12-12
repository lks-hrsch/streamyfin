import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SEERR_BACKDROP_ASPECT_RATIO } from "@/constants/Seerr";
import { POSTER_ASPECT_RATIO } from "@/constants/Values";
import SeerrPoster from "./SeerrPoster";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
// The card renders nothing outside a tab group that mounts the Seerr routes.
jest.mock("expo-router", () => ({
  useSegments: () => ["(auth)", "(tabs)", "(home)"],
}));
jest.mock(
  "@/hooks/useAppRouter",
  () => jest.requireActual("@/test-utils/stubModules").appRouterModule,
);
// The Seerr client and the signed-in user are network and storage behind it.
jest.mock("@/hooks/useSeerr", () => {
  const seerr = {
    seerrApi: { imageProxy: (path?: string) => path && `https://seerr${path}` },
    seerrUser: undefined,
    getTitle: () => "Dune",
    getYear: () => 2021,
    getMediaType: () => "movie",
  };
  return { useSeerr: () => seerr };
});

const item = { id: 1, posterPath: "/p.jpg", backdropPath: "/b.jpg" };

const box = async (props: { horizontal?: boolean }) => {
  await render(<SeerrPoster item={item as never} {...props} />);
  return screen.getByTestId("seerr-poster-box").props;
};

describe("SeerrPoster", () => {
  // Issue #2253: the box asked for its ratio with a class built at runtime,
  // which no stylesheet holds, so the box got a ratio only when some other file
  // had registered the same class, and its request kept that class empty for
  // the files that write it out whole.
  test("sizes a poster by style", async () => {
    const props = await box({});
    expect(StyleSheet.flatten(props.style).aspectRatio).toBe(
      POSTER_ASPECT_RATIO,
    );
  });

  test("sizes a backdrop by style", async () => {
    const props = await box({ horizontal: true });
    expect(StyleSheet.flatten(props.style).aspectRatio).toBe(
      SEERR_BACKDROP_ASPECT_RATIO,
    );
  });
});
