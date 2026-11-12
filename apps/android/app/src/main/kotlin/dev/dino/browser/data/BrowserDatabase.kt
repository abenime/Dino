package dev.dino.browser.data

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.withTransaction
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.withContext

@Entity(
    tableName = "history",
    indices = [Index(value = ["visitedAt"]), Index(value = ["url"])],
)
data class HistoryEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val url: String,
    val title: String,
    val visitedAt: Long,
)

@Entity(tableName = "bookmarks")
data class BookmarkEntity(
    @PrimaryKey val url: String,
    val title: String,
    val createdAt: Long,
)

@Dao
interface HistoryDao {
    @Query("SELECT * FROM history ORDER BY visitedAt DESC LIMIT :limit")
    fun observeRecent(limit: Int = 250): Flow<List<HistoryEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(entry: HistoryEntity)

    @Query("DELETE FROM history")
    suspend fun clear()

    @Query("DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY visitedAt DESC LIMIT :keep)")
    suspend fun trimTo(keep: Int)
}

@Dao
interface BookmarkDao {
    @Query("SELECT * FROM bookmarks ORDER BY createdAt DESC")
    fun observeAll(): Flow<List<BookmarkEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(bookmark: BookmarkEntity)

    @Query("DELETE FROM bookmarks WHERE url = :url")
    suspend fun delete(url: String)

    @Query("SELECT EXISTS(SELECT 1 FROM bookmarks WHERE url = :url)")
    suspend fun contains(url: String): Boolean

    @Query("DELETE FROM bookmarks")
    suspend fun clear()

    @Query("DELETE FROM bookmarks WHERE url NOT IN (SELECT url FROM bookmarks ORDER BY createdAt DESC LIMIT :keep)")
    suspend fun trimTo(keep: Int)
}

@Database(
    entities = [HistoryEntity::class, BookmarkEntity::class],
    version = 1,
    exportSchema = true,
)
abstract class BrowserDatabase : RoomDatabase() {
    abstract fun historyDao(): HistoryDao
    abstract fun bookmarkDao(): BookmarkDao

    companion object {
        fun create(context: Context): BrowserDatabase = Room.databaseBuilder(
            context.applicationContext,
            BrowserDatabase::class.java,
            "dino-browser.db",
        ).build()
    }
}

class BrowsingRepository(databaseProvider: () -> BrowserDatabase) {
    private val databaseInstance: BrowserDatabase by lazy(LazyThreadSafetyMode.SYNCHRONIZED, databaseProvider)

    val history: Flow<List<HistoryEntity>> = flow {
        val database = database()
        emitAll(database.historyDao().observeRecent())
    }.flowOn(Dispatchers.IO)

    val bookmarks: Flow<List<BookmarkEntity>> = flow {
        val database = database()
        emitAll(database.bookmarkDao().observeAll())
    }.flowOn(Dispatchers.IO)

    suspend fun recordVisit(url: String, title: String, now: Long = System.currentTimeMillis()) {
        if (url.length > 8_192 || (!url.startsWith("http://") && !url.startsWith("https://"))) return
        val database = database()
        database.historyDao().insert(HistoryEntity(url = url, title = title.take(200).ifBlank { url.take(200) }, visitedAt = now))
        database.historyDao().trimTo(2_000)
    }

    suspend fun addBookmark(url: String, title: String, now: Long = System.currentTimeMillis()) {
        if (url.length > 8_192 || (!url.startsWith("http://") && !url.startsWith("https://"))) return
        val database = database()
        database.bookmarkDao().upsert(BookmarkEntity(url, title.take(200).ifBlank { url.take(200) }, now))
        database.bookmarkDao().trimTo(500)
    }

    suspend fun removeBookmark(url: String) = database().bookmarkDao().delete(url)
    suspend fun isBookmarked(url: String): Boolean = database().bookmarkDao().contains(url)

    suspend fun clearHistory() = database().historyDao().clear()
    suspend fun clearBookmarks() = database().bookmarkDao().clear()

    suspend fun clearSelected(history: Boolean, bookmarks: Boolean) {
        val database = database()
        database.withTransaction {
            if (history) database.historyDao().clear()
            if (bookmarks) database.bookmarkDao().clear()
        }
    }

    private suspend fun database(): BrowserDatabase = withContext(Dispatchers.IO) { databaseInstance }
}
