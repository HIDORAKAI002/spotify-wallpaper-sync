# Keep WebView JS bridge methods intact
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
