package com.gddaojiao.shelfguide;

import static android.opengl.GLES20.*;
import static android.opengl.GLES11Ext.GL_TEXTURE_EXTERNAL_OES;
import com.google.ar.core.Coordinates2d;
import com.google.ar.core.Frame;
import java.nio.*;

final class Background {
    int texture;
    private int program,pos,uv;
    private static FloatBuffer buffer(){return ByteBuffer.allocateDirect(32).order(ByteOrder.nativeOrder()).asFloatBuffer();}
    private final FloatBuffer vertices=buffer().put(new float[]{-1,-1,1,-1,-1,1,1,1});
    private final FloatBuffer coords=buffer();

    private int shader(int type,String code){
        int id=glCreateShader(type);
        glShaderSource(id,code);glCompileShader(id);
        int[] result=new int[1];glGetShaderiv(id,GL_COMPILE_STATUS,result,0);
        if(result[0]==0)throw new IllegalStateException();return id;
    }
    void init(){
        int[] ids=new int[1];glGenTextures(1,ids,0);texture=ids[0];
        glBindTexture(GL_TEXTURE_EXTERNAL_OES,texture);
        glTexParameteri(GL_TEXTURE_EXTERNAL_OES,GL_TEXTURE_WRAP_S,GL_CLAMP_TO_EDGE);
        glTexParameteri(GL_TEXTURE_EXTERNAL_OES,GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE);
        glTexParameteri(GL_TEXTURE_EXTERNAL_OES,GL_TEXTURE_MIN_FILTER,GL_LINEAR);
        glTexParameteri(GL_TEXTURE_EXTERNAL_OES,GL_TEXTURE_MAG_FILTER,GL_LINEAR);
        program=glCreateProgram();
        glAttachShader(program,shader(GL_VERTEX_SHADER,"attribute vec2 p; attribute vec2 t; varying vec2 v;void main(){v=t;gl_Position=vec4(p,0.,1.);}"));
        glAttachShader(program,shader(GL_FRAGMENT_SHADER,"#extension GL_OES_EGL_image_external : require\nprecision mediump float; uniform samplerExternalOES frameTex; varying vec2 v;void main(){gl_FragColor=texture2D(frameTex,v);}"));
        glLinkProgram(program);glGetProgramiv(program,GL_LINK_STATUS,ids,0);
        if(ids[0]==0)throw new IllegalStateException();
        pos=glGetAttribLocation(program,"p");uv=glGetAttribLocation(program,"t");
    }
    void draw(Frame frame){
        vertices.rewind();coords.rewind();
        frame.transformCoordinates2d(Coordinates2d.OPENGL_NORMALIZED_DEVICE_COORDINATES,vertices,Coordinates2d.TEXTURE_NORMALIZED,coords);
        vertices.rewind();coords.rewind();
        glUseProgram(program);glActiveTexture(GL_TEXTURE0);glBindTexture(GL_TEXTURE_EXTERNAL_OES,texture);
        glVertexAttribPointer(pos,2,GL_FLOAT,false,0,vertices);
        glVertexAttribPointer(uv,2,GL_FLOAT,false,0,coords);
        glEnableVertexAttribArray(pos);glEnableVertexAttribArray(uv);
        glDrawArrays(GL_TRIANGLE_STRIP,0,4);
    }
}
