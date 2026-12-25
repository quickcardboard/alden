package com.alden.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

import org.json.JSONObject;

/**
 * "Save to Alden" in the phone's Share menu. Takes only the text, the title and one
 * picture from what another app sends, and opens the quick capture pop-up with them.
 * (QuickCaptureActivity itself stays closed to other apps.)
 */
public class ShareActivity extends Activity {

    static final int MAX_TEXT = 8000;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            Intent next = captureIntent(getIntent());
            if (next != null) startActivity(next);
        } catch (Exception ignored) {
            // e.g. the other app gave no access to its picture
        }
        finish();
    }

    private Intent captureIntent(Intent from) throws Exception {
        if (from == null || !Intent.ACTION_SEND.equals(from.getAction())) return null;
        CharSequence text = from.getCharSequenceExtra(Intent.EXTRA_TEXT);
        String title = from.getStringExtra(Intent.EXTRA_SUBJECT);
        if (title == null || title.isEmpty()) title = from.getStringExtra(Intent.EXTRA_TITLE);
        Uri picture = null;
        if (from.getType() != null && from.getType().startsWith("image/")) {
            Object stream = from.getExtras() != null ? from.getExtras().get(Intent.EXTRA_STREAM) : null;
            // content: only, and never Alden's own files.
            if (stream instanceof Uri && "content".equals(((Uri) stream).getScheme())
                    && !(getPackageName() + ".fileprovider").equals(((Uri) stream).getAuthority())) picture = (Uri) stream;
        }
        if ((text == null || text.toString().trim().isEmpty()) && picture == null) return null;

        Intent next = new Intent(this, QuickCaptureActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                .putExtra("alden_action", "share")
                .putExtra("alden_shared", new JSONObject()
                        .put("title", cut(title, 300)).put("text", cut(text, MAX_TEXT)).toString());
        if (picture != null) {
            next.setClipData(ClipData.newRawUri("", picture));
            next.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        }
        return next;
    }

    private static String cut(CharSequence s, int max) {
        return s == null ? "" : s.length() > max ? s.subSequence(0, max).toString() : s.toString();
    }
}
