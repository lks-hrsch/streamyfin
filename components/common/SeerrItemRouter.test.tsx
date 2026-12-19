import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { appRouter } from "@/test-utils/stubModules";
import {
  MediaStatus,
  MediaType,
  type MovieResult,
  type TvResult,
} from "@/utils/seerr/types";
import { TouchableSeerrRouter } from "./SeerrItemRouter";

let mockSegments = ["(auth)", "(tabs)", "(more)"];

jest.mock("expo-router", () => ({ useSegments: () => mockSegments }));
jest.mock(
  "@/hooks/useAppRouter",
  () => jest.requireActual("@/test-utils/stubModules").appRouterModule,
);

const RESULT = {
  id: 2190,
  mediaType: MediaType.TV,
  name: "South Park",
} as unknown as TvResult;

const renderRouter = () =>
  render(
    <TouchableSeerrRouter
      result={RESULT}
      mediaTitle='South Park'
      releaseYear={1997}
      canRequest={true}
      posterSrc=''
      mediaType={MediaType.TV}
    >
      <Text>Card</Text>
    </TouchableSeerrRouter>,
  );

beforeEach(() => {
  mockSegments = ["(auth)", "(tabs)", "(more)"];
});

describe("TouchableSeerrRouter", () => {
  test("renders inside (more) and navigates within it", async () => {
    await renderRouter();

    await fireEvent.press(screen.getByText("Card"));

    expect(appRouter.push).toHaveBeenCalledWith({
      pathname: "/(auth)/(tabs)/(more)/seerr/page",
      params: expect.objectContaining({ mediaTitle: "South Park" }),
    });
  });

  // The TV settings tab never mounts the Seerr routes: a link there opened
  // nothing, so the card does not render at all.
  test("renders nothing in (tv-settings)", async () => {
    mockSegments = ["(auth)", "(tabs)", "(tv-settings)"];
    await renderRouter();

    expect(screen.queryByText("Card")).toBeNull();
  });
});

const gameOfThrones = {
  id: 1399,
  mediaType: MediaType.TV,
  name: "Game of Thrones",
  mediaInfo: {
    jellyfinMediaId: "jf-got",
    status: MediaStatus.PARTIALLY_AVAILABLE,
  },
} as unknown as TvResult;

const renderCard = (result: MovieResult | TvResult) =>
  render(
    <TouchableSeerrRouter
      result={result}
      mediaTitle='Title'
      releaseYear={2011}
      canRequest={false}
      posterSrc='poster'
      mediaType={result.mediaType as MediaType}
    >
      <Text>card</Text>
    </TouchableSeerrRouter>,
  );

describe("TouchableSeerrRouter and the library", () => {
  beforeEach(() => {
    mockSegments = ["(auth)", "(tabs)", "(search)"];
  });

  it("opens a Discover card of a library series on the series' own page", async () => {
    // The reported detour: Discover opened Seerr's page, and only its Play
    // button reached the series' page with the episodes.
    await renderCard(gameOfThrones);
    await fireEvent.press(screen.getByText("card"));

    expect(appRouter.push).toHaveBeenCalledTimes(1);
    expect(appRouter.push).toHaveBeenCalledWith({
      pathname: "/series/[id]",
      params: { id: "jf-got" },
    });
  });

  it("opens a details answer, which carries no media type, by the card's", async () => {
    // A request card hands over Seerr's details, which name no media type.
    const { mediaType: _, ...details } = gameOfThrones;
    await render(
      <TouchableSeerrRouter
        result={details as TvResult}
        canRequest={false}
        posterSrc='poster'
        mediaType={MediaType.TV}
      >
        <Text>card</Text>
      </TouchableSeerrRouter>,
    );
    await fireEvent.press(screen.getByText("card"));

    expect(appRouter.push).toHaveBeenCalledWith({
      pathname: "/series/[id]",
      params: { id: "jf-got" },
    });
  });

  it("opens Seerr's page for a title the library does not have", async () => {
    await renderCard({
      id: 605,
      mediaType: MediaType.MOVIE,
      title: "The Matrix Revolutions",
    } as unknown as MovieResult);
    await fireEvent.press(screen.getByText("card"));

    expect(appRouter.push).toHaveBeenCalledWith(
      expect.objectContaining({
        pathname: "/(auth)/(tabs)/(search)/seerr/page",
        params: expect.objectContaining({ id: 605, mediaType: "movie" }),
      }),
    );
  });
});
