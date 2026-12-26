package com.gddaojiao.shelfguide;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

/** Single-purpose cache URI for ACTION_IMAGE_CAPTURE, never the general file system. */
public final class CaptureProvider extends ContentProvider {
    static final String AUTH = "com.gddaojiao.shelfguide.photo";
    @Override public boolean onCreate() { return true; }
    private File file(Uri u) {
        if (!AUTH.equals(u.getAuthority()) || u.getPath()==null || !u.getPath().matches("/shot-[a-f0-9-]{36}\\.jpg"))
            throw new IllegalArgumentException("Not a photo");
        return new File(getContext().getCacheDir(),u.getLastPathSegment());
    }
    @Override public String getType(Uri u) { file(u); return "image/jpeg"; }
    @Override public ParcelFileDescriptor openFile(Uri u,String mode) throws FileNotFoundException {
        File f=file(u);
        if (!f.isFile()) throw new FileNotFoundException();
        int flags=ParcelFileDescriptor.parseMode(mode) & ~ParcelFileDescriptor.MODE_CREATE;
        return ParcelFileDescriptor.open(f,flags);
    }
    @Override public Cursor query(Uri u,String[] projection,String where,String[] args,String order) {
        File f=file(u);String[] keys=projection==null?new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE}:projection;
        MatrixCursor result=new MatrixCursor(keys);MatrixCursor.RowBuilder row=result.newRow();
        for(String key:keys)row.add(OpenableColumns.DISPLAY_NAME.equals(key)?f.getName():OpenableColumns.SIZE.equals(key)?Long.valueOf(f.length()):null);
        return result;
    }
    @Override public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
    @Override public int update(Uri u,ContentValues v,String w,String[] a){throw new UnsupportedOperationException();}
    @Override public int delete(Uri u,String w,String[] a){throw new UnsupportedOperationException();}
}
