package dev.dino.browser.contracts

import java.util.Collections

@JvmInline
value class ThemeId internal constructor(val value: String) {
    override fun toString(): String = value
}

@JvmInline
value class DinosaurId internal constructor(val value: String) {
    override fun toString(): String = value
}

enum class AwakeningEffect(val wireValue: String) {
    GRAVE_RISE("grave-rise"),
    VINE_SNAP("vine-snap"),
    IMPACT_FLASH("impact-flash"),
    SPECIMEN_BREACH("specimen-breach"),
    EXHIBIT_BLACKOUT("exhibit-blackout");

    companion object {
        internal fun fromWire(value: String): AwakeningEffect? = entries.firstOrNull { it.wireValue == value }
    }
}

@ConsistentCopyVisibility
data class ThemePalette internal constructor(
    val background: String,
    val surface: String,
    val surfaceRaised: String,
    val primary: String,
    val secondary: String,
    val accent: String,
    val text: String,
    val textMuted: String,
    val danger: String,
    val focus: String,
)

@ConsistentCopyVisibility
data class ThemeDefinition internal constructor(
    val id: ThemeId,
    val displayName: String,
    val assetPath: String,
    val featuredDinosaurIds: List<DinosaurId>,
    val palette: ThemePalette,
    val awakeningEffect: AwakeningEffect,
    val normalBrowsingAnimated: Boolean,
) {
    init {
        require(featuredDinosaurIds.isNotEmpty())
        require(!normalBrowsingAnimated)
    }
}

@ConsistentCopyVisibility
data class DinosaurDefinition internal constructor(
    val id: DinosaurId,
    val displayName: String,
    val assetPath: String,
)

class ThemeCatalog internal constructor(
    val schemaVersion: Int,
    val defaultThemeId: ThemeId,
    themes: List<ThemeDefinition>,
    dinosaurs: List<DinosaurDefinition>,
) {
    val themes: List<ThemeDefinition> = Collections.unmodifiableList(themes.toList())
    val dinosaurs: List<DinosaurDefinition> = Collections.unmodifiableList(dinosaurs.toList())
    private val themesById: Map<ThemeId, ThemeDefinition> = Collections.unmodifiableMap(this.themes.associateBy { it.id })
    private val dinosaursById: Map<DinosaurId, DinosaurDefinition> = Collections.unmodifiableMap(this.dinosaurs.associateBy { it.id })

    fun theme(id: ThemeId): ThemeDefinition = themesById[id] ?: themesById.getValue(defaultThemeId)
    fun themeOrNull(id: String?): ThemeDefinition? = id?.let { value -> themes.firstOrNull { it.id.value == value } }
    fun dinosaur(id: DinosaurId): DinosaurDefinition? = dinosaursById[id]
}

enum class TrackerCategory(val wireValue: String) {
    ADVERTISING("advertising"),
    ANALYTICS("analytics"),
    CONTENT_RECOMMENDATION("content-recommendation"),
    MEASUREMENT("measurement"),
    SESSION_REPLAY("session-replay");

    companion object {
        internal fun fromWire(value: String): TrackerCategory? = entries.firstOrNull { it.wireValue == value }
    }
}

@ConsistentCopyVisibility
data class TrackerRule internal constructor(
    val domain: String,
    val category: TrackerCategory,
    val includeSubdomains: Boolean,
    val rationale: String,
)

class TrackerPolicy internal constructor(
    val schemaVersion: Int,
    val title: String,
    val reviewedOn: String,
    entries: List<TrackerRule>,
) {
    val entries: List<TrackerRule> = Collections.unmodifiableList(entries.toList())
}

enum class ContractIssue {
    TOO_LARGE,
    MALFORMED_JSON,
    UNSUPPORTED_SCHEMA,
    INVALID_CONTENT,
    RESOURCE_UNAVAILABLE,
}

sealed interface ContractLoadResult<out T> {
    val value: T

    data class Loaded<T>(override val value: T) : ContractLoadResult<T>
    data class Fallback<T>(override val value: T, val issue: ContractIssue) : ContractLoadResult<T>
}

data class SharedContractSnapshot(
    val themeCatalog: ThemeCatalog,
    val trackerPolicy: TrackerPolicy,
    val diagnostics: Set<ContractIssue> = emptySet(),
)
