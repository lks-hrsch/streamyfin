import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { render, screen } from "@testing-library/react-native";
import { SeriesHeader } from "./SeriesHeader";

// Whether Seerr takes an issue has its own spec (useLibraryIssue.test.tsx):
// here the button names the item it reports on.
jest.mock("@/components/seerr/LibraryIssueButton", () => ({
  LibraryIssueButton: ({ item }: { item: { Id: string } }) => {
    const { Text } = jest.requireActual("react-native");
    return <Text>{`report issue: ${item.Id}`}</Text>;
  },
}));
// The badges ask Seerr and the server for ratings; not under test.
jest.mock("@/components/Ratings", () => ({ Ratings: () => null }));

const series: BaseItemDto = {
  Id: "series-1",
  Name: "American Horror Story",
  Type: "Series",
  ProductionYear: 2011,
};

describe("SeriesHeader", () => {
  // Seerr's page offered it, and a Seerr card now opens a library series on
  // its library page instead.
  test("reports an issue for the series as a whole", async () => {
    await render(<SeriesHeader item={series} />);

    expect(screen.getByText("American Horror Story")).toBeTruthy();
    expect(screen.getByText("report issue: series-1")).toBeTruthy();
  });
});
