package com.gddaojiao.shelfguide;

import android.webkit.CookieManager;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import org.json.*;

/** Fixed first-party endpoints only. Never expose session data to the asset page. */
final class SceneClient {
    private static final String BASE = "https://gddaoist.org.cn/api/library/shelf-planning";
    private static final String SCENE = BASE + "/scene";

    private static JSONObject call(String url, byte[] payload, String csrf) throws Exception {
        HttpURLConnection c = (HttpURLConnection)new URL(url).openConnection();
        try {
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(12000);
            c.setReadTimeout(115000);
            CookieManager cookies = CookieManager.getInstance();
            String cookie = cookies.getCookie(url);
            if (cookie != null) c.setRequestProperty("Cookie",cookie);
            if (payload != null) {
                c.setRequestMethod("POST");
                c.setRequestProperty("Content-Type","application/json");
                c.setRequestProperty("x-policy-csrf",csrf);
                c.setDoOutput(true);
                c.setFixedLengthStreamingMode(payload.length);
                try (OutputStream out = c.getOutputStream()) { out.write(payload); }
            }
            int status = c.getResponseCode();
            if (status != 200) return new JSONObject().put("http",status);
            for (int i=1; c.getHeaderField(i)!=null; i++) {
                if ("Set-Cookie".equalsIgnoreCase(c.getHeaderFieldKey(i))) cookies.setCookie(url,c.getHeaderField(i));
            }
            cookies.flush();
            try (InputStream in=c.getInputStream()) {
                ByteArrayOutputStream bytes=new ByteArrayOutputStream();
                byte[] block=new byte[8192]; int n;
                while ((n=in.read(block))!=-1) {
                    if (bytes.size()+n>1500000) throw new IOException();
                    bytes.write(block,0,n);
                }
                return new JSONObject(bytes.toString("UTF-8"));
            }
        } finally { c.disconnect(); }
    }
    static JSONObject capture(String body) throws Exception {
        if (body==null || body.length()>6291456) return new JSONObject().put("http",413);
        JSONObject access=call(BASE+"/mobile",null,null);
        if (!access.optBoolean("canWrite")) return new JSONObject().put("http",access.optInt("http",403));
        if (body.isEmpty()) return new JSONObject().put("authenticated",true).put("enabled",access.optBoolean("enabled"));
        byte[] bytes=body.getBytes(StandardCharsets.UTF_8);
        if (bytes.length>6291456) return new JSONObject().put("http",413);
        return call(BASE+"/mobile",bytes,access.getString("csrf"));
    }
    static JSONObject run(String session, String body) throws Exception {
        if (session == null || !session.matches("[0-9a-f-]{36}") || body == null || body.length()>6291456) throw new IOException();
        if (body.isEmpty()) return call(SCENE+"?session="+session,null,null);
        JSONObject input=new JSONObject(body);
        if (!session.equals(input.getString("sessionId"))) throw new IOException();
        String action=input.getString("action");
        if ("ledger".equals(action)) {
            String query=input.getString("query");
            int offset=input.getInt("offset");
            if (!query.matches("pending|all|未上架|[0-9]{4,40}|[AB][0-9]{2}(-L[1-6])?") || offset<0 || offset>999999)
                return new JSONObject().put("http",400);
            return call(SCENE+"?ledger="+URLEncoder.encode(query,"UTF-8")+"&offset="+offset,null,null);
        }
        if ("confirmCopy".equals(action) || "rejectCopy".equals(action)) {
            if (!input.getBoolean("physicallyChecked")) throw new IOException();
        } else if (!"send".equals(action) || !input.getBoolean("consentToConfiguredProvider")) throw new IOException();
        byte[] data=body.getBytes(StandardCharsets.UTF_8);
        if (data.length>6291456) return new JSONObject().put("http",413);
        JSONObject access=call(BASE+"/mobile",null,null);
        if (!access.optBoolean("canWrite")) return new JSONObject().put("http",access.optInt("http",403));
        return call(SCENE,data,access.getString("csrf"));
    }
}
