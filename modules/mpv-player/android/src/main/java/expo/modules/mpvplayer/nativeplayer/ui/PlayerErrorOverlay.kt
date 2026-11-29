package expo.modules.mpvplayer.nativeplayer.ui

import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import expo.modules.mpvplayer.nativeplayer.PlayerViewModel

/**
 * What the iOS chrome shows when playback fails (`errorOverlay` in PlayerControlsRootView): a
 * title, what went wrong and a Close. Android TV has its own, in `tv/TvErrorOverlay.kt`.
 */
@Composable
fun PlayerErrorOverlay(
    viewModel: PlayerViewModel,
    modifier: Modifier = Modifier
) {
    val body = viewModel.errorBody ?: return
    PlayerPromptCard(
        primaryLabel = viewModel.str("close", "Close"),
        onPrimary = { viewModel.dismissError() },
        modifier = modifier,
        // TalkBack announces the card as it appears.
        cardModifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive },
        header = {
            Icon(
                imageVector = Icons.Filled.Warning,
                contentDescription = null,
                tint = Color(0xFFFFCC00),
                modifier = Modifier.size(40.dp)
            )

            Text(
                text = viewModel.str("playbackError", "Playback error"),
                color = Color.White,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold
            )

            Text(
                text = body,
                color = Color.White.copy(alpha = 0.8f),
                fontSize = 14.sp,
                textAlign = TextAlign.Center,
                maxLines = 4
            )
        }
    )
}
