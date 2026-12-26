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
    private Uri cameraOutput;
    private java.io.File shot;
    private void releaseCameraGrant() {
        if (cameraOutput!=null) revokeUriPermission(cameraOutput, Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        cameraOutput=null;
    }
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
    private boolean syncRunning, sending;
    private android.webkit.ValueCallback<Uri[]> chooser;
    private long lastHeading;
    private final android.hardware.SensorEventListener rotation=new android.hardware.SensorEventListener() {
        public void onAccuracyChanged(android.hardware.Sensor s,int accuracy) {}
        public void onSensorChanged(android.hardware.SensorEvent e) {
            if (e.timestamp-lastHeading<80000000L) return;
            lastHeading=e.timestamp;
            float[] matrix=new float[9];
            android.hardware.SensorManager.getRotationMatrixFromVector(matrix,e.values);
            // Direction of the rear camera (-Z), not the top edge of the display.
            if (Math.hypot(matrix[2],matrix[5])<0.65) return;
            double angle=Math.toDegrees(Math.atan2(-matrix[2],-matrix[5]));
            if (Double.isFinite(angle) && localPage(webView.getUrl()))
                webView.evaluateJavascript("window.onYaw && window.onYaw("+angle+")",null);
        }
    };
    private void listen(boolean active) {
        android.hardware.SensorManager manager=(android.hardware.SensorManager)getSystemService(SENSOR_SERVICE);
        if (manager==null) return;
        manager.unregisterListener(rotation);
        if (!active) return;
        android.hardware.Sensor s=manager.getDefaultSensor(android.hardware.Sensor.TYPE_GAME_ROTATION_VECTOR);
        if (s==null) s=manager.getDefaultSensor(android.hardware.Sensor.TYPE_ROTATION_VECTOR);
        if (s!=null) manager.registerListener(rotation,s,android.hardware.SensorManager.SENSOR_DELAY_GAME);
    }
    @Override protected void onPause() { listen(false); super.onPause(); }
    private static final int REQ_CAMERA = 1001;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        java.io.File[] previous=getCacheDir().listFiles();
        if(previous!=null) for(java.io.File f:previous) if(f.getName().matches("shot-[a-f0-9-]{36}\\.jpg") && System.currentTimeMillis()-f.lastModified()>3600000L) f.delete();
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
            @Override public boolean onShowFileChooser(WebView view, android.webkit.ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (!localPage(view.getUrl()) || chooser!=null) return false;
                chooser=callback;
                Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                    .putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"video/*","image/jpeg","image/png","image/webp"});
                for (String mime : params.getAcceptTypes()) {
                    if ("application/json".equals(mime)) {
                        pick.removeExtra(Intent.EXTRA_MIME_TYPES);
                        pick.setType("application/json");
                    }
                }
                try {
                    if (params.isCaptureEnabled() && checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED) {
                        boolean photo=false;
                        for (String type:params.getAcceptTypes()) if (type.startsWith("image/")) photo=true;
                        if (photo) {
                            if(shot!=null) shot.delete();
                            shot=new java.io.File(getCacheDir(),"shot-"+java.util.UUID.randomUUID()+".jpg");
                            if(!shot.createNewFile()) throw new java.io.IOException();
                            cameraOutput=new Uri.Builder().scheme("content").authority(CaptureProvider.AUTH).appendPath(shot.getName()).build();
                            pick=new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE)
                                .putExtra(android.provider.MediaStore.EXTRA_OUTPUT,cameraOutput)
                                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                            pick.setClipData(android.content.ClipData.newRawUri("photo",cameraOutput));
                        } else pick=new Intent(android.provider.MediaStore.ACTION_VIDEO_CAPTURE)
                            .putExtra(android.provider.MediaStore.EXTRA_DURATION_LIMIT,300)
                            .putExtra(android.provider.MediaStore.EXTRA_SIZE_LIMIT,96L*1024*1024);
                    }
                    startActivityForResult(pick,2003);
                }
                catch(Exception e) { releaseCameraGrant(); chooser=null; callback.onReceiveValue(null); Toast.makeText(MainActivity.this,"无法打开系统相机或相册",Toast.LENGTH_LONG).show(); }
                return true;
            }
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
        @JavascriptInterface public void privacy() {
            runOnUiThread(() -> {
                if (!localPage(webView.getUrl())) return;
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://policies.google.com/privacy"))); }
                catch(Exception e) { Toast.makeText(MainActivity.this,"请用浏览器访问 policies.google.com/privacy",Toast.LENGTH_LONG).show(); }
            });
        }
        @JavascriptInterface public void walk(String shelf,int level,double x,double z) {
            if (!validSlot(shelf,"L"+level) || !(x>=-6 && x<=8 && z>=-1 && z<=12.3)) return;
            runOnUiThread(() -> {
                if (!localPage(webView.getUrl())) return;
                startActivityForResult(new Intent(MainActivity.this,WalkActivity.class)
                    .putExtra("goal",shelf).putExtra("level",level).putExtra("x",x).putExtra("z",z),2005);
            });
        }
        @JavascriptInterface public void openField(String shelf, int level, String bay, int width, int height) {
            runOnUiThread(() -> {
                if (!localPage(webView.getUrl()) || !validSlot(shelf, level==0?"whole":"L"+level)
                    || bay==null || !bay.matches("[LRW]") || width<0 || width>5000 || height<0 || height>1000) return;
                Intent i=new Intent(MainActivity.this,PortalActivity.class);
                i.putExtra("shelf",shelf).putExtra("slot",level==0?"whole":"L"+level).putExtra("field",true)
                 .putExtra("bay",bay).putExtra("w",width).putExtra("h",height);
                startActivity(i);
            });
        }
        @JavascriptInterface public void login() {
            runOnUiThread(() -> {
                if (!localPage(webView.getUrl())) return;
                Intent i=new Intent(MainActivity.this, PortalActivity.class);
                i.putExtra("login",true).putExtra("shelf","A01").putExtra("slot","whole");
                startActivityForResult(i,2004);
            });
        }
        @JavascriptInterface public void scene(final String session, final String body) {
            runOnUiThread(() -> {
                if (!localPage(webView.getUrl()) || sending) return;
                sending=true;
                new Thread(() -> {
                    JSONObject output;
                    try { output=SceneClient.run(session,body); }
                    catch(Exception e) { output=new JSONObject(); }
                    final String json=JSONObject.quote(output.toString());
                    runOnUiThread(() -> {
                        sending=false;
                        if (!isDestroyed() && localPage(webView.getUrl()))
                            webView.evaluateJavascript("window.sceneResult(JSON.parse("+json+"))",null);
                    });
                },"library-discussion").start();
            });
        }
        private boolean uploadingAnchor;
        @JavascriptInterface public void anchorPhoto(final String body) {
            runOnUiThread(() -> {
                if (!localPage(webView.getUrl()) || uploadingAnchor) return;
                uploadingAnchor=true;
                new Thread(() -> {
                    JSONObject result;
                    try { result=SceneClient.capture(body); }
                    catch(Exception e) { result=new JSONObject(); }
                    final String json=JSONObject.quote(result.toString());
                    runOnUiThread(() -> {
                        uploadingAnchor=false;
                        if (!isDestroyed() && localPage(webView.getUrl()))
                            webView.evaluateJavascript("window.anchorResult(JSON.parse("+json+"))",null);
                    });
                },"library-anchor").start();
            });
        }
        @JavascriptInterface public void immersive(final boolean active) {
            runOnUiThread(() -> {
                if (!localPage(webView.getUrl())) return;
                setRequestedOrientation(active ? android.content.pm.ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR :
                    android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
                getWindow().getDecorView().setSystemUiVisibility(active ?
                    View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY :
                    View.SYSTEM_UI_FLAG_VISIBLE);
            });
        }
        @JavascriptInterface public void compass(boolean enabled) {
            runOnUiThread(() -> {
                if (localPage(webView.getUrl())) listen(enabled);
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
        if (code==2005) webView.evaluateJavascript("window.walkFinished("+result+")",null);
        if (code==2003 && chooser!=null) {
            Uri uri=result==RESULT_OK && intent!=null ? intent.getData() : null;
            if(cameraOutput!=null){
                uri=result==RESULT_OK && shot!=null && shot.length()>0 ? cameraOutput : null;
                releaseCameraGrant();
                if(uri==null && result==RESULT_OK) Toast.makeText(this,"未收到完整照片，请使用手机相机拍摄后从相册导入",Toast.LENGTH_LONG).show();
            }
            chooser.onReceiveValue(uri!=null && "content".equals(uri.getScheme()) ? new Uri[]{uri} : null);
            chooser=null;
        }
        if (code==2004) webView.evaluateJavascript("window.afterLogin && window.afterLogin()",null);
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
        else webView.evaluateJavascript("window.backInApp ? window.backInApp() : false", result -> {
            if (!"true".equals(result)) finish();
        });
    }

    @Override
    protected void onDestroy() {
        releaseCameraGrant();
        if(shot!=null)shot.delete();

        if (webView != null) {
            webView.loadUrl("about:blank");
            webView.destroy();
        }
        super.onDestroy();
    }
}
