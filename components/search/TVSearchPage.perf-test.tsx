import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { useState } from "react";
import { measureRenders } from "reassure";
import { TVSearchPage } from "@/components/search/TVSearchPage";
import { resetPerfRunState } from "@/test-utils/perfRun";
import { createPerfWrapper } from "@/test-utils/queryWrapper";
import {
  makeSeerrApi,
  makeUseSeerr,
  type SeerrReply,
} from "@/test-utils/seerr";
import type {
  DiscoverSlider,
  MovieResult,
  TvResult,
} from "@/utils/seerr/types";
import { DiscoverSliderType, MediaType } from "@/utils/seerr/types";

// The native tvOS search bar: a TextInput that answers changeText the way the
// SwiftUI view does, so a scenario can type.
jest.mock("@/modules/tv-search", () => {
  const React = jest.requireActual("react");
  const { TextInput } = jest.requireActual("react-native");
  return {
    TvSearchView: ({ onChangeText, placeholder }: any) =>
      React.createElement(TextInput, {
        placeholder,
        onChangeText: (text: string) =>
          onChangeText?.({ nativeEvent: { text } }),
      }),
  };
});
// The poster's glass is a native view; a result here is its name and press.
jest.mock("@/components/tv/TVPosterCard", () => {
  const React = jest.requireActual("react");
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    TVPosterCard: ({ item, onPress, onLongPress }: any) =>
      React.createElement(
        Pressable,
        { onPress, onLongPress },
        React.createElement(Text, null, item.Name),
      ),
  };
});
// The Seerr client is the real `SeerrApi` on an adapter that answers from
// `reply` below; the hook that hands it out is the only thing replaced.
jest.mock("@/hooks/useSeerr", () => ({
  ...jest.requireActual("@/hooks/useSeerr"),
  useSeerr: () => mockUseSeerr(),
}));
// Decoding is native; the element stays so its renders count.
jest.mock(
  "@/components/common/ServerImage",
  () => jest.requireActual("@/test-utils/serverImage").serverImageModule,
);

const items = (
  prefix: string,
  type: BaseItemDto["Type"],
  count: number,
): BaseItemDto[] =>
  Array.from({ length: count }, (_, index) => ({
    Id: `${prefix}-${index}`,
    Name: `${prefix} ${index}`,
    Type: type,
  }));

const movieResults = (count: number): MovieResult[] =>
  Array.from({ length: count }, (_, index) => ({
    id: 10_000 + index,
    mediaType: MediaType.MOVIE,
    title: `Found Movie ${index}`,
    originalTitle: `Found Movie ${index}`,
    overview: `A film about ${index}.`,
    posterPath: `/movie-${index}.jpg`,
    releaseDate: "2023-01-15",
    genreIds: [28],
    voteAverage: 7.2,
    voteCount: 500,
    popularity: 60,
    adult: false,
    originalLanguage: "en",
    video: false,
  }));

const tvResults = (count: number): TvResult[] =>
  Array.from({ length: count }, (_, index) => ({
    id: 20_000 + index,
    mediaType: MediaType.TV,
    name: `Found Series ${index}`,
    originalName: `Found Series ${index}`,
    overview: `A series about ${index}.`,
    posterPath: `/tv-${index}.jpg`,
    firstAirDate: "2022-01-01",
    genreIds: [18],
    voteAverage: 7.8,
    voteCount: 900,
    popularity: 70,
    originCountry: ["US"],
    originalLanguage: "en",
  }));

const resultsPage = (results: unknown[]) => ({
  page: 1,
  totalPages: 1,
  totalResults: results.length,
  results,
});

const reply: SeerrReply = ({ url }) => {
  if (url === "/api/v1/discover/trending") {
    return { data: resultsPage(movieResults(6)) };
  }
  if (url === "/api/v1/discover/movies") {
    return { data: resultsPage(movieResults(6)) };
  }
  if (url === "/api/v1/discover/tv") {
    return { data: resultsPage(tvResults(6)) };
  }
  return { data: {}, status: 200 };
};

const sliders = [
  DiscoverSliderType.TRENDING,
  DiscoverSliderType.POPULAR_MOVIES,
  DiscoverSliderType.POPULAR_TV,
].map((type, index) => ({
  id: index + 1,
  type,
  order: index,
  enabled: true,
  isBuiltIn: true,
})) as DiscoverSlider[];

const seerrApi = makeSeerrApi(reply);
const mockUseSeerr = makeUseSeerr(seerrApi);

const SECTIONS: { key: string; type: BaseItemDto["Type"]; count: number }[] = [
  { key: "Movie", type: "Movie", count: 12 },
  { key: "Series", type: "Series", count: 10 },
  { key: "Episode", type: "Episode", count: 8 },
  { key: "BoxSet", type: "BoxSet", count: 6 },
  { key: "Actor", type: "Person", count: 8 },
  { key: "Studio", type: "Studio", count: 5 },
  { key: "Artist", type: "MusicArtist", count: 6 },
  { key: "Album", type: "MusicAlbum", count: 6 },
  { key: "Song", type: "Audio", count: 10 },
  { key: "Playlist", type: "Playlist", count: 5 },
];

const SORTS = ["Name", "Date Added"];
const ORDERS = ["Ascending", "Descending"];

/**
 * The route over TVSearchPage: the search text and the sort the user refines, with the results a typed query returns.
 */
const Harness = () => {
  const [search, setSearch] = useState("");
  const [sortIndex, setSortIndex] = useState(0);
  const [orderIndex, setOrderIndex] = useState(0);

  const typed = search.length > 0;
  const matches = (name: string) =>
    !typed || name.toLowerCase().includes(search.toLowerCase());
  const order = (list: BaseItemDto[]) =>
    orderIndex === 0 ? list : [...list].reverse();

  const section = (key: string) => {
    const def = SECTIONS.find((s) => s.key === key)!;
    return order(items(key, def.type, def.count)).filter((item) =>
      matches(item.Name!),
    );
  };

  return (
    <TVSearchPage
      search={search}
      setSearch={setSearch}
      debouncedSearch={search}
      movies={section("Movie")}
      series={section("Series")}
      episodes={section("Episode")}
      collections={section("BoxSet")}
      actors={section("Actor")}
      studios={section("Studio")}
      artists={section("Artist")}
      albums={section("Album")}
      songs={section("Song")}
      playlists={section("Playlist")}
      loading={false}
      noResults={typed && section("Movie").length === 0}
      onItemPress={() => {}}
      onItemLongPress={() => {}}
      sortButtons={{
        sortValue: SORTS[sortIndex],
        onSortPress: () => setSortIndex((index) => (index + 1) % SORTS.length),
        orderValue: ORDERS[orderIndex],
        onOrderPress: () =>
          setOrderIndex((index) => (index + 1) % ORDERS.length),
      }}
      seerrNotInLibrary={typed ? [...movieResults(3), ...tvResults(3)] : []}
      onSeerrResultPress={() => {}}
      discoverSliders={sliders}
    />
  );
};

const flushQueries = async () => {
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(50);
    });
  }
};

describe("TVSearchPage Performance", () => {
  test("Discover rows, multi-section results, and query/sort refinement", async () => {
    const { Wrapper } = createPerfWrapper();

    await measureRenders(<Harness />, {
      wrapper: Wrapper,
      beforeEach: resetPerfRunState,
      scenario: async () => {
        // Nothing typed: the page shows Seerr's Discover rows.
        await screen.findAllByText("Found Movie 0");
        await flushQueries();

        // Refine the query: every keystroke redraws the sections, Seerr's
        // titles the library lacks after them.
        const field = screen.getByPlaceholderText("Search...");
        await act(async () => {
          await fireEvent.changeText(field, "Movie");
        });
        await screen.findByText("Movie 0");
        await act(async () => {
          await fireEvent.changeText(field, "Movie 1");
        });

        // Sort and order buttons cycle the ordering the row renders.
        await act(async () => {
          await fireEvent.press(screen.getByText("Name"));
        });
        await screen.findByText("Date Added");
        await act(async () => {
          await fireEvent.press(screen.getByText("Ascending"));
        });
        await screen.findByText("Descending");

        // Clearing the query brings the Discover rows back.
        await act(async () => {
          await fireEvent.changeText(field, "");
        });
        await screen.findAllByText("Found Series 0");
        await flushQueries();
      },
    });
  });
});
