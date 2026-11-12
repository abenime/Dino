package dev.dino.browser.testing

internal fun goldenResource(path: String): String {
    val classLoader = checkNotNull(Thread.currentThread().contextClassLoader)
    val stream = checkNotNull(classLoader.getResourceAsStream(path)) { "Missing generated golden resource: $path" }
    return stream.bufferedReader(Charsets.UTF_8).use { it.readText() }
}
