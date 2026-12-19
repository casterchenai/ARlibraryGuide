package com.gddaojiao.shelfguide;

import android.app.Activity;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.opengl.GLSurfaceView;
import android.os.Bundle;
import android.view.*;
import android.widget.*;
import com.google.ar.core.*;
import java.util.*;
import org.json.*;
import javax.microedition.khronos.egl.EGLConfig;
import javax.microedition.khronos.opengles.GL10;

public final class WalkActivity extends Activity implements GLSurfaceView.Renderer {
    private GLSurfaceView surface;
    private Session session;
    private Anchor origin;
    private final Background bg=new Background();
    private final Map<String,double[]> points=new LinkedHashMap<>();
    private TextView status,arrow,help;
    private Button fix;
    private Spinner reference;
    private LinearLayout panel;
    private String goal;
    private int level, w,h,rotation;
    private double sx,sz,offset;
    private volatile boolean failed, active;
    private volatile String requested;
    private boolean installing, visible;
    private int attempts;
    private long lastUpdate, pausedSince;
    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private TextView label(String content,int size){
        TextView t=new TextView(this); t.setText(content); t.setTextSize(size);
        t.setTextColor(Color.WHITE); t.setGravity(Gravity.CENTER);t.setPadding(dp(8),dp(5),dp(8),dp(5));
        t.setShadowLayer(5,0,1,Color.BLACK);return t;
    }
    private Button button(String text,View.OnClickListener click){
        Button b=new Button(this);b.setText(text);b.setOnClickListener(click);
        b.setTextColor(Color.rgb(10,64,49));panel.addView(b);return b;
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        goal=getIntent().getStringExtra("goal");level=getIntent().getIntExtra("level",1);
        sx=getIntent().getDoubleExtra("x",0);sz=getIntent().getDoubleExtra("z",0);
        try(java.io.InputStream in=getAssets().open("www/shelves.json")){
            Scanner sc=new Scanner(in,"UTF-8").useDelimiter("\\A");
            JSONArray rows=new JSONObject(sc.next()).getJSONArray("shelves");
            for(int i=0;i<rows.length();i++){
                JSONObject row=rows.getJSONObject(i);
                points.put(row.getString("id"),new double[]{row.getDouble("x"),row.getDouble("z")});
            }
            if (!points.containsKey(goal)) throw new Exception();
        }catch(Exception bad){setResult(2);finish();return;}
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        FrameLayout root=new FrameLayout(this);root.setBackgroundColor(Color.rgb(12,49,43));
        surface=new GLSurfaceView(this);surface.setEGLContextClientVersion(2);
        surface.setPreserveEGLContextOnPause(true);surface.setRenderer(this);
        surface.setRenderMode(GLSurfaceView.RENDERMODE_WHEN_DIRTY);
        root.addView(surface);
        status=label("正在检查 ARCore 服务…",18);status.setBackgroundColor(0xca103e36);
        root.addView(status,new FrameLayout.LayoutParams(-1,-2,Gravity.TOP));
        arrow=label("⊕",54);arrow.setTextColor(0xffffda89);
        root.addView(arrow,new FrameLayout.LayoutParams(dp(120),dp(120),Gravity.CENTER));
        panel=new LinearLayout(this);panel.setOrientation(LinearLayout.VERTICAL);panel.setPadding(dp(12),dp(6),dp(12),dp(8));
        panel.setBackgroundColor(0xed103e36);
        root.addView(panel,new FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM));
        help=label("站在刚才选的位置，缓慢平移手机。对准一个看得清的单柜中央。",15);
        panel.addView(help);reference=new Spinner(this);
        ArrayList<String> ids=new ArrayList<>();ids.add("选择准星中的柜号");ids.addAll(points.keySet());
        reference.setAdapter(new ArrayAdapter<String>(this,android.R.layout.simple_spinner_dropdown_item,ids));
        panel.addView(reference,new LinearLayout.LayoutParams(-1,dp(48)));
        fix=button("确认朝向",v->{
            if(reference.getSelectedItemPosition()<1){help.setText("请先选择镜头对准的实际柜号，不是共用标牌。");return;}
            String id=reference.getSelectedItem().toString();
            if(distance(id)<1){help.setText("请对准一米以外的书柜，减少校准误差。");return;}
            requested=id;
        });
        fix.setEnabled(false);
        button("改用定点指引",v->{setResult(2);finish();});
        setContentView(root);
    }
    private double distance(String id){double[] p=points.get(id);return Math.hypot(p[0]-sx,p[1]-sz);}
    private double bearing(String id){double[] p=points.get(id);return Math.atan2(p[0]-sx,sz-p[1]);}
    private void fallback(String why){
        if(failed)return;
        failed=true;active=false;
        runOnUiThread(()->{
            if(isFinishing())return;
            status.setText("此设备暂不能使用 ARCore");
            arrow.setVisibility(View.GONE);reference.setVisibility(View.GONE);fix.setVisibility(View.GONE);
            help.setText(why+"。可用相机定点校准，移动后重新选站位。");
            surface.setRenderMode(GLSurfaceView.RENDERMODE_WHEN_DIRTY);
        });
    }
    @Override protected void onResume(){
        super.onResume();visible=true;
        if(failed||surface==null)return;
        if(checkSelfPermission(android.Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED){
            requestPermissions(new String[]{android.Manifest.permission.CAMERA},90);return;
        }
        launch();
    }
    @Override public void onRequestPermissionsResult(int code,String[] p,int[] result){
        super.onRequestPermissionsResult(code,p,result);
        if(code==90){
            if(result.length>0&&result[0]==PackageManager.PERMISSION_GRANTED)launch();
            else fallback("未授予相机权限，请在设置中允许相机");
        }
    }
    private static String unavailable(ArCoreApk.Availability a) {
        if(a==ArCoreApk.Availability.UNSUPPORTED_DEVICE_NOT_CAPABLE)return "Google AR 服务报告当前设备环境不兼容";
        return "无法确认 AR 服务可用性（"+a.name()+"）";
    }
    private void launch(){
        if(!visible||active||failed||isFinishing())return;
        try{
            if(session==null){
                ArCoreApk sdk=ArCoreApk.getInstance();
                ArCoreApk.Availability available=sdk.checkAvailability(this);
                if(available.isTransient()){if(++attempts>12)fallback("AR 服务检查超时");else status.postDelayed(this::launch,500);return;}
                if(!available.isSupported()){fallback(unavailable(available));return;}
                if(available!=ArCoreApk.Availability.SUPPORTED_INSTALLED && !installing){
                    status.setText("需要安装或更新 Google Play AR 服务");
                    reference.setVisibility(View.GONE);fix.setEnabled(true);fix.setText("打开官方安装提示");
                    fix.setOnClickListener(v->{
                        try{installing=true;if(sdk.requestInstall(this,true)==ArCoreApk.InstallStatus.INSTALLED)recreate();}
                        catch(Exception|LinkageError ex){fallback("无法打开官方 AR 服务安装");}
                    });return;
                }
                if(sdk.requestInstall(this,false)!=ArCoreApk.InstallStatus.INSTALLED){fallback("服务未安装");return;}
                if(installing){installing=false;recreate();return;}
                session=new Session(this);
                Config config=new Config(session);config.setPlaneFindingMode(Config.PlaneFindingMode.DISABLED);
                config.setUpdateMode(Config.UpdateMode.BLOCKING);
                session.configure(config);
            }
            rotation=getWindowManager().getDefaultDisplay().getRotation();
            session.resume();pausedSince=0;active=true;surface.onResume();
            surface.setRenderMode(GLSurfaceView.RENDERMODE_CONTINUOUSLY);
        }catch(Exception|LinkageError e){fallback("AR 启动失败："+e.getClass().getSimpleName());}
    }
    @Override protected void onPause(){
        visible=false;active=false;if(surface!=null)surface.onPause();
        if(session!=null)session.pause();super.onPause();
    }
    @Override protected void onDestroy(){
        if(origin!=null)origin.detach();
        if(session!=null)session.close();super.onDestroy();
    }
    public void onSurfaceCreated(GL10 gl,EGLConfig cfg){try{bg.init();}catch(RuntimeException e){fallback("无法绘制相机画面");}}
    public void onSurfaceChanged(GL10 gl,int width,int height){w=width;h=height;android.opengl.GLES20.glViewport(0,0,w,h);}
    public void onDrawFrame(GL10 gl){
        if(!active||session==null||w==0||h==0)return;
        try{
            session.setDisplayGeometry(rotation,w,h);
            session.setCameraTextureName(bg.texture);
            Frame frame=session.update();if(frame.getTimestamp()!=0)bg.draw(frame);
            Camera cam=frame.getCamera();
            if(cam.getTrackingState()!=TrackingState.TRACKING ||
                (origin!=null && origin.getTrackingState()!=TrackingState.TRACKING)){
                long now=android.os.SystemClock.elapsedRealtime();
                if(pausedSince==0)pausedSince=now;
                if(now-pausedSince>20000){fallback("20 秒内未能稳定跟踪，请换到光线充足、纹理清晰的位置重试");return;}
                requested=null;update("跟踪暂停 · 请先站定，缓慢平移手机",null,false);return;
            }
            pausedSince=0;
            Pose camera=cam.getPose();
            Pose local=origin==null?camera:origin.getPose().inverse().compose(camera);
            float[] axis=local.getZAxis();
            if(Math.hypot(axis[0],axis[2])<.65){requested=null;update("请竖持手机，镜头朝前",null,false);return;}
            double yaw=Math.atan2(-axis[0],axis[2]);
            String chosen=requested;requested=null;
            if(origin==null&&chosen!=null){
                origin=session.createAnchor(Pose.makeTranslation(camera.getTranslation()));
                offset=yaw-bearing(chosen);lastUpdate=0;
                runOnUiThread(()->{
                    reference.setVisibility(View.GONE);
                    help.setText("直线方位，不是通行路线。注意脚下与柜体，靠近后核对架签。");
                    fix.setText("已到柜 · 四角标定");fix.setOnClickListener(v->{setResult(3);finish();});
                    button("位置有偏差，重新选站位",v->finish());
                });return;
            }
            String title=goal+" · 第 "+level+" 层";
            if(origin==null){update(title+"  |  对准已知书柜",null,true);return;}
            double a=bearing(goal)+offset;
            double dx=distance(goal)*Math.sin(a)-local.tx(),dz=-distance(goal)*Math.cos(a)-local.tz();
            double d=Math.hypot(dx,dz),diff=Math.atan2(dx,-dz)-yaw;
            update(title+(d<1.15?"  |  请核对柜号":String.format(Locale.CHINA,"  |  约 %.1f 米",d)),
                d<1.15?null:(float)Math.toDegrees(Math.atan2(Math.sin(diff),Math.cos(diff))),true);
        }catch(Exception|LinkageError e){fallback("相机或空间跟踪已中断");}
    }
    private void update(String message,Float angle,boolean ok){
        long now=android.os.SystemClock.elapsedRealtime();if(now-lastUpdate<80)return;lastUpdate=now;
        runOnUiThread(()->{
            if(!active||failed)return;
            status.setText(message);fix.setEnabled(ok);
            arrow.setText(angle==null?"⊕":"↑");arrow.setRotation(angle==null?0:angle);
        });
    }
}
