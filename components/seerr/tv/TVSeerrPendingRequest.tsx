import { Ionicons } from "@expo/vector-icons";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type React from "react";
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  type StyleProp,
  View,
  type ViewInstance,
  type ViewStyle,
} from "react-native";
import { Text } from "@/components/common/Text";
import { TVButton } from "@/components/tv";
import { useScaledTVTypography } from "@/constants/TVTypography";
import {
  useSeerrDetailsToDecide,
  useSeerrPendingRequest,
} from "@/hooks/useSeerrPendingRequest";
import { useTVFocusRestore } from "@/hooks/useTVFocusRestore";
import type { MovieDetails, TvDetails } from "@/utils/seerr/types";

interface Props {
  details: MovieDetails | TvDetails | undefined;
  onDecided?: () => unknown;
  disabled?: boolean;
  /** Where the focus goes once a decision has taken the buttons away. */
  fallbackFocus?: ViewInstance | null;
  /** Its place on the page: room above it, where it follows a list. */
  style?: StyleProp<ViewStyle>;
}

/**
 * The TV's approve and decline for a request that waits, with who asked:
 * the phone's SeerrPendingRequest, for Seerr's page and a library series'
 * or movie's page alike. Nothing for anyone who may not decide, or when
 * nothing waits.
 */
export const TVSeerrPendingRequest: React.FC<Props> = ({
  details,
  onDecided,
  disabled,
  fallbackFocus,
  style,
}) => {
  const { t } = useTranslation();
  const typography = useScaledTVTypography();
  // The focused button goes with the block once a decision has left no
  // request waiting, which leaves Android TV with nothing focused, and the
  // next Back then leaves the page (android-tv-modal-close-loses-focus): the
  // page's own button takes it. A block that stays for the next request
  // keeps the focus where it is.
  const fallbackRef = useRef(fallbackFocus);
  fallbackRef.current = fallbackFocus;
  const restoreFocus = useTVFocusRestore();
  const decidedHere = useRef(false);
  const decided = useCallback(() => {
    decidedHere.current = true;
    return onDecided?.();
  }, [onDecided]);
  const pending = useSeerrPendingRequest(details, decided);
  const shown = pending !== undefined;
  useEffect(() => {
    if (shown || !decidedHere.current) return;
    decidedHere.current = false;
    return restoreFocus(() => fallbackRef.current);
  }, [shown, restoreFocus]);
  if (!pending) return null;

  return (
    <View style={[{ marginBottom: 24 }, style]}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          marginBottom: 12,
        }}
      >
        <Ionicons name='person-outline' size={18} color='#9CA3AF' />
        <Text
          style={{
            fontSize: typography.callout,
            color: "#9CA3AF",
            marginLeft: 8,
          }}
        >
          {t("seerr.requested_by", { user: pending.requestedBy })}
        </Text>
      </View>

      <View style={{ flexDirection: "row", gap: 16 }}>
        <TVButton
          onPress={pending.approve}
          variant='secondary'
          disabled={disabled}
        >
          <Ionicons
            name='checkmark'
            size={22}
            color='#FFFFFF'
            style={{ marginRight: 8 }}
          />
          <Text
            style={{
              fontSize: typography.callout,
              fontWeight: "600",
              color: "#FFFFFF",
            }}
          >
            {t("seerr.approve")}
          </Text>
        </TVButton>

        <TVButton
          onPress={pending.decline}
          variant='secondary'
          disabled={disabled}
        >
          <Ionicons
            name='close'
            size={22}
            color='#FFFFFF'
            style={{ marginRight: 8 }}
          />
          <Text
            style={{
              fontSize: typography.callout,
              fontWeight: "600",
              color: "#FFFFFF",
            }}
          >
            {t("seerr.decline")}
          </Text>
        </TVButton>
      </View>
    </View>
  );
};

/**
 * The same on a library movie's page, which a Seerr card opens for a movie
 * the library holds: a 4K request can still wait for it there.
 */
export const TVLibraryPendingRequest: React.FC<
  Omit<Props, "details" | "onDecided"> & { item: BaseItemDto }
> = ({ item, ...props }) => (
  <TVSeerrPendingRequest details={useSeerrDetailsToDecide(item)} {...props} />
);
