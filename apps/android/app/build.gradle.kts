import org.gradle.api.tasks.PathSensitivity

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
}

// Android refuses to install an unsigned APK. Release builds use the private key below when it is set up,
// and this computer's debug key otherwise. Updates only install over a build signed with the same key.
val releaseKeystore = providers.environmentVariable("DINO_KEYSTORE_FILE").orNull?.takeIf { it.isNotBlank() }

fun requiredSigningValue(name: String): String =
    providers.environmentVariable(name).orNull?.takeIf { it.isNotBlank() }
        ?: error("$name must be set when DINO_KEYSTORE_FILE is set")

val repositoryRoot = rootProject.layout.projectDirectory.dir("../..")
val sharedRoot = repositoryRoot.dir("shared")
val sharedGenerator = rootProject.layout.projectDirectory.file("gradle/generate-shared-contracts.mjs")
val sharedGeneratorTest = rootProject.layout.projectDirectory.file("gradle/generate-shared-contracts.test.mjs")
val generatedSharedRoot = layout.buildDirectory.dir("generated/shared-contracts")

val generateSharedContracts = tasks.register<Exec>("generateSharedContracts") {
    group = "build setup"
    description = "Validate and copy canonical shared contracts into Android build output"
    inputs.files(
        fileTree(sharedRoot) {
            include("**/*.json", "**/*.svg")
        },
        sharedGenerator,
        repositoryRoot.file("tools/lib/asset-validation.mjs"),
        repositoryRoot.file("tools/lib/json-schema-validation.mjs"),
        repositoryRoot.file("tools/lib/shared-contract-validation.mjs"),
    ).withPathSensitivity(PathSensitivity.RELATIVE)
    outputs.dir(generatedSharedRoot)
    commandLine(
        "node",
        sharedGenerator.asFile.absolutePath,
        repositoryRoot.asFile.absolutePath,
        generatedSharedRoot.get().asFile.absolutePath,
    )
}

val testSharedContractGenerator = tasks.register<Exec>("testSharedContractGenerator") {
    group = "verification"
    description = "Test Android shared-contract generation safety checks"
    inputs.files(
        sharedGeneratorTest,
        repositoryRoot.file("tools/lib/asset-validation.mjs"),
        repositoryRoot.file("tools/lib/json-schema-validation.mjs"),
        repositoryRoot.file("tools/lib/shared-contract-validation.mjs"),
    ).withPathSensitivity(PathSensitivity.RELATIVE)
    commandLine("node", "--test", sharedGeneratorTest.asFile.absolutePath)
}

android {
    namespace = "dev.dino.browser"
    compileSdk {
        version = release(36) {
            minorApiLevel = 1
        }
    }
    buildToolsVersion = "36.1.0"

    defaultConfig {
        applicationId = "dev.dino.browser"
        minSdk = 28
        targetSdk = 36
        // Each shared build needs a higher number, or phones refuse to update. GitHub sets it automatically.
        versionCode = providers.environmentVariable("DINO_VERSION_CODE").orNull?.toInt() ?: 2
        versionName = "1.0.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables.useSupportLibrary = true
    }

    signingConfigs {
        if (releaseKeystore != null) {
            create("release") {
                storeFile = file(releaseKeystore)
                storePassword = requiredSigningValue("DINO_KEYSTORE_PASSWORD")
                keyAlias = requiredSigningValue("DINO_KEY_ALIAS")
                keyPassword = requiredSigningValue("DINO_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    packaging {
        resources.excludes += setOf(
            "/META-INF/{AL2.0,LGPL2.1}",
            "/META-INF/LICENSE*",
            "/META-INF/NOTICE*",
        )
    }

    testOptions {
        unitTests.isIncludeAndroidResources = true
    }

    sourceSets {
        getByName("main") {
            java.directories.add(generatedSharedRoot.get().dir("main/java").asFile.absolutePath)
            res.directories.add(generatedSharedRoot.get().dir("main/res").asFile.absolutePath)
        }
        getByName("test") {
            resources.directories.add(generatedSharedRoot.get().dir("test/resources").asFile.absolutePath)
        }
    }
}

tasks.named("preBuild") {
    dependsOn(generateSharedContracts)
}

tasks.withType<org.gradle.api.tasks.testing.Test>().configureEach {
    dependsOn(generateSharedContracts, testSharedContractGenerator)
}

ksp {
    arg("room.schemaLocation", "$projectDir/schemas")
}

dependencyLocking {
    lockAllConfigurations()
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2026.11.01")

    implementation(composeBom)
    implementation("androidx.activity:activity-compose:1.12.4")
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.10.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.10.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-ktx:2.10.0")
    implementation("androidx.datastore:datastore-preferences:1.3.0")
    implementation("androidx.room:room-runtime:2.8.5")
    implementation("androidx.room:room-ktx:2.8.5")
    implementation("androidx.webkit:webkit:1.18.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.13.0")

    ksp("androidx.room:room-compiler:2.8.5")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.11.0")

    debugImplementation(composeBom)
    debugImplementation("androidx.compose.ui:ui-tooling")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}
