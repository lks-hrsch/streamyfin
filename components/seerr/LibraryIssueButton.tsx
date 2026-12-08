import { Ionicons } from "@expo/vector-icons";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { type StyleProp, TouchableOpacity, type ViewStyle } from "react-native";
import {
  SeerrIssueSheet,
  type SeerrIssueSheetRef,
} from "@/components/seerr/SeerrIssueSheet";
import { SeerrIssueColors } from "@/constants/Colors";
import { useLibraryIssue } from "@/hooks/useLibraryIssue";
import { issueSubject } from "@/utils/seerr/libraryIssue";

// The round buttons beside Play are 48 points across.
const BUTTON_SIZE = 48;

interface Props {
  item: BaseItemDto;
  /** Its place on the page: the gap to the control before it, in a row. */
  style?: StyleProp<ViewStyle>;
}

/**
 * Reports an issue in Seerr from a library movie, series or episode, with
 * SeerrIssueSheet: round like the buttons beside Play, in Seerr's issue
 * yellow. Draws nothing where Seerr would take no issue (see useLibraryIssue).
 */
export function LibraryIssueButton({ item, style }: Props) {
  const { t } = useTranslation();
  const target = useLibraryIssue(item);
  const sheetRef = useRef<SeerrIssueSheetRef>(null);

  if (!target) return null;
  return (
    <>
      <TouchableOpacity
        accessibilityRole='button'
        accessibilityLabel={t("seerr.report_issue_button")}
        onPress={() => sheetRef.current?.present()}
        style={[
          {
            width: BUTTON_SIZE,
            height: BUTTON_SIZE,
            borderRadius: BUTTON_SIZE / 2,
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 1,
            borderColor: SeerrIssueColors.border,
            backgroundColor: SeerrIssueColors.background,
          },
          style,
        ]}
      >
        <Ionicons name='warning-outline' size={24} color='white' />
      </TouchableOpacity>
      <SeerrIssueSheet
        ref={sheetRef}
        mediaId={target.mediaId}
        subject={issueSubject(target.title, target.episode)}
        episode={target.episode}
      />
    </>
  );
}
