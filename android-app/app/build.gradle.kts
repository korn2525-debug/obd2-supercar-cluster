plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.attrage.obd2cluster"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.attrage.obd2cluster"
        minSdk = 24
        targetSdk = 34
        versionCode = 11
        versionName = "5.2.5"
    }

    buildFeatures {
        buildConfig = true
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
    }

    lint {
        abortOnError = true
        checkReleaseBuilds = false
        disable += listOf("GradleDependency", "NewerVersionAvailable", "MissingTranslation")
    }

    signingConfigs {
        create("release") {
            val ksFile = rootProject.file("keystore/obd2-cluster.p12")
            if (ksFile.exists()) {
                storeFile = ksFile
                storeType = "PKCS12"
                storePassword = System.getenv("SIGNING_STORE_PASS") ?: ""
                keyAlias = System.getenv("SIGNING_KEY_ALIAS") ?: "obd2cluster"
                keyPassword = System.getenv("SIGNING_KEY_PASS") ?: ""
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            val ksFile = rootProject.file("keystore/obd2-cluster.p12")
            if (ksFile.exists() && !System.getenv("SIGNING_STORE_PASS").isNullOrBlank()) {
                signingConfig = signingConfigs.getByName("release")
            }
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

base {
    archivesName.set("OBD2-Supercar-Cluster-v${android.defaultConfig.versionName}")
}

dependencies {
    implementation("androidx.core:core-ktx:1.12.0")
    implementation("androidx.appcompat:appcompat:1.6.1")
    implementation("androidx.webkit:webkit:1.10.0")
    testImplementation("junit:junit:4.13.2")
}
