import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** Whether TalkBack or VoiceOver is on, following it as it is turned on and off. */
export const useScreenReaderEnabled = (): boolean => {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let changed = false;
    const subscription = AccessibilityInfo.addEventListener(
      "screenReaderChanged",
      (next) => {
        changed = true;
        setEnabled(next);
      },
    );
    AccessibilityInfo.isScreenReaderEnabled()
      .then((initial) => {
        // A change that came first is newer than this answer.
        if (!changed) setEnabled(initial);
      })
      .catch(() => {});
    return () => {
      changed = true;
      subscription.remove();
    };
  }, []);

  return enabled;
};
