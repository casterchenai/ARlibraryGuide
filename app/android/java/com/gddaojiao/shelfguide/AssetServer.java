package com.gddaojiao.shelfguide;

import android.content.Context;
import android.content.res.AssetManager;
import android.util.Log;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Tiny localhost asset server. WebView's getUserMedia (camera) is reliable on
 * http://127.0.0.1, which is treated as a secure context.
 */
public class AssetServer {
    private static final String TAG = "AssetServer";
    private final AssetManager assets;
    private final int port;
    private volatile boolean running;
    private ServerSocket serverSocket;
    private Thread acceptThread;

    public AssetServer(Context context, int port) {
        this.assets = context.getAssets();
        this.port = port;
    }

    public void start() throws IOException {
        serverSocket = new ServerSocket(port, 40, InetAddress.getByName("127.0.0.1"));
        running = true;
        acceptThread = new Thread(new Runnable() {
            @Override
            public void run() {
                while (running) {
                    try {
                        Socket socket = serverSocket.accept();
                        Thread t = new Thread(new Runnable() {
                            @Override
                            public void run() {
                                handle(socket);
                            }
                        });
                        t.setDaemon(true);
                        t.start();
                    } catch (IOException e) {
                        if (running) Log.w(TAG, "accept: " + e.getMessage());
                    }
                }
            }
        }, "asset-accept");
        acceptThread.setDaemon(true);
        acceptThread.start();
    }

    public int getPort() {
        return port;
    }

    public void stop() {
        running = false;
        try {
            if (serverSocket != null) serverSocket.close();
        } catch (IOException ignored) {
        }
    }

    private void handle(Socket socket) {
        try (Socket s = socket) {
            s.setSoTimeout(15000);
            String request = readLine(s.getInputStream());
            if (request == null || request.isEmpty()) return;
            String[] parts = request.split(" ");
            String path = parts.length > 1 ? parts[1] : "/";
            int q = path.indexOf('?');
            if (q >= 0) path = path.substring(0, q);
            path = URLDecoder.decode(path, "UTF-8");
            if (path.equals("/") || path.isEmpty()) path = "/index.html";
            if (path.contains("..")) {
                sendText(s, 403, "Forbidden");
                return;
            }
            String assetPath = "www" + path;
            byte[] body;
            try {
                body = readAsset(assetPath);
            } catch (IOException e) {
                sendText(s, 404, "Not Found");
                return;
            }
            String type = contentType(path);
            OutputStream out = s.getOutputStream();
            String headers = "HTTP/1.1 200 OK\r\n" +
                    "Content-Type: " + type + "\r\n" +
                    "Content-Length: " + body.length + "\r\n" +
                    "Cache-Control: no-store\r\n" +
                    "Connection: close\r\n\r\n";
            out.write(headers.getBytes(StandardCharsets.UTF_8));
            out.write(body);
            out.flush();
        } catch (Exception e) {
            Log.w(TAG, "handle: " + e.getMessage());
        }
    }

    private String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\n') break;
            if (c != '\r') buf.write(c);
            if (buf.size() > 8192) break;
        }
        return new String(buf.toByteArray(), StandardCharsets.UTF_8);
    }

    private byte[] readAsset(String path) throws IOException {
        try (InputStream is = assets.open(path)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) > 0) out.write(buf, 0, n);
            return out.toByteArray();
        }
    }

    private void sendText(Socket s, int code, String text) {
        try {
            byte[] body = text.getBytes(StandardCharsets.UTF_8);
            OutputStream out = s.getOutputStream();
            String headers = "HTTP/1.1 " + code + " " + text + "\r\n" +
                    "Content-Type: text/plain; charset=utf-8\r\n" +
                    "Content-Length: " + body.length + "\r\n" +
                    "Connection: close\r\n\r\n";
            out.write(headers.getBytes(StandardCharsets.UTF_8));
            out.write(body);
            out.flush();
        } catch (IOException ignored) {
        }
    }

    private String contentType(String path) {
        String p = path.toLowerCase(Locale.US);
        if (p.endsWith(".html")) return "text/html; charset=utf-8";
        if (p.endsWith(".css")) return "text/css; charset=utf-8";
        if (p.endsWith(".js")) return "application/javascript; charset=utf-8";
        if (p.endsWith(".json")) return "application/json; charset=utf-8";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".woff2")) return "font/woff2";
        return "application/octet-stream";
    }
}
