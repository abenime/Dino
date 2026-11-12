package dev.dino.browser.contracts

import dev.dino.browser.generated.GeneratedSharedContractFallbacks
import java.nio.charset.StandardCharsets
import java.util.Collections
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

internal const val MAX_THEME_CONTRACT_BYTES = 64 * 1024
internal const val MAX_TRACKER_CONTRACT_BYTES = 128 * 1024
private const val SUPPORTED_SCHEMA_VERSION = 1
private val ID_PATTERN = Regex("^[a-z0-9]+(?:-[a-z0-9]+)*$")
private val COLOR_PATTERN = Regex("^#[0-9A-F]{6}$")
private val DOMAIN_PATTERN = Regex("^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}$")
private val DATE_PATTERN = Regex("^\\d{4}-\\d{2}-\\d{2}$")

private class ContractDecodeException(val issue: ContractIssue) : IllegalArgumentException()

internal object SharedContractDecoder {
    private val json = Json {
        ignoreUnknownKeys = false
        isLenient = false
        allowSpecialFloatingPointValues = false
    }

    fun loadThemes(bytes: ByteArray, fallback: ThemeCatalog = SharedContractFallbacks.themeCatalog): ContractLoadResult<ThemeCatalog> =
        try {
            ContractLoadResult.Loaded(decodeThemes(bytes))
        } catch (error: ContractDecodeException) {
            ContractLoadResult.Fallback(fallback, error.issue)
        } catch (_: SerializationException) {
            ContractLoadResult.Fallback(fallback, ContractIssue.MALFORMED_JSON)
        } catch (_: IllegalArgumentException) {
            ContractLoadResult.Fallback(fallback, ContractIssue.INVALID_CONTENT)
        }

    fun loadTrackers(bytes: ByteArray, fallback: TrackerPolicy = SharedContractFallbacks.trackerPolicy): ContractLoadResult<TrackerPolicy> =
        try {
            ContractLoadResult.Loaded(decodeTrackers(bytes))
        } catch (error: ContractDecodeException) {
            ContractLoadResult.Fallback(fallback, error.issue)
        } catch (_: SerializationException) {
            ContractLoadResult.Fallback(fallback, ContractIssue.MALFORMED_JSON)
        } catch (_: IllegalArgumentException) {
            ContractLoadResult.Fallback(fallback, ContractIssue.INVALID_CONTENT)
        }

    internal fun decodeThemes(bytes: ByteArray): ThemeCatalog {
        enforceSize(bytes, MAX_THEME_CONTRACT_BYTES)
        val root = parseObject(bytes)
        root.requireKeys(
            required = setOf("schemaVersion", "license", "defaultThemeId", "themes", "dinosaurs"),
            optional = setOf("\$schema"),
        )
        checkVersion(root)
        require(root.string("license", 3) == "MIT")
        val defaultThemeId = ThemeId(root.id("defaultThemeId"))
        val themeItems = root.array("themes", exactSize = 5)
        val dinosaurItems = root.array("dinosaurs", exactSize = 8)

        val dinosaurs = dinosaurItems.map { element ->
            val item = element.objectValue()
            item.requireKeys(setOf("id", "displayName", "asset"))
            val id = DinosaurId(item.id("id"))
            val asset = item.string("asset", 96)
            require(asset == "shared/assets/dinos/${id.value}.svg")
            DinosaurDefinition(id, item.string("displayName", 64), asset)
        }
        require(dinosaurs.map { it.id }.distinct().size == dinosaurs.size)
        val dinosaurIds = dinosaurs.mapTo(mutableSetOf()) { it.id }

        val themes = themeItems.map { element ->
            val item = element.objectValue()
            item.requireKeys(
                setOf(
                    "id", "displayName", "asset", "featuredDinosaurIds", "palette",
                    "awakeningEffect", "normalBrowsingAnimated",
                ),
            )
            val id = ThemeId(item.id("id"))
            val asset = item.string("asset", 96)
            require(asset == "shared/assets/themes/${id.value}.svg")
            val featured = item.array("featuredDinosaurIds", minSize = 1, maxSize = 8)
                .map { DinosaurId(it.stringValue(64).also { value -> require(ID_PATTERN.matches(value)) }) }
            require(featured.distinct().size == featured.size && featured.all(dinosaurIds::contains))
            val paletteObject = item.value("palette").objectValue()
            val paletteKeys = setOf(
                "background", "surface", "surfaceRaised", "primary", "secondary",
                "accent", "text", "textMuted", "danger", "focus",
            )
            paletteObject.requireKeys(paletteKeys)
            fun color(name: String): String = paletteObject.string(name, 7).also { require(COLOR_PATTERN.matches(it)) }
            val effect = AwakeningEffect.fromWire(item.string("awakeningEffect", 32)) ?: throw ContractDecodeException(ContractIssue.INVALID_CONTENT)
            val animated = item.boolean("normalBrowsingAnimated")
            require(!animated)
            ThemeDefinition(
                id = id,
                displayName = item.string("displayName", 64),
                assetPath = asset,
                featuredDinosaurIds = Collections.unmodifiableList(featured),
                palette = ThemePalette(
                    background = color("background"),
                    surface = color("surface"),
                    surfaceRaised = color("surfaceRaised"),
                    primary = color("primary"),
                    secondary = color("secondary"),
                    accent = color("accent"),
                    text = color("text"),
                    textMuted = color("textMuted"),
                    danger = color("danger"),
                    focus = color("focus"),
                ),
                awakeningEffect = effect,
                normalBrowsingAnimated = animated,
            )
        }
        require(themes.map { it.id }.distinct().size == themes.size)
        require(themes.any { it.id == defaultThemeId })
        return ThemeCatalog(SUPPORTED_SCHEMA_VERSION, defaultThemeId, themes, dinosaurs)
    }

    internal fun decodeTrackers(bytes: ByteArray): TrackerPolicy {
        enforceSize(bytes, MAX_TRACKER_CONTRACT_BYTES)
        val root = parseObject(bytes)
        root.requireKeys(
            required = setOf("schemaVersion", "title", "license", "selection", "reviewedOn", "matching", "entries"),
            optional = setOf("\$schema"),
        )
        checkVersion(root)
        require(root.string("license", 3) == "MIT")
        require(root.string("selection", 64) == "independent-manual-compilation")
        require(root.string("matching", 64) == "canonical-host-equals-or-subdomain")
        val reviewedOn = root.string("reviewedOn", 10).also { require(DATE_PATTERN.matches(it)) }
        val items = root.array("entries", minSize = 1, maxSize = 256)
        val entries = items.map { element ->
            val item = element.objectValue()
            item.requireKeys(setOf("domain", "category", "includeSubdomains", "rationale"))
            val domain = item.string("domain", 253).also { require(DOMAIN_PATTERN.matches(it)) }
            val category = TrackerCategory.fromWire(item.string("category", 32))
                ?: throw ContractDecodeException(ContractIssue.INVALID_CONTENT)
            TrackerRule(
                domain = domain,
                category = category,
                includeSubdomains = item.boolean("includeSubdomains"),
                rationale = item.string("rationale", 160),
            )
        }
        val domains = entries.map { it.domain }
        require(domains.distinct().size == domains.size)
        require(domains == domains.sorted())
        return TrackerPolicy(
            schemaVersion = SUPPORTED_SCHEMA_VERSION,
            title = root.string("title", 128),
            reviewedOn = reviewedOn,
            entries = entries,
        )
    }

    private fun enforceSize(bytes: ByteArray, limit: Int) {
        if (bytes.size > limit) throw ContractDecodeException(ContractIssue.TOO_LARGE)
    }

    private fun parseObject(bytes: ByteArray): JsonObject {
        val text = bytes.toString(StandardCharsets.UTF_8)
        if (text.toByteArray(StandardCharsets.UTF_8).size != bytes.size) {
            throw ContractDecodeException(ContractIssue.MALFORMED_JSON)
        }
        return try {
            json.parseToJsonElement(text).jsonObject
        } catch (_: SerializationException) {
            throw ContractDecodeException(ContractIssue.MALFORMED_JSON)
        } catch (_: IllegalArgumentException) {
            throw ContractDecodeException(ContractIssue.MALFORMED_JSON)
        }
    }

    private fun checkVersion(root: JsonObject) {
        val version = root["schemaVersion"]?.jsonPrimitive?.intOrNull
            ?: throw ContractDecodeException(ContractIssue.INVALID_CONTENT)
        if (version != SUPPORTED_SCHEMA_VERSION) throw ContractDecodeException(ContractIssue.UNSUPPORTED_SCHEMA)
    }
}

internal object SharedContractFallbacks {
    val themeCatalog: ThemeCatalog by lazy(LazyThreadSafetyMode.SYNCHRONIZED) {
        SharedContractDecoder.decodeThemes(GeneratedSharedContractFallbacks.themesJson())
    }
    val trackerPolicy: TrackerPolicy by lazy(LazyThreadSafetyMode.SYNCHRONIZED) {
        SharedContractDecoder.decodeTrackers(GeneratedSharedContractFallbacks.trackersJson())
    }
    val snapshot: SharedContractSnapshot by lazy(LazyThreadSafetyMode.SYNCHRONIZED) {
        SharedContractSnapshot(themeCatalog, trackerPolicy)
    }
}

private fun JsonObject.requireKeys(required: Set<String>, optional: Set<String> = emptySet()) {
    require(keys.containsAll(required))
    require(keys.all { it in required || it in optional })
}

private fun JsonObject.value(name: String): JsonElement = get(name) ?: throw ContractDecodeException(ContractIssue.INVALID_CONTENT)
private fun JsonObject.string(name: String, maxLength: Int): String = value(name).stringValue(maxLength)
private fun JsonObject.id(name: String): String = string(name, 64).also { require(ID_PATTERN.matches(it)) }
private fun JsonObject.boolean(name: String): Boolean = value(name).jsonPrimitive.booleanOrNull
    ?: throw ContractDecodeException(ContractIssue.INVALID_CONTENT)

private fun JsonObject.array(
    name: String,
    minSize: Int = 0,
    maxSize: Int = Int.MAX_VALUE,
    exactSize: Int? = null,
): JsonArray {
    val array = try {
        value(name).jsonArray
    } catch (_: IllegalArgumentException) {
        throw ContractDecodeException(ContractIssue.INVALID_CONTENT)
    }
    if (exactSize != null) require(array.size == exactSize) else require(array.size in minSize..maxSize)
    return array
}

private fun JsonElement.objectValue(): JsonObject = try {
    jsonObject
} catch (_: IllegalArgumentException) {
    throw ContractDecodeException(ContractIssue.INVALID_CONTENT)
}

private fun JsonElement.stringValue(maxLength: Int): String {
    val primitive = this as? JsonPrimitive ?: throw ContractDecodeException(ContractIssue.INVALID_CONTENT)
    val value = primitive.contentOrNull ?: throw ContractDecodeException(ContractIssue.INVALID_CONTENT)
    require(primitive.isString && value.isNotEmpty() && value.length <= maxLength && value.none(Char::isISOControl))
    return value
}
