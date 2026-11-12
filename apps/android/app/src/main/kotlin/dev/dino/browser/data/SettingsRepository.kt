package dev.dino.browser.data

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import dev.dino.browser.contracts.ThemeId
import dev.dino.browser.generated.GeneratedSharedContractFallbacks
import java.io.IOException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map

enum class SearchEngine(val displayName: String, val queryTemplate: String) {
    DUCKDUCKGO("DuckDuckGo", "https://duckduckgo.com/?q={query}"),
    GOOGLE("Google", "https://www.google.com/search?q={query}"),
    BRAVE("Brave", "https://search.brave.com/search?q={query}"),
}

data class AppSettings(
    val loaded: Boolean = false,
    val onboardingComplete: Boolean = false,
    val reduceMotion: Boolean = false,
    val muted: Boolean = false,
    val trackerBlocking: Boolean = true,
    val theme: ThemeId = ThemeId(GeneratedSharedContractFallbacks.DEFAULT_THEME_ID),
    val searchEngine: SearchEngine = SearchEngine.DUCKDUCKGO,
    val homepage: String = "",
)

private val Context.dinoDataStore by preferencesDataStore(name = "dino_settings")

class SettingsRepository(private val context: Context) {
    private object Keys {
        val onboardingComplete = booleanPreferencesKey("onboarding_complete")
        val reduceMotion = booleanPreferencesKey("reduce_motion")
        val muted = booleanPreferencesKey("muted")
        val trackerBlocking = booleanPreferencesKey("tracker_blocking")
        val theme = stringPreferencesKey("theme")
        val searchEngine = stringPreferencesKey("search_engine")
        val homepage = stringPreferencesKey("homepage")
    }

    val settings: Flow<AppSettings> = context.dinoDataStore.data
        .catch { error ->
            if (error is IOException) emit(androidx.datastore.preferences.core.emptyPreferences())
            else throw error
        }
        .map { preferences ->
            AppSettings(
                loaded = true,
                onboardingComplete = preferences[Keys.onboardingComplete] ?: false,
                reduceMotion = preferences[Keys.reduceMotion] ?: false,
                muted = preferences[Keys.muted] ?: false,
                trackerBlocking = preferences[Keys.trackerBlocking] ?: true,
                theme = preferences[Keys.theme].let { stored ->
                    val canonical = stored?.takeIf(GeneratedSharedContractFallbacks.THEME_IDS::contains)
                        ?: GeneratedSharedContractFallbacks.DEFAULT_THEME_ID
                    ThemeId(canonical)
                },
                searchEngine = preferences[Keys.searchEngine].enumOrDefault(SearchEngine.DUCKDUCKGO),
                homepage = preferences[Keys.homepage].orEmpty(),
            )
        }

    suspend fun setOnboardingComplete(complete: Boolean) = update(Keys.onboardingComplete, complete)
    suspend fun setReduceMotion(enabled: Boolean) = update(Keys.reduceMotion, enabled)
    suspend fun setMuted(enabled: Boolean) = update(Keys.muted, enabled)
    suspend fun setTrackerBlocking(enabled: Boolean) = update(Keys.trackerBlocking, enabled)
    suspend fun setTheme(theme: ThemeId) = update(Keys.theme, theme.value)
    suspend fun setSearchEngine(engine: SearchEngine) = update(Keys.searchEngine, engine.name)
    suspend fun setHomepage(homepage: String) = update(Keys.homepage, homepage.trim().take(2_048))

    private suspend fun update(key: androidx.datastore.preferences.core.Preferences.Key<Boolean>, value: Boolean) {
        context.dinoDataStore.edit { it[key] = value }
    }

    private suspend fun update(key: androidx.datastore.preferences.core.Preferences.Key<String>, value: String) {
        context.dinoDataStore.edit { it[key] = value }
    }
}

private inline fun <reified T : Enum<T>> String?.enumOrDefault(default: T): T =
    this?.let { value -> enumValues<T>().firstOrNull { it.name == value } } ?: default
