package dev.dino.browser.ui.theme

import android.app.Activity
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.core.graphics.toColorInt
import androidx.core.view.WindowCompat
import dev.dino.browser.contracts.ThemeDefinition

@Immutable
data class DinoStyle(
    val grid: Color,
    val danger: Color,
    val focus: Color,
    val pixelCorners: Boolean,
)

val LocalDinoStyle = staticCompositionLocalOf {
    DinoStyle(Color(0x334C6A49), Color(0xFFE57373), Color(0xFFFFE08A), true)
}

private val DinoTypography = Typography(
    headlineLarge = TextStyle(fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Black, fontSize = 30.sp),
    headlineSmall = TextStyle(fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, fontSize = 22.sp),
    titleLarge = TextStyle(fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, fontSize = 20.sp),
    titleMedium = TextStyle(fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, fontSize = 16.sp),
    labelLarge = TextStyle(fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, fontSize = 14.sp),
)

@Composable
fun DinoTheme(theme: ThemeDefinition, content: @Composable () -> Unit) {
    val palette = theme.palette
    val background = palette.background.asColor()
    val surface = palette.surface.asColor()
    val text = palette.text.asColor()
    val scheme = darkColorScheme(
        primary = palette.primary.asColor(),
        onPrimary = background,
        secondary = palette.secondary.asColor(),
        onSecondary = text,
        tertiary = palette.accent.asColor(),
        onTertiary = background,
        background = background,
        onBackground = text,
        surface = surface,
        onSurface = text,
        surfaceVariant = palette.surfaceRaised.asColor(),
        onSurfaceVariant = palette.textMuted.asColor(),
        error = palette.danger.asColor(),
        onError = background,
        outline = palette.focus.asColor(),
    )
    val style = DinoStyle(
        grid = palette.secondary.asColor().copy(alpha = .35f),
        danger = palette.danger.asColor(),
        focus = palette.focus.asColor(),
        pixelCorners = true,
    )
    val view = LocalView.current
    SideEffect {
        val window = (view.context as? Activity)?.window ?: return@SideEffect
        window.statusBarColor = scheme.surface.toArgb()
        window.navigationBarColor = scheme.surface.toArgb()
        val controller = WindowCompat.getInsetsController(window, view)
        val light = background.relativeLuminance() > .5f
        controller.isAppearanceLightStatusBars = light
        controller.isAppearanceLightNavigationBars = light
    }
    androidx.compose.runtime.CompositionLocalProvider(LocalDinoStyle provides style) {
        MaterialTheme(colorScheme = scheme, typography = DinoTypography, content = content)
    }
}

private fun String.asColor(): Color = Color(toColorInt())

private fun Color.relativeLuminance(): Float {
    fun channel(value: Float): Float = if (value <= .04045f) value / 12.92f else Math.pow(((value + .055f) / 1.055f).toDouble(), 2.4).toFloat()
    return .2126f * channel(red) + .7152f * channel(green) + .0722f * channel(blue)
}

private fun Color.toArgb(): Int = android.graphics.Color.argb(
    (alpha * 255).toInt(),
    (red * 255).toInt(),
    (green * 255).toInt(),
    (blue * 255).toInt(),
)
