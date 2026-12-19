package com.gddaojiao.shelfguide;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import org.json.JSONArray;
import org.json.JSONObject;
import java.net.HttpURLConnection;
import java.net.URL;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

public class MainActivity extends Activity {
    private WebView webView;
    private static final String LOCAL = "https://appassets.androidplatform.net/";
    private String exportData;
    private void exportDone(boolean ok) {
        exportData = null;
        if (localPage(webView.getUrl())) webView.evaluateJavascript("window.exportDone("+ok+")", null);
    }
    private class Backup {
        @JavascriptInterface public void save(String data) {
            runOnUiThread(() -> {
                if (!localPage(webView.getUrl()) || exportData != null) return;
                if (data == null || data.length() > 10500000) { exportDone(false); return; }
                exportData = data;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json").putExtra(Intent.EXTRA_TITLE,"library-backup.json"),2002);
                } catch (Exception e) { exportDone(false); }
            });
        }
    }
    private boolean syncRunning;
    private static final int REQ_CAMERA = 1001;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().setStatusBarColor(Color.rgb(23, 53, 43));
        getWindow().setNavigationBarColor(Color.rgb(23, 53, 43));
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(247, 241, 230));
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        if (Build.VERSION.SDK_INT >= 21) {
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        }
        if (Build.VERSION.SDK_INT >= 19) {
            WebView.setWebContentsDebuggingEnabled(false);
        }
        webView.setWebViewClient(new WebViewClient() {
            @Override public android.webkit.WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                String url = req.getUrl().toString();
                if (!req.isForMainFrame() && url.matches("https://gddaoist[.]org[.]cn/api/(student-intake|library-board)([?].*)?")) return null;
                if (url.startsWith(LOCAL)) {
                    String file = url.substring(LOCAL.length());
                    if (file.matches("[A-Za-z0-9_.-]+[.](js|json|html|png)") && (!req.isForMainFrame() || file.equals("index.html"))) {
                        String mime = file.endsWith(".js") ? "application/javascript" : file.endsWith(".json") ? "application/json" : file.endsWith(".png") ? "image/png" : "text/html";
                        try { return new android.webkit.WebResourceResponse(mime, "UTF-8", getAssets().open("www/"+file)); }
                        catch (Exception ignored) {}
                    }
                }
                return new android.webkit.WebResourceResponse("text/plain","UTF-8",404,"Not Found",null,null);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) { return !localPage(request.getUrl().toString()); }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) { return !localPage(url); }
        });
        webView.addJavascriptInterface(new Backup(), "StudentExport");
        webView.addJavascriptInterface(new LibraryBridge(), "LibraryPortal");
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        boolean camera = false;
                        for (String r : request.getResources()) {
                            if ("android.webkit.resource.VIDEO_CAPTURE".equals(r)) camera = true;
                        }
                        if (camera && localPage(request.getOrigin().toString()) && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                        else request.deny();
                    }
                });
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                return true;
            }
        });
        setContentView(webView);

        if (Build.VERSION.SDK_INT >= 23 &&
                checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA);
        }

        webView.loadUrl(LOCAL + "index.html");
    }

    static boolean validSlot(String shelf, String slot) {
        return shelf != null && slot != null && shelf.matches("(?:A(?:0[1-9]|[1-3][0-9]|40)|B(?:0[1-9]|1[0-9]|2[0-7]))")
            && slot.matches("(?:whole|L[1-6])") && !(shelf.startsWith("B") && slot.equals("L6"));
    }
    private boolean localPage(String url) {
        return LOCAL.equals(url) || (LOCAL+"index.html").equals(url) || LOCAL.substring(0,LOCAL.length()-1).equals(url);
    }
    private class LibraryBridge {
        @JavascriptInterface public void openScene() { discuss(""); }
        @JavascriptInterface public void discuss(final String barcode) {
            if (barcode == null || !barcode.matches("[0-9]{0,40}")) return;
            runOnUiThread(() -> {
                if (!localPage(webView.getUrl())) return;
                Intent intent = new Intent(MainActivity.this, PortalActivity.class);
                intent.putExtra("shelf", "A01"); intent.putExtra("slot", "whole");
                intent.putExtra("barcode", barcode); intent.putExtra("scene", true); startActivityForResult(intent, 2001);
            });
        }
        @JavascriptInterface public void openCapture(final String shelf, final String slot) {
            runOnUiThread(() -> {
                if (!localPage(webView.getUrl()) || !validSlot(shelf, slot)) return;
                Intent intent = new Intent(MainActivity.this, PortalActivity.class);
                intent.putExtra("shelf", shelf); intent.putExtra("slot", slot); startActivityForResult(intent, 2001);
            });
        }
        @JavascriptInterface public void refreshPhotos() { runOnUiThread(() -> syncPhotos()); }
    }
    private void syncPhotos() {
        if (webView == null || !localPage(webView.getUrl()) || syncRunning) return;
        syncRunning = true;
        // HttpOnly session never reaches local HTML/JS. Network destination is fixed, never supplied by JS.
        final String cookie = CookieManager.getInstance().getCookie("https://gddaoist.org.cn");
        new Thread(() -> {
            String result = "{\"error\":\"照片状态同步失败，请检查网络或重新登录\"}";
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection)new URL("https://gddaoist.org.cn/api/library/shelf-planning/photos").openConnection();
                conn.setConnectTimeout(15000); conn.setReadTimeout(30000); conn.setInstanceFollowRedirects(false);
                if (cookie != null) conn.setRequestProperty("Cookie", cookie);
                if (conn.getResponseCode() == 200) {
                    ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                    try (InputStream in = conn.getInputStream()) {
                        byte[] chunk = new byte[8192]; int n;
                        while ((n = in.read(chunk)) != -1) { if (buffer.size() + n > 512000) throw new Exception(); buffer.write(chunk, 0, n); }
                    }
                    JSONObject source = new JSONObject(buffer.toString("UTF-8"));
                    if (!"gddaoist.library.shelf-photos.v1".equals(source.getString("schema"))) throw new Exception();
                    JSONArray photos = source.getJSONArray("photos"), safe = new JSONArray();
                    if (photos.length() > 442) throw new Exception();
                    for (int i = 0; i < photos.length(); i++) {
                        JSONObject photo = photos.getJSONObject(i); String shelf = photo.getString("shelfId"), slot = photo.getString("slot");
                        if (!validSlot(shelf, slot)) throw new Exception();
                        JSONObject row = new JSONObject(); row.put("shelfId", shelf); row.put("slot", slot); safe.put(row);
                    }
                    JSONObject reply = new JSONObject(); reply.put("photos", safe); result = reply.toString();
                } else if (conn.getResponseCode() == 401) result = "{\"error\":\"请先打开拍照页登录省道协账号\"}";
                else if (conn.getResponseCode() == 403) result = "{\"error\":\"当前账号没有馆藏读取权限\"}";
            } catch (Exception ignored) { /* No response bodies, URLs with tokens, or credentials in logs. */ }
            finally { if (conn != null) conn.disconnect(); }
            final String payload = result;
            runOnUiThread(() -> {
                syncRunning = false;
                if (!isFinishing() && webView != null && localPage(webView.getUrl())) webView.evaluateJavascript("window.onLibraryPhotoStatus && window.onLibraryPhotoStatus(" + payload + ")", null);
            });
        }, "library-photo-status").start();
    }
    @Override protected void onResume() { super.onResume(); if (webView != null) syncPhotos(); }
    @Override protected void onActivityResult(int code, int result, Intent intent) {
        super.onActivityResult(code, result, intent); if (code == 2001) syncPhotos();
        if (code == 2002) {
            if (result != RESULT_OK || exportData == null || intent == null || intent.getData() == null || !"content".equals(intent.getData().getScheme())) { exportDone(false); return; }
            final String data = exportData;
            new Thread(() -> {
                try (java.io.OutputStream out = getContentResolver().openOutputStream(intent.getData(),"wt")) {
                    out.write(data.getBytes("UTF-8"));
                } catch (Exception e) { runOnUiThread(() -> exportDone(false)); return; }
                runOnUiThread(() -> exportDone(true));
            }).start();
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_CAMERA) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                Toast.makeText(this, "相机已授权，可扫馆藏条码", Toast.LENGTH_SHORT).show();
            } else {
                Toast.makeText(this, "未授权相机，可手动输入馆藏条码", Toast.LENGTH_LONG).show();
            }
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {

        if (webView != null) {
            webView.loadUrl("about:blank");
            webView.destroy();
        }
        super.onDestroy();
    }
}
