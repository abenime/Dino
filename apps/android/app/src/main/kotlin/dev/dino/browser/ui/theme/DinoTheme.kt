package dev.dino.browser.ui.theme

import android.app.Activity
import android.content.res.AssetManager
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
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

private val DinoShapes = Shapes(
    extraSmall = RoundedCornerShape(0.dp),
    small = RoundedCornerShape(0.dp),
    medium = RoundedCornerShape(0.dp),
    large = RoundedCornerShape(0.dp),
    extraLarge = RoundedCornerShape(0.dp),
)

@OptIn(ExperimentalTextApi::class)
private fun pixelTypography(assets: AssetManager): Typography {
    val family = FontFamily(
        listOf(FontWeight.Normal, FontWeight.Medium, FontWeight.Bold).map { weight ->
            Font(
                path = "fonts/PixelifySans.ttf",
                assetManager = assets,
                weight = weight,
                variationSettings = FontVariation.Settings(FontVariation.weight(weight.weight)),
            )
        },
    )
    fun style(size: Int, line: Int, weight: FontWeight = FontWeight.Normal) =
        TextStyle(fontFamily = family, fontWeight = weight, fontSize = size.sp, lineHeight = line.sp)
    return Typography(
        displayLarge = style(48, 54, FontWeight.Bold),
        displayMedium = style(40, 46, FontWeight.Bold),
        displaySmall = style(34, 40, FontWeight.Bold),
        headlineLarge = style(32, 38, FontWeight.Bold),
        headlineMedium = style(28, 34, FontWeight.Medium),
        headlineSmall = style(22, 28, FontWeight.Medium),
        titleLarge = style(20, 26, FontWeight.Medium),
        titleMedium = style(17, 23, FontWeight.Medium),
        titleSmall = style(15, 20, FontWeight.Medium),
        bodyLarge = style(17, 24),
        bodyMedium = style(15, 21),
        bodySmall = style(14, 19),
        labelLarge = style(16, 20, FontWeight.Medium),
        labelMedium = style(14, 18),
        labelSmall = style(13, 17),
    )
}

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
        primaryContainer = palette.surfaceRaised.asColor(),
        onPrimaryContainer = text,
        secondaryContainer = palette.surfaceRaised.asColor(),
        onSecondaryContainer = text,
        surfaceContainerLowest = background,
        surfaceContainerLow = surface,
        surfaceContainer = surface,
        surfaceContainerHigh = palette.surfaceRaised.asColor(),
        surfaceContainerHighest = palette.surfaceRaised.asColor(),
        surfaceTint = surface,
        outline = palette.textMuted.asColor(),
        outlineVariant = palette.secondary.asColor(),
    )
    val style = DinoStyle(
        grid = palette.secondary.asColor().copy(alpha = .35f),
        danger = palette.danger.asColor(),
        focus = palette.focus.asColor(),
        pixelCorners = true,
    )
    val assets = LocalContext.current.assets
    val typography = remember(assets) { pixelTypography(assets) }
    val view = LocalView.current
    SideEffect {
        val window = (view.context as? Activity)?.window ?: return@SideEffect
        window.statusBarColor = scheme.surfaceVariant.toArgb()
        window.navigationBarColor = scheme.surfaceVariant.toArgb()
        val controller = WindowCompat.getInsetsController(window, view)
        val light = background.relativeLuminance() > .5f
        controller.isAppearanceLightStatusBars = light
        controller.isAppearanceLightNavigationBars = light
    }
    MaterialTheme(colorScheme = scheme, typography = typography, shapes = DinoShapes) {
        // Without this, text outside a Surface is black on the dark background.
        androidx.compose.runtime.CompositionLocalProvider(
            LocalDinoStyle provides style,
            LocalContentColor provides scheme.onBackground,
            content = content,
        )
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
