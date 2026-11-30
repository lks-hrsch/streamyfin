import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { ViewInstance } from "react-native";
import { Permission } from "@/utils/seerr/permissions";
import {
  MediaRequestStatus,
  MediaType,
  type TvDetails,
} from "@/utils/seerr/types";
import { TVSeerrPendingRequest } from "./TVSeerrPendingRequest";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

// Seerr's client and session are the boundary: who the user is, and the
// decision that reaches Seerr.
const mockApprove = jest.fn();
const mockPermissions = Permission.MANAGE_REQUESTS;
jest.mock("@/hooks/useSeerr", () => ({
  useSeerr: () => ({
    seerrApi: { approveRequest: mockApprove, declineRequest: jest.fn() },
    seerrUser: { id: 1, permissions: mockPermissions },
    refreshAfterRequest: () => {},
  }),
}));
// The buttons are the focus engine's business: each stands in as a
// pressable with its label.
jest.mock("@/components/tv", () => {
  const { Pressable } = jest.requireActual("react-native");
  return {
    TVButton: ({
      onPress,
      children,
    }: {
      onPress: () => void;
      children?: unknown;
    }) => <Pressable onPress={onPress}>{children}</Pressable>,
  };
});

const pending = (requests: unknown[]) =>
  ({ id: 1399, mediaInfo: { requests } }) as unknown as TvDetails;

const waiting = pending([
  {
    id: 3,
    type: MediaType.TV,
    status: MediaRequestStatus.PENDING,
    requestedBy: { displayName: "streamyfin-test" },
  },
]);

describe("TVSeerrPendingRequest", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockApprove.mockReset().mockResolvedValue({});
  });
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  // The focused button goes with the request it decided, and Android TV is
  // then left with nothing focused: the next Back left the page
  // (android-tv-modal-close-loses-focus).
  test("hands the focus to the page once a decision took its button away", async () => {
    const requestTVFocus = jest.fn();
    const fallback = { requestTVFocus } as unknown as ViewInstance;
    const view = await render(
      <TVSeerrPendingRequest details={waiting} fallbackFocus={fallback} />,
    );

    await fireEvent.press(screen.getByText("seerr.approve"));
    // Seerr answered, and the page read the title again without the request.
    await act(async () => {});
    await view.rerender(
      <TVSeerrPendingRequest details={pending([])} fallbackFocus={fallback} />,
    );
    expect(screen.queryByText("seerr.approve")).toBeNull();
    expect(requestTVFocus).not.toHaveBeenCalled();

    await act(async () => jest.runAllTimers());
    expect(mockApprove).toHaveBeenCalledWith(3);
    expect(requestTVFocus).toHaveBeenCalledTimes(1);
  });

  // The block stays for the next request, with the focused button in it.
  test("leaves the focus on the block while another request waits", async () => {
    const requestTVFocus = jest.fn();
    const fallback = { requestTVFocus } as unknown as ViewInstance;
    const view = await render(
      <TVSeerrPendingRequest details={waiting} fallbackFocus={fallback} />,
    );

    await fireEvent.press(screen.getByText("seerr.approve"));
    await act(async () => {});
    await view.rerender(
      <TVSeerrPendingRequest
        details={pending([
          {
            id: 4,
            type: MediaType.TV,
            status: MediaRequestStatus.PENDING,
            requestedBy: { displayName: "another user" },
          },
        ])}
        fallbackFocus={fallback}
      />,
    );
    await act(async () => jest.runAllTimers());

    expect(screen.getByText("seerr.approve")).toBeTruthy();
    expect(requestTVFocus).not.toHaveBeenCalled();
  });

  test("leaves the focus alone when Seerr refuses the decision", async () => {
    mockApprove.mockRejectedValue(new Error("403"));
    const requestTVFocus = jest.fn();
    await render(
      <TVSeerrPendingRequest
        details={waiting}
        fallbackFocus={{ requestTVFocus } as unknown as ViewInstance}
      />,
    );

    await fireEvent.press(screen.getByText("seerr.approve"));
    await act(async () => jest.runAllTimers());
    expect(requestTVFocus).not.toHaveBeenCalled();
  });
});
