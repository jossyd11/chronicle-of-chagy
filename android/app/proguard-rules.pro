# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# HaishinKit (Kick streaming from the phone, live/KickLiveService.kt): keep the library whole so
# release builds stream exactly like debug builds (codecs, RTMP messages and screen objects).
-keep class com.haishinkit.** { *; }
-dontwarn com.haishinkit.**

# test builds: the crash reporter is started by name from the manifest
-keep class app.chronicleofchagy.diag.** { *; }

# Room creates its generated database classes by reflection (Class.newInstance), and R8's full
# mode drops constructors it cannot see used. Without this, WorkManager's WorkDatabase_Impl (pulled
# in by AdMob) loses its constructor and the app dies at start-up on every phone:
#   "Unable to get provider androidx.startup.InitializationProvider:
#    Failed to create an instance of androidx.work.impl.WorkDatabase" (Samsung S21, Android 13).
-keep class * extends androidx.room.RoomDatabase { <init>(); }

# Mobile Wallet Adapter (the phone's Solana wallet): its protocol classes are read by name
-keep class com.solana.mobilewalletadapter.** { *; }
-keep class app.chronicleofchagy.wallet.** { *; }
