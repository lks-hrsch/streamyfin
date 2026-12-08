import { Ionicons } from "@expo/vector-icons";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type React from "react";
import { useTranslation } from "react-i18next";
import { type StyleProp, View, type ViewStyle } from "react-native";
import { Button } from "@/components/Button";
import { Text } from "@/components/common/Text";
import {
  useSeerrDetailsToDecide,
  useSeerrPendingRequest,
} from "@/hooks/useSeerrPendingRequest";
import type { MovieDetails, TvDetails } from "@/utils/seerr/types";

/**
 * Who asked for a title, and approve or decline, for those who decide on
 * Seerr's requests. Nothing for anyone else or when nothing waits. Shown on
 * Seerr's page and on a library series' or movie's page alike
 * (useSeerrPendingRequest).
 */
export const SeerrPendingRequest: React.FC<{
  details: MovieDetails | TvDetails | undefined;
  onDecided?: () => unknown;
  /** Arrives as `style` (nativewind-classname-arrives-as-style). */
  className?: string;
  style?: StyleProp<ViewStyle>;
}> = ({ details, onDecided, style }) => {
  const { t } = useTranslation();
  const pending = useSeerrPendingRequest(details, onDecided);
  if (!pending) return null;

  return (
    // Gaps as styles: a release build drops the space-x and space-y classes.
    <View
      testID='seerr-pending-request'
      className='flex flex-col'
      style={[{ gap: 8 }, style]}
    >
      <View className='flex flex-row items-center' style={{ gap: 8 }}>
        <Ionicons name='person-outline' size={16} color='#9CA3AF' />
        <Text className='text-sm text-neutral-400'>
          {t("seerr.requested_by", { user: pending.requestedBy })}
        </Text>
      </View>
      <View className='flex flex-row' style={{ gap: 8 }}>
        <Button
          className='flex-1 bg-green-600/50 border-green-400 ring-green-400 text-green-100'
          color='transparent'
          onPress={pending.approve}
          iconLeft={
            <Ionicons name='checkmark-outline' size={20} color='white' />
          }
          style={{ borderWidth: 1, borderStyle: "solid" }}
        >
          <Text className='text-sm'>{t("seerr.approve")}</Text>
        </Button>
        <Button
          className='flex-1 bg-red-600/50 border-red-400 ring-red-400 text-red-100'
          color='transparent'
          onPress={pending.decline}
          iconLeft={<Ionicons name='close-outline' size={20} color='white' />}
          style={{ borderWidth: 1, borderStyle: "solid" }}
        >
          <Text className='text-sm'>{t("seerr.decline")}</Text>
        </Button>
      </View>
    </View>
  );
};

/**
 * The same on a library movie's page, which a Seerr card opens for a movie
 * the library holds: a 4K request can still wait for it there.
 */
export const LibraryPendingRequest: React.FC<{
  item: BaseItemDto;
  className?: string;
  style?: StyleProp<ViewStyle>;
}> = ({ item, style }) => (
  <SeerrPendingRequest details={useSeerrDetailsToDecide(item)} style={style} />
);
