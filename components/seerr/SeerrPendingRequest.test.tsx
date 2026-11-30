import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { toast } from "sonner-native";
import { Permission } from "@/utils/seerr/permissions";
import {
  MediaRequestStatus,
  MediaType,
  type MovieDetails,
  type TvDetails,
} from "@/utils/seerr/types";
import {
  LibraryPendingRequest,
  SeerrPendingRequest,
} from "./SeerrPendingRequest";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, values?: { user?: string }) =>
      values?.user ? `${key}:${values.user}` : key,
  }),
}));

// Seerr's client and session are the boundary: who the user is, and the
// decision that reaches Seerr.
const mockApprove = jest.fn();
const mockDecline = jest.fn();
const mockRefresh = jest.fn();
const mockMovieDetails = jest.fn();
let mockPermissions = Permission.MANAGE_REQUESTS;
jest.mock("@/hooks/useSeerr", () => ({
  useSeerr: () => ({
    seerrApi: {
      approveRequest: mockApprove,
      declineRequest: mockDecline,
      movieDetails: mockMovieDetails,
    },
    seerrUser: { id: 1, permissions: mockPermissions },
    refreshAfterRequest: mockRefresh,
  }),
}));

const gameOfThrones = {
  id: 1399,
  mediaInfo: {
    requests: [
      {
        id: 3,
        type: MediaType.TV,
        status: MediaRequestStatus.PENDING,
        requestedBy: { displayName: "streamyfin-test" },
      },
    ],
  },
} as unknown as TvDetails;

beforeEach(() => {
  mockPermissions = Permission.MANAGE_REQUESTS;
  mockApprove.mockReset().mockResolvedValue({});
  mockDecline.mockReset().mockResolvedValue({});
});

describe("SeerrPendingRequest", () => {
  it("lets a manager approve a waiting request, and reads the title again", async () => {
    const onDecided = jest.fn();
    await render(
      <SeerrPendingRequest details={gameOfThrones} onDecided={onDecided} />,
    );

    expect(screen.getByText("seerr.requested_by:streamyfin-test")).toBeTruthy();
    await fireEvent.press(screen.getByText("seerr.approve"));

    await waitFor(() => expect(onDecided).toHaveBeenCalled());
    expect(mockApprove).toHaveBeenCalledWith(3);
    expect(toast.success).toHaveBeenCalledWith("seerr.toasts.request_approved");
    // The detail query the library page shares with Seerr's page.
    expect(mockRefresh).toHaveBeenCalledWith({
      mediaType: MediaType.TV,
      mediaId: 1399,
    });
  });

  it("declines, and says so when Seerr refuses", async () => {
    mockDecline.mockRejectedValue(new Error("403"));
    await render(<SeerrPendingRequest details={gameOfThrones} />);
    await fireEvent.press(screen.getByText("seerr.decline"));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "seerr.toasts.failed_to_decline_request",
      ),
    );
    expect(mockDecline).toHaveBeenCalledWith(3);
  });

  it("sends one decision for a double press", async () => {
    // Android TV can deliver one press twice; Seerr refuses the second, and
    // its error read as the approval failing.
    let resolve: (value: unknown) => void = () => {};
    mockApprove.mockReturnValue(
      new Promise((r) => {
        resolve = r;
      }),
    );
    await render(<SeerrPendingRequest details={gameOfThrones} />);
    await fireEvent.press(screen.getByText("seerr.approve"));
    await fireEvent.press(screen.getByText("seerr.approve"));
    resolve({});

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "seerr.toasts.request_approved",
      ),
    );
    expect(mockApprove).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("takes no second decision while the title is read again", async () => {
    // Seerr's answer came before the page read the title again: until then
    // the block stayed, Decline still took a press, and both calls went out
    // with a success toast each.
    let refreshed: (value?: unknown) => void = () => {};
    mockRefresh.mockReturnValueOnce(
      new Promise((resolve) => {
        refreshed = resolve;
      }),
    );
    await render(<SeerrPendingRequest details={gameOfThrones} />);
    await fireEvent.press(screen.getByText("seerr.approve"));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "seerr.toasts.request_approved",
      ),
    );

    await fireEvent.press(screen.getByText("seerr.decline"));
    expect(mockDecline).not.toHaveBeenCalled();

    // Once the title is read again, a request still waiting can be decided.
    await act(async () => refreshed());
    await fireEvent.press(screen.getByText("seerr.decline"));
    await waitFor(() => expect(mockDecline).toHaveBeenCalledWith(3));
  });

  it("keeps the spacing its page asks for", async () => {
    // NativeWind hands a className to one of the app's own components as
    // `style` (nativewind-classname-arrives-as-style): read as className, the
    // block sat against the page's edge on the series page.
    await render(
      <SeerrPendingRequest details={gameOfThrones} className='px-4 mb-4' />,
    );

    const block = screen.getByTestId("seerr-pending-request");
    expect(StyleSheet.flatten(block.props.style)).toMatchObject({
      paddingLeft: 16,
      paddingRight: 16,
      marginBottom: 16,
    });
  });

  it("shows nothing to someone who may not decide", async () => {
    mockPermissions = Permission.REQUEST;
    await render(<SeerrPendingRequest details={gameOfThrones} />);

    expect(screen.queryByText("seerr.approve")).toBeNull();
  });

  it("shows nothing when no request waits", async () => {
    await render(
      <SeerrPendingRequest
        details={{ ...gameOfThrones, mediaInfo: { requests: [] } } as never}
      />,
    );

    expect(screen.queryByText("seerr.approve")).toBeNull();
  });
});

describe("LibraryPendingRequest", () => {
  // The Matrix in the library, with a 4K request waiting: a Seerr card opens
  // the library's page for it, where the decision has to be too.
  const theMatrix = {
    Id: "jf-matrix",
    Type: "Movie",
    ProviderIds: { Tmdb: "603" },
  } as const;
  const matrixDetails = {
    id: 603,
    mediaInfo: {
      requests: [
        {
          id: 9,
          type: MediaType.MOVIE,
          is4k: true,
          status: MediaRequestStatus.PENDING,
          requestedBy: { displayName: "streamyfin-test" },
        },
      ],
    },
  } as unknown as MovieDetails;

  const renderOnMoviePage = () => {
    // No garbage collection timer nor retry: either keeps Jest from exiting.
    const client = new QueryClient({
      defaultOptions: {
        queries: { gcTime: Number.POSITIVE_INFINITY, retry: false },
      },
    });
    return render(
      <QueryClientProvider client={client}>
        <LibraryPendingRequest item={theMatrix} />
      </QueryClientProvider>,
    );
  };

  beforeEach(() => {
    mockMovieDetails.mockReset().mockResolvedValue(matrixDetails);
  });

  it("lets a manager decide on a request that waits for a library movie", async () => {
    await renderOnMoviePage();

    expect(
      await screen.findByText("seerr.requested_by:streamyfin-test"),
    ).toBeTruthy();
    expect(mockMovieDetails).toHaveBeenCalledWith(603);
    await fireEvent.press(screen.getByText("seerr.approve"));
    await waitFor(() => expect(mockApprove).toHaveBeenCalledWith(9));
  });

  it("asks Seerr nothing for someone who may not decide", async () => {
    mockPermissions = Permission.REQUEST;
    await renderOnMoviePage();

    expect(screen.queryByText("seerr.approve")).toBeNull();
    expect(mockMovieDetails).not.toHaveBeenCalled();
  });
});
