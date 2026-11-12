package dev.dino.browser.contracts

import dev.dino.browser.generated.GeneratedSharedContractFallbacks
import java.util.Collections
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class SharedContractDecoderTest {
    @Test
    fun `loads canonical theme and dinosaur IDs into immutable bounded models`() {
        val result = SharedContractDecoder.loadThemes(GeneratedSharedContractFallbacks.themesJson())
        assertTrue(result is ContractLoadResult.Loaded)
        val catalog = result.value
        assertEquals(1, catalog.schemaVersion)
        assertEquals(GeneratedSharedContractFallbacks.DEFAULT_THEME_ID, catalog.defaultThemeId.value)
        assertEquals(GeneratedSharedContractFallbacks.THEME_IDS, catalog.themes.map { it.id.value })
        assertEquals(GeneratedSharedContractFallbacks.DINOSAUR_IDS, catalog.dinosaurs.map { it.id.value })
        @Suppress("UNCHECKED_CAST")
        assertThrows(UnsupportedOperationException::class.java) {
            (catalog.themes as MutableList<ThemeDefinition>).add(catalog.themes.first())
        }
    }

    @Test
    fun `unsupported theme schema uses generated safe fallback`() {
        val changed = GeneratedSharedContractFallbacks.themesJsonText().replace("\"schemaVersion\": 1", "\"schemaVersion\": 99").encodeToByteArray()
        val result = SharedContractDecoder.loadThemes(changed)
        assertTrue(result is ContractLoadResult.Fallback)
        result as ContractLoadResult.Fallback
        assertEquals(ContractIssue.UNSUPPORTED_SCHEMA, result.issue)
        assertSame(SharedContractFallbacks.themeCatalog, result.value)
    }

    @Test
    fun `malformed and oversized theme contracts use fallback`() {
        val malformed = SharedContractDecoder.loadThemes("{".encodeToByteArray()) as ContractLoadResult.Fallback
        assertEquals(ContractIssue.MALFORMED_JSON, malformed.issue)
        val oversized = SharedContractDecoder.loadThemes(ByteArray(MAX_THEME_CONTRACT_BYTES + 1)) as ContractLoadResult.Fallback
        assertEquals(ContractIssue.TOO_LARGE, oversized.issue)
    }

    @Test
    fun `invalid theme content fails closed`() {
        val changed = GeneratedSharedContractFallbacks.themesJsonText().replace("#100D1C", "#100d1c").encodeToByteArray()
        val result = SharedContractDecoder.loadThemes(changed) as ContractLoadResult.Fallback
        assertEquals(ContractIssue.INVALID_CONTENT, result.issue)
    }

    @Test
    fun `loads tracker rules and rejects unsupported malformed and invalid contracts`() {
        val loaded = SharedContractDecoder.loadTrackers(GeneratedSharedContractFallbacks.trackersJson())
        assertTrue(loaded is ContractLoadResult.Loaded)
        assertEquals(18, loaded.value.entries.size)

        val unsupportedBytes = GeneratedSharedContractFallbacks.trackersJsonText()
            .replace("\"schemaVersion\": 1", "\"schemaVersion\": 2")
            .encodeToByteArray()
        val unsupported = SharedContractDecoder.loadTrackers(unsupportedBytes) as ContractLoadResult.Fallback
        assertEquals(ContractIssue.UNSUPPORTED_SCHEMA, unsupported.issue)

        val malformed = SharedContractDecoder.loadTrackers("not-json".encodeToByteArray()) as ContractLoadResult.Fallback
        assertEquals(ContractIssue.MALFORMED_JSON, malformed.issue)

        val invalidBytes = GeneratedSharedContractFallbacks.trackersJsonText()
            .replace("\"adnxs.com\"", "\"ADNXS.COM\"")
            .encodeToByteArray()
        val invalid = SharedContractDecoder.loadTrackers(invalidBytes) as ContractLoadResult.Fallback
        assertEquals(ContractIssue.INVALID_CONTENT, invalid.issue)
    }
}
