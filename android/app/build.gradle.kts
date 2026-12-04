plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val syncSharedStaticAssets by tasks.registering(Sync::class) {
    from(rootProject.file("../static"))
    into(layout.projectDirectory.dir("src/main/assets/www"))
}

val syncAppIcon by tasks.registering(Copy::class) {
    from(rootProject.file("../assets/logo.png"))
    into(layout.projectDirectory.dir("src/main/res/drawable"))
    rename { "app_logo.png" }
}

tasks.named("preBuild") {
    dependsOn(syncSharedStaticAssets, syncAppIcon)
}

android {
    namespace = "com.hidora.spotifywallpapersync"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.hidora.spotifywallpapersync"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.11.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
}
