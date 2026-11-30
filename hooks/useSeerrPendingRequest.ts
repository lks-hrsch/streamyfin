import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner-native";
import { useSeerr } from "@/hooks/useSeerr";
import { useSeerrTitle } from "@/hooks/useSeerrTitle";
import { writeErrorLog } from "@/utils/log";
import { canManageRequests } from "@/utils/seerr/permissions";
import {
  type MediaRequest,
  MediaRequestStatus,
  type MovieDetails,
  type TvDetails,
} from "@/utils/seerr/types";
import { createSubmission } from "@/utils/submission";

/**
 * Seerr's details of a library movie or series, for the decision on a
 * request that waits for it: asked of Seerr only for those who make it, who
 * are the only ones with anything to do with it on a library page.
 */
export const useSeerrDetailsToDecide = (
  item: Pick<BaseItemDto, "Type" | "ProviderIds"> | null | undefined,
) => {
  const { seerrUser } = useSeerr();
  return useSeerrTitle(
    canManageRequests(seerrUser?.permissions) ? item : undefined,
  ).details;
};

/**
 * The request of a title that waits for a decision, for those who may make
 * it (MANAGE_REQUESTS), with Seerr's approve and decline. Undefined for
 * anyone else, and when nothing waits. One for the Seerr pages and the
 * library pages alike: whichever page a title opens, the decision is there.
 */
export const useSeerrPendingRequest = (
  details: MovieDetails | TvDetails | undefined,
  /**
   * Called once Seerr took the decision, for the page to read the title
   * again: a promise holds the next decision until it settles.
   */
  onDecided?: () => unknown,
) => {
  const { t } = useTranslation();
  const { seerrApi, seerrUser, refreshAfterRequest } = useSeerr();
  // One decision at a time, until the page has read the title again: a
  // double tap, or the second press Android TV can deliver in the same
  // batch, would send it again, and so would Decline pressed after Approve
  // while the block is still on screen. Seerr's refusal of the second read
  // as the first failing, and an accepted second showed a second toast.
  const submission = useRef(createSubmission()).current;

  const canManage = canManageRequests(seerrUser?.permissions);
  const request = useMemo(
    () =>
      details?.mediaInfo?.requests?.find(
        (r: MediaRequest) => r.status === MediaRequestStatus.PENDING,
      ),
    [details],
  );

  const decide = useCallback(
    async (approve: boolean) => {
      if (!request?.id || !submission.start()) return;
      try {
        await (approve
          ? seerrApi?.approveRequest(request.id)
          : seerrApi?.declineRequest(request.id));
      } catch (error) {
        toast.error(
          t(
            approve
              ? "seerr.toasts.failed_to_approve_request"
              : "seerr.toasts.failed_to_decline_request",
          ),
        );
        writeErrorLog(
          `Failed to ${approve ? "approve" : "decline"} Seerr request`,
          error,
        );
        submission.finish();
        return;
      }
      toast.success(
        t(
          approve
            ? "seerr.toasts.request_approved"
            : "seerr.toasts.request_declined",
        ),
      );
      // The title through onDecided or, on a library page, with the cards
      // and rows that show the request. A failed refresh is no failed
      // decision: it only lets the next one through.
      try {
        await Promise.allSettled([
          onDecided?.(),
          refreshAfterRequest(
            details && request.type
              ? { mediaType: request.type, mediaId: details.id }
              : undefined,
          ),
        ]);
      } finally {
        submission.finish();
      }
    },
    [request, seerrApi, onDecided, refreshAfterRequest, details, t, submission],
  );
  const approve = useCallback(() => decide(true), [decide]);
  const decline = useCallback(() => decide(false), [decide]);

  if (!canManage || !request) return undefined;
  return {
    requestedBy:
      request.requestedBy?.displayName ||
      request.requestedBy?.username ||
      request.requestedBy?.jellyfinUsername ||
      t("seerr.unknown_user"),
    approve,
    decline,
  };
};
