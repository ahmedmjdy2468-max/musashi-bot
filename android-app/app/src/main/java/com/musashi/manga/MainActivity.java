package com.musashi.manga;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebResourceResponse;
import android.webkit.WebViewClient;
import android.webkit.JavascriptInterface;
import android.util.Base64;
import android.os.Build;
import android.provider.MediaStore;
import android.content.ContentValues;
import java.io.OutputStream;
import java.io.File;
import java.io.FileOutputStream;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.net.URI;
import java.util.Locale;

/**
 * مانجا موساشي — تطبيق Android خفيف يفتح خدمة Musashi الحية نفسها
 * (الموقع والباكند كما هما، بلا أي نسخة محتوى داخل التطبيق).
 * العنوان من R.string.app_url (يُولَّد في build.gradle وقابل للتغيير).
 */
public class MainActivity extends Activity {

    private static final int FILE_CHOOSER_REQUEST = 1001;

    private WebView webView;
    private FrameLayout root;
    private LinearLayout splash;
    private LinearLayout errorBox;
    private ProgressBar progress;
    private ValueCallback<Uri[]> fileCallback;
    private String appHost = "";
    private boolean mainFrameFailed = false;
    private long lastBridgePromptAt = 0;

    /** أصل التطبيق الدقيق فقط (https + appHost نفسه، لا نطاقات فرعية). */
    private boolean isAppOrigin(String url) {
        if (url == null || appHost == null || appHost.isEmpty()) return false;
        try {
            URI u = new URI(url);
            return "https".equalsIgnoreCase(u.getScheme())
                    && appHost.equalsIgnoreCase(u.getHost());
        } catch (Exception e) {
            return false;
        }
    }

    private static String safeDownloadName(String fileName) {
        String name = (fileName == null ? "musashi-file" : fileName)
                .replaceAll(".*[/\\\\]", "")
                .replaceAll("[^A-Za-z0-9._-]", "_");
        while (name.startsWith(".")) name = name.substring(1);
        if (name.isEmpty()) name = "musashi-file";
        if (name.length() > 120) name = name.substring(name.length() - 120);
        return name;
    }

    /** امتدادات حفظ مسموحة فقط — لا apk/html/js قابلة للتنفيذ/التصيّد. */
    private static String mimeForAllowedExt(String safeName) {
        String n = safeName.toLowerCase(Locale.ROOT);
        if (n.endsWith(".json")) return "application/json";
        if (n.endsWith(".zip")) return "application/zip";
        if (n.endsWith(".cbz")) return "application/vnd.comicbook+zip";
        if (n.endsWith(".pdf")) return "application/pdf";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
        if (n.endsWith(".webp")) return "image/webp";
        if (n.endsWith(".gif")) return "image/gif";
        if (n.endsWith(".txt")) return "text/plain";
        if (n.endsWith(".epub")) return "application/epub+zip";
        if (n.endsWith(".mp3")) return "audio/mpeg";
        if (n.endsWith(".mp4")) return "video/mp4";
        return null;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        String appUrl = getString(R.string.app_url);
        try {
            appHost = new URI(appUrl).getHost();
        } catch (Exception ignored) {
            appHost = "";
        }

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#0b0e13"));

        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(webView);

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        FrameLayout.LayoutParams pp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(3));
        pp.gravity = Gravity.TOP;
        progress.setLayoutParams(pp);
        root.addView(progress);

        splash = buildSplash();
        root.addView(splash);

        errorBox = buildErrorBox();
        errorBox.setVisibility(View.GONE);
        root.addView(errorBox);

        setContentView(root);
        setupWebView();

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(appUrl);
        }
    }

    private void setupWebView() {
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        webView.addJavascriptInterface(new DownloadBridge(), "MusashiAndroid");

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, false);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleNavigation(request.getUrl());
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleNavigation(Uri.parse(url));
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                mainFrameFailed = false;
                errorBox.setVisibility(View.GONE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                splash.setVisibility(View.GONE);
                progress.setVisibility(View.GONE);
                if (!mainFrameFailed) errorBox.setVisibility(View.GONE);
                CookieManager.getInstance().flush();
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request,
                                            WebResourceResponse errorResponse) {
                // خطأ HTTP في الإطار الرئيسي (503 أثناء إعادة تشغيل الباكند
                // مثلًا) كان يعرض صفحة الخطأ الخام بدل صندوق إعادة المحاولة.
                if (request.isForMainFrame() && errorResponse.getStatusCode() >= 500) {
                    mainFrameFailed = true;
                    splash.setVisibility(View.GONE);
                    progress.setVisibility(View.GONE);
                    errorBox.setVisibility(View.VISIBLE);
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request,
                                        WebResourceError error) {
                if (request.isForMainFrame()) {
                    mainFrameFailed = true;
                    splash.setVisibility(View.GONE);
                    progress.setVisibility(View.GONE);
                    errorBox.setVisibility(View.VISIBLE);
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                progress.setProgress(newProgress);
                progress.setVisibility(newProgress >= 100 ? View.GONE : View.VISIBLE);
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), FILE_CHOOSER_REQUEST);
                } catch (ActivityNotFoundException e) {
                    fileCallback = null;
                    Toast.makeText(MainActivity.this,
                            "لا يوجد تطبيق لاختيار الملفات على هذا الجهاز", Toast.LENGTH_LONG).show();
                    return false;
                }
                return true;
            }
        });

        // تنزيل الملفات (CBZ/ZIP/صور…) إلى مجلد التنزيلات في الجهاز
        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                        String mimeType, long contentLength) {
                if (url != null && (url.startsWith("blob:") || url.startsWith("data:"))) {
                    // DownloadManager لا يفهم blob/data — رسالة واضحة بدل فشل صامت.
                    Toast.makeText(MainActivity.this,
                            "هذا الملف يُحفظ من داخل التطبيق — حدّث التطبيق أو جرّب من المتصفح",
                            Toast.LENGTH_LONG).show();
                    return;
                }
                try {
                    Uri downloadUri = Uri.parse(url);
                    if (!"https".equalsIgnoreCase(downloadUri.getScheme())) {
                        Toast.makeText(MainActivity.this,
                                "روابط التنزيل غير الآمنة مرفوضة", Toast.LENGTH_LONG).show();
                        return;
                    }
                    String fileName = safeDownloadName(
                            URLUtil.guessFileName(url, contentDisposition, mimeType));
                    String safeMime = mimeForAllowedExt(fileName);
                    if (safeMime == null) {
                        Toast.makeText(MainActivity.this,
                                "نوع هذا الملف غير مسموح بحفظه من التطبيق", Toast.LENGTH_LONG).show();
                        return;
                    }
                    DownloadManager.Request req = new DownloadManager.Request(downloadUri);
                    req.setMimeType(safeMime);
                    // الكوكيز لأصل التطبيق فقط — لا تتسرب لمضيف تنزيل خارجي
                    if (isAppOrigin(url)) {
                        String cookies = CookieManager.getInstance().getCookie(url);
                        if (cookies != null) req.addRequestHeader("Cookie", cookies);
                    }
                    if (userAgent != null) req.addRequestHeader("User-Agent", userAgent);
                    req.setTitle(fileName);
                    req.setDescription("مانجا موساشي — جارٍ التنزيل");
                    req.setNotificationVisibility(
                            DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
                    DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                    if (dm != null) {
                        dm.enqueue(req);
                        Toast.makeText(MainActivity.this,
                                "بدأ التنزيل — ستجده في مجلد التنزيلات", Toast.LENGTH_SHORT).show();
                    }
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this,
                            "تعذّر بدء التنزيل — جرّب من المتصفح", Toast.LENGTH_LONG).show();
                }
            }
        });
    }

    /**
     * جسر حفظ ملفات blob (تصدير النسخة الاحتياطية/الفصول) في التنزيلات.
     * addJavascriptInterface متاح لكل إطار، فلا يكفي وجود الجسر:
     * نشترط أن تكون الصفحة الرئيسية أصل التطبيق الدقيق، ونوع ملف
     * مسموحًا، وتأكيدًا صريحًا من المستخدم يعرض الاسم والحجم قبل
     * أي كتابة — إطار خارجي لا يستطيع الحفظ الصامت في Downloads.
     */
    private class DownloadBridge {
        @JavascriptInterface
        public void saveBase64File(String fileName, String base64, String mimeType) {
            runOnUiThread(() -> {
                try {
                    if (!isAppOrigin(webView.getUrl())) {
                        Toast.makeText(MainActivity.this,
                                "الحفظ مسموح من موقع موساشي فقط", Toast.LENGTH_LONG).show();
                        return;
                    }
                    long now = System.currentTimeMillis();
                    if (now - lastBridgePromptAt < 3000) return; // ضد إغراق النوافذ
                    lastBridgePromptAt = now;
                    if (base64 == null || base64.length() > 28_000_000) {
                        throw new IllegalArgumentException("too large");
                    }
                    String safeName = safeDownloadName(fileName);
                    String mime = mimeForAllowedExt(safeName);
                    if (mime == null) {
                        Toast.makeText(MainActivity.this,
                                "نوع هذا الملف غير مسموح بحفظه من التطبيق", Toast.LENGTH_LONG).show();
                        return;
                    }
                    byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                    if (bytes.length == 0 || bytes.length > 21_000_000) {
                        throw new IllegalArgumentException("bad size");
                    }
                    long kb = Math.max(1, bytes.length / 1024);
                    new AlertDialog.Builder(MainActivity.this)
                            .setTitle("حفظ في مجلد التنزيلات؟")
                            .setMessage(safeName + "\nالحجم: " + kb + " كيلوبايت")
                            .setPositiveButton("حفظ", (d, w) -> writeDownloadFile(safeName, bytes, mime))
                            .setNegativeButton("إلغاء", null)
                            .show();
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this,
                            "تعذّر حفظ الملف — جرّب من المتصفح", Toast.LENGTH_LONG).show();
                }
            });
        }
    }

    private void writeDownloadFile(String safeName, byte[] bytes, String mime) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                values.put(MediaStore.Downloads.MIME_TYPE, mime);
                values.put(MediaStore.Downloads.IS_PENDING, 1);
                Uri uri = getContentResolver().insert(
                        MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IllegalStateException("no uri");
                try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                    if (out == null) throw new IllegalStateException("no stream");
                    out.write(bytes);
                }
                values.clear();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                getContentResolver().update(uri, values, null, null);
            } else {
                File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) throw new IllegalStateException("no dir");
                try (FileOutputStream out = new FileOutputStream(new File(dir, safeName))) {
                    out.write(bytes);
                }
            }
            Toast.makeText(this, "حُفظ الملف في مجلد التنزيلات", Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Toast.makeText(this, "تعذّر حفظ الملف — جرّب من المتصفح", Toast.LENGTH_LONG).show();
        }
    }

    /** روابط خدمة موساشي تبقى داخل التطبيق؛ غيرها يفتح خارجيًا بأمان. */
    private boolean handleNavigation(Uri uri) {
        if (uri == null) return true;
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
        if (scheme.equals("http") || scheme.equals("https")) {
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
            boolean internal = !appHost.isEmpty()
                    && (host.equals(appHost) || host.endsWith("." + appHost));
            if (internal && scheme.equals("https")) return false; // داخل WebView
            openExternal(uri);
            return true;
        }
        // tel: mailto: whatsapp: intent: وغيرها — تطبيقها الخارجي فقط
        openExternal(uri);
        return true;
    }

    private void openExternal(Uri uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "لا يوجد تطبيق لفتح هذا الرابط", Toast.LENGTH_SHORT).show();
        }
    }

    private LinearLayout buildSplash() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#0b0e13"));
        box.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.musashi_logo);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(128), dp(128));
        lp.bottomMargin = dp(18);
        logo.setLayoutParams(lp);
        box.addView(logo);

        TextView title = new TextView(this);
        title.setText("مانجا موساشي");
        title.setTextColor(Color.parseColor("#f3ead2"));
        title.setTextSize(26);
        title.setGravity(Gravity.CENTER);
        box.addView(title);

        TextView sub = new TextView(this);
        sub.setText("جارٍ تحميل مكتبتك…");
        sub.setTextColor(Color.parseColor("#9aa7b8"));
        sub.setTextSize(15);
        sub.setGravity(Gravity.CENTER);
        sub.setPadding(0, dp(8), 0, dp(20));
        box.addView(sub);

        box.addView(new ProgressBar(this));
        return box;
    }

    private LinearLayout buildErrorBox() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#0b0e13"));
        box.setPadding(dp(28), dp(28), dp(28), dp(28));
        box.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        TextView title = new TextView(this);
        title.setText("تعذّر الاتصال");
        title.setTextColor(Color.parseColor("#f3ead2"));
        title.setTextSize(24);
        title.setGravity(Gravity.CENTER);
        box.addView(title);

        TextView msg = new TextView(this);
        msg.setText("ما قدرنا نوصل لخدمة مانجا موساشي. تأكد من الإنترنت ثم حاول مرة ثانية — مكتبتك وحسابك محفوظان كما هما.");
        msg.setTextColor(Color.parseColor("#9aa7b8"));
        msg.setTextSize(16);
        msg.setGravity(Gravity.CENTER);
        msg.setLineSpacing(0, 1.5f);
        msg.setPadding(0, dp(12), 0, dp(24));
        box.addView(msg);

        Button retry = new Button(this);
        retry.setText("إعادة المحاولة");
        retry.setTextSize(17);
        retry.setTextColor(Color.WHITE);
        retry.setBackgroundColor(Color.parseColor("#1f9d55"));
        retry.setPadding(dp(36), dp(12), dp(36), dp(12));
        retry.setOnClickListener(v -> {
            errorBox.setVisibility(View.GONE);
            splash.setVisibility(View.VISIBLE);
            webView.reload();
        });
        box.addView(retry);
        return box;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST && fileCallback != null) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int count = data.getClipData().getItemCount();
                    result = new Uri[count];
                    for (int i = 0; i < count; i++) {
                        result[i] = data.getClipData().getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    result = new Uri[]{data.getData()};
                }
            }
            fileCallback.onReceiveValue(result);
            fileCallback = null;
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
        if (webView != null) webView.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
