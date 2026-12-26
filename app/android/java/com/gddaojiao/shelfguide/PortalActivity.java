package com.gddaojiao.shelfguide;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

/** Same-origin HTTPS capture/login. No JavaScript bridge and no TOS credentials. */
public class PortalActivity extends Activity {
    private WebView web;
    private ValueCallback<Uri[]> chooser;
    private PermissionRequest pendingCamera;
    private Intent pendingVideo;
    private void pickFile(Intent intent, String title) {
        try { startActivityForResult(Intent.createChooser(intent, title), 42); }
        catch (Exception e) {
            if (chooser != null) chooser.onReceiveValue(null);
            chooser = null;
            Toast.makeText(this, "无法打开相机或相册，请在系统相机拍摄后从相册选择", Toast.LENGTH_LONG).show();
        }
    }
    static boolean trusted(String url) {
        if (url == null) return false;
        Uri u = Uri.parse(url);
        return "https".equals(u.getScheme()) && "gddaoist.org.cn".equals(u.getHost())
            && (u.getPort() == -1 || u.getPort() == 443) && u.getUserInfo() == null;
    }
    private boolean navigate(String url) {
        if ("gddlibrary://capture-complete".equals(url) && trusted(web.getUrl())) {
            setResult(RESULT_OK); finish(); return true;
        }
        if (trusted(url)) return false;
        Toast.makeText(this, "仅允许省道协 HTTPS 页面", Toast.LENGTH_SHORT).show(); return true;
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        String shelf = getIntent().getStringExtra("shelf"), slot = getIntent().getStringExtra("slot");
        if (!MainActivity.validSlot(shelf, slot)) { finish(); return; }
        web = new WebView(this); WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false); s.setAllowContentAccess(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) {
                if (getIntent().getBooleanExtra("login", false) && trusted(url) && "/portal".equals(Uri.parse(url).getPath())) { CookieManager.getInstance().flush(); finish(); }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return navigate(r.getUrl().toString()); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return navigate(url); }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> {
                    if (!trusted(request.getOrigin().toString()) || !trusted(web.getUrl())) { request.deny(); return; }
                    boolean video = false;
                    for (String r : request.getResources()) if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) video = true;
                    if (!video) { request.deny(); return; }
                    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    else { if (pendingCamera != null) pendingCamera.deny(); pendingCamera = request; requestPermissions(new String[]{Manifest.permission.CAMERA}, 41); }
                });
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) { if (pendingCamera == request) pendingCamera = null; }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (!trusted(web.getUrl())) return false;
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = callback; pendingVideo = null;
                boolean video = false;
                for (String accept : params.getAcceptTypes()) if (accept != null && accept.contains("video/")) video = true;
                Intent pick;
                if (video && params.isCaptureEnabled()) {
                    pick = new Intent(MediaStore.ACTION_VIDEO_CAPTURE);
                    pick.putExtra(MediaStore.EXTRA_DURATION_LIMIT, 20);
                    pick.putExtra(MediaStore.EXTRA_VIDEO_QUALITY, 0);
                    if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                        pendingVideo = pick;
                        requestPermissions(new String[]{Manifest.permission.CAMERA}, 43);
                        return true;
                    }
                } else {
                    pick = new Intent(Intent.ACTION_GET_CONTENT);
                    pick.setType(video ? "*/*" : "image/*");
                    if (video) pick.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"video/*", "image/jpeg", "image/png", "image/webp"});
                    pick.addCategory(Intent.CATEGORY_OPENABLE);
                }
                pickFile(pick, video ? "拍摄／选择现场短视频或照片" : "选择书架照片");
                return true;
            }
        });
        setContentView(web);
        if (getIntent().getBooleanExtra("login", false)) web.loadUrl("https://gddaoist.org.cn/login");
        else if (getIntent().getBooleanExtra("field",false)) {
            Uri.Builder url=Uri.parse("https://gddaoist.org.cn/library/shelf-planning/field").buildUpon();
            if (!"whole".equals(slot)) {
                String bay=getIntent().getStringExtra("bay");
                if (bay==null || !bay.matches("[LRW]")) { finish();return; }
                url.appendQueryParameter("slot",shelf+"-"+slot+"-"+bay);
                int w=getIntent().getIntExtra("w",0),h=getIntent().getIntExtra("h",0);
                if(w>0 && h>0)url.appendQueryParameter("width",String.valueOf(w)).appendQueryParameter("height",String.valueOf(h));
            }
            web.loadUrl(url.build().toString());
        }
        else web.loadUrl("https://gddaoist.org.cn/library/shelf-planning/capture?shelf=" + shelf + "&slot=" + slot + "&app=android");
    }
    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(code, permissions, grants);
        if (code == 41 && pendingCamera != null) {
            if (grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED && trusted(web.getUrl())) pendingCamera.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else pendingCamera.deny(); pendingCamera = null;
        }
        if (code == 43 && pendingVideo != null) {
            Intent intent = pendingVideo; pendingVideo = null;
            if (grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED && trusted(web.getUrl()) && chooser != null) pickFile(intent, "拍摄现场短视频");
            else {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = null;
                Toast.makeText(this, "未获相机权限，可从相册选择已拍视频", Toast.LENGTH_LONG).show();
            }
        }
    }
    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == 42 && chooser != null) {
            Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
            if (uri != null && !"content".equals(uri.getScheme())) uri = null;
            chooser.onReceiveValue(uri == null ? null : new Uri[]{uri}); chooser = null;
        }
    }
    @Override protected void onPause() { super.onPause(); CookieManager.getInstance().flush(); }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else finish(); }
    @Override protected void onDestroy() {
        if (chooser != null) chooser.onReceiveValue(null);
        if (pendingCamera != null) pendingCamera.deny();
        if (web != null) { web.loadUrl("about:blank"); web.destroy(); }
        super.onDestroy();
    }
}
