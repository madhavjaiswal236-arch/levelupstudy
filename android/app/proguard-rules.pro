# LevelUp Study ProGuard / R8 Rules (FORT-015)
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Keep Capacitor Core, Bridge & Plugins
-keep class com.getcapacitor.** { *; }
-keep class com.capacitorjs.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod public *;
}

# Keep WebView JavaScript interfaces
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Keep Firebase / Google Play Services reflective classes
-keep class com.google.firebase.** { *; }
-dontwarn com.google.firebase.**
-dontwarn com.google.android.gms.**

# Keep MainActivity
-keep class com.levelupstudy.app.MainActivity { *; }
