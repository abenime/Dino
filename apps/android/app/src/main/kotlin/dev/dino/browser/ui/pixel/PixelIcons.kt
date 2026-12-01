package dev.dino.browser.ui.pixel

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp

/** Original 11x11 one-colour icons shared with the desktop shell. `#` is a filled pixel. */
object PixelIcons {
    val Back: ImageVector by lazy { icon("Back", "/....#/...#/..#/.#/##########/.#/..#/...#/....#") }
    val Forward: ImageVector by lazy { icon("Forward", "/......#/.......#/........#/.........#/.##########/.........#/........#/.......#/......#") }
    val Reload: ImageVector by lazy { icon("Reload", "...####..#/..#....#.#/.#......##/#.....####/#/#/#.........#/.#.......#/..#.....#/...#####") }
    val Close: ImageVector by lazy { icon("Close", "/.#.......#/..#.....#/...#...#/....#.#/.....#/....#.#/...#...#/..#.....#/.#.......#") }
    val Home: ImageVector by lazy { icon("Home", ".....#/....#.#/...#...#/..#.....#/.#.......#/###.....###/..#.....#/..#.###.#/..#.#.#.#/..#.#.#.#/..#######") }
    val Star: ImageVector by lazy { icon("Star", ".....#/.....#/....#.#/....#.#/####...####/.#.......#/..#.....#/..#.....#/.#...#...#/.#.##.##.#/.##.....##") }
    val Menu: ImageVector by lazy { icon("Menu", "....##/....##///....##/....##///....##/....##") }
    val Plus: ImageVector by lazy { icon("Plus", "/.....#/.....#/.....#/.....#/.#########/.....#/.....#/.....#/.....#") }
    val Shield: ImageVector by lazy { icon("Shield", ".....#/...##.##/.##.....##/.#.......#/.#.....#.#/.#....#..#/.#.#.#...#/..#.#...#/..#.....#/...##.##/.....#") }
    val Search: ImageVector by lazy { icon("Search", "..####/.#....#/#......#/#......#/#......#/#......#/.#....#/..#####/.......##/........##/.........##") }
    val Private: ImageVector by lazy { icon("Private", "//###.....###/#..#####..#/#.........#/#.##...##.#/#.##...##.#/#....#....#/.#..#.#..#/..##...##") }
    val Lock: ImageVector by lazy { icon("Lock", "...#####/..#.....#/..#.....#/..#.....#/.#########/.#########/.####.####/.####.####/.#########/.#########") }
    val Warning: ImageVector by lazy { icon("Warning", ".....#/....#.#/....#.#/...#...#/...#.#.#/..#..#..#/..#..#..#/.#.......#/.#...#...#/#.........#/###########") }
    val Download: ImageVector by lazy { icon("Download", ".....#/.....#/.....#/.....#/..#..#..#/...#.#.#/....###/.....#/#.........#/#.........#/###########") }
    val History: ImageVector by lazy { icon("History", "...#####/..#.....#/.#...#...#/#....#....#/#....#....#/#....#....#/#.....#...#/#......#..#/.#.......#/..#.....#/...#####") }
    val Settings: ImageVector by lazy { icon("Settings", "....###/.##.#.#.##/.#.......#/...#####/##.#...#.##/#..#...#..#/##.#...#.##/...#####/.#.......#/.##.#.#.##/....###") }
    val Bookmark: ImageVector by lazy { icon("Bookmark", "..#######/..#.....#/..#.....#/..#.....#/..#.....#/..#.....#/..#.....#/..#..#..#/..#.#.#.#/..##...##/..#.....#") }
    val External: ImageVector by lazy { icon("External", "......#####/.........##/####....#.#/#......#..#/#.....#...#/#....#/#...#/#.......#/#.......#/#.......#/#########") }
    val Dino: ImageVector by lazy { icon("Dino", ".......###/.......####/.......##/.......##/.......##/..#######/.########/#########/#.######/..##..##/..##..##") }
    val Share: ImageVector by lazy { icon("Share", ".......##/......####/.....#####/...##.####/.##....##/##/.##....##/...##.####/.....#####/......####/.......##") }
    val Copy: ImageVector by lazy { icon("Copy", "...########/...#......#/...#......#/####......#/#..#......#/#..#......#/#..########/#.......#/#.......#/#.......#/#########") }
    val Delete: ImageVector by lazy { icon("Delete", "....###/.#########//..#######/..#.#.#.#/..#.#.#.#/..#.#.#.#/..#.#.#.#/..#.#.#.#/..#######") }
    val Computer: ImageVector by lazy { icon("Computer", "###########/#.........#/#.........#/#.........#/#.........#/#.........#/###########/.....#/.....#/...#####") }
    val Zoom: ImageVector by lazy { icon("Zoom", "..####/.#....#/#..##..#/#..##..#/#.####.#/#..##..#/.#....#/..#####/.......##/........##/.........##") }

    private fun icon(name: String, rows: String): ImageVector =
        ImageVector.Builder(name, 22.dp, 22.dp, 11f, 11f).apply {
            path(fill = SolidColor(Color.Black)) {
                rows.split('/').forEachIndexed { y, row ->
                    Regex("#+").findAll(row).forEach { run ->
                        moveTo(run.range.first.toFloat(), y.toFloat())
                        horizontalLineToRelative(run.value.length.toFloat())
                        verticalLineToRelative(1f)
                        horizontalLineToRelative(-run.value.length.toFloat())
                        close()
                    }
                }
            }
        }.build()
}
