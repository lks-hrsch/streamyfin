package expo.modules.mpvplayer.nativeplayer.ui

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import expo.modules.mpvplayer.nativeplayer.PlayerViewModel

@Composable
fun StillWatchingOverlay(
    viewModel: PlayerViewModel,
    modifier: Modifier = Modifier
) {
    PlayerPromptCard(
        primaryLabel = viewModel.strings.get("continueWatching", "Continue Watching"),
        onPrimary = { viewModel.continueWatchingFromStillWatching() },
        modifier = modifier,
        header = {
            Text(
                text = viewModel.strings.get("stillWatching", "Are you still watching?"),
                color = Color.White,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold
            )

            Spacer(modifier = Modifier.height(8.dp))
        },
        footer = {
            OutlinedButton(
                onClick = { viewModel.close() },
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth().height(44.dp)
            ) {
                Text(
                    text = viewModel.strings.get("goBack", "Go Back"),
                    color = Color.White,
                    fontWeight = FontWeight.Medium,
                    fontSize = 14.sp
                )
            }
        }
    )
}
