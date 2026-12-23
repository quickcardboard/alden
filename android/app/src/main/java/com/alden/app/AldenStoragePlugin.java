package com.alden.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.DocumentsContract;
import android.util.Base64;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

@CapacitorPlugin(name = "AldenStorage")
public class AldenStoragePlugin extends Plugin {

    public static final String PREFS_NAME = "alden_storage_prefs";
    public static final String KEY_TREE_URI = "backup_tree_uri";
    private static final String PHOTOS_DIR = "photos";

    private String pendingSaveContent = null;
    private String pendingSaveFilename = null;
    private String pendingFilesJson = null;

    private Uri getPersistedTreeUri(Context ctx) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_TREE_URI, "");
        if (raw == null || raw.isEmpty()) return null;
        try {
            Uri uri = Uri.parse(raw);
            List<UriPermission> perms = ctx.getContentResolver().getPersistedUriPermissions();
            for (UriPermission p : perms) {
                if (p.getUri().equals(uri) && p.isReadPermission() && p.isWritePermission()) {
                    return uri;
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private String getFolderDisplayName(Context ctx, Uri treeUri) {
        if (treeUri == null) return "";
        try {
            String docId = DocumentsContract.getTreeDocumentId(treeUri);
            Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
            try (Cursor c = ctx.getContentResolver().query(
                    docUri,
                    new String[] { DocumentsContract.Document.COLUMN_DISPLAY_NAME },
                    null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    String name = c.getString(0);
                    if (name != null && !name.isEmpty()) return name;
                }
            }
            if (docId != null && docId.contains(":")) {
                return docId.substring(docId.indexOf(':') + 1);
            }
        } catch (Exception ignored) {
        }
        return "Backup folder";
    }

    private void persistTreePermission(Context ctx, Intent data) {
        if (data == null || data.getData() == null) return;
        Uri treeUri = data.getData();
        int takeFlags = data.getFlags()
                & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        if (takeFlags == 0) {
            takeFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
        }
        try {
            ctx.getContentResolver().takePersistableUriPermission(treeUri, takeFlags);
        } catch (Exception ignored) {
        }
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_TREE_URI, treeUri.toString())
                .apply();
    }

    private Intent buildFolderPickerIntent(boolean writable) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        int flags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION;
        if (writable) flags |= Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
        intent.addFlags(flags);
        return intent;
    }

    private String mimeForFilename(String filename) {
        String lower = filename.toLowerCase();
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".md")) return "text/markdown";
        if (lower.endsWith(".csv")) return "text/csv";
        return "text/plain";
    }

    private Map<String, Uri> listChildren(ContentResolver cr, Uri treeUri) {
        Map<String, Uri> children = new HashMap<>();
        String treeDocId = DocumentsContract.getTreeDocumentId(treeUri);
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, treeDocId);
        String[] projection = new String[] {
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE
        };
        try (Cursor c = cr.query(childrenUri, projection, null, null, null)) {
            if (c != null) {
                while (c.moveToNext()) {
                    String docId = c.getString(0);
                    String name = c.getString(1);
                    String mime = c.getString(2);
                    if (name == null || DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) continue;
                    children.put(name, DocumentsContract.buildDocumentUriUsingTree(treeUri, docId));
                }
            }
        } catch (Exception ignored) {
        }
        return children;
    }

    /** Name -> document id of the children of a directory (files and folders). */
    private Map<String, String> listChildIds(ContentResolver cr, Uri treeUri, String parentDocId) {
        Map<String, String> out = new HashMap<>();
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId);
        try (Cursor c = cr.query(childrenUri, new String[] {
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME }, null, null, null)) {
            if (c != null) {
                while (c.moveToNext()) {
                    String name = c.getString(1);
                    if (name != null) out.put(name, c.getString(0));
                }
            }
        }
        return out;
    }

    /** Document id of the "photos" folder inside the backup folder, created if needed. */
    private String photosDirId(ContentResolver cr, Uri treeUri, boolean create) throws Exception {
        String rootId = DocumentsContract.getTreeDocumentId(treeUri);
        String existing = listChildIds(cr, treeUri, rootId).get(PHOTOS_DIR);
        if (existing != null || !create) return existing;
        Uri rootDoc = DocumentsContract.buildDocumentUriUsingTree(treeUri, rootId);
        Uri created = DocumentsContract.createDocument(cr, rootDoc, DocumentsContract.Document.MIME_TYPE_DIR, PHOTOS_DIR);
        if (created == null) throw new Exception("Could not create photos folder");
        return DocumentsContract.getDocumentId(created);
    }

    private String mimeForImage(String name) {
        String lower = name.toLowerCase();
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".gif")) return "image/gif";
        return "image/jpeg";
    }

    private Uri treeFromCallOrPrefs(PluginCall call) {
        String raw = call.getString("uri", "");
        if (raw != null && !raw.isEmpty()) return Uri.parse(raw);
        return getPersistedTreeUri(getContext());
    }

    /**
     * Writes photos into photos/ in the backup folder. photosJson: {"name.jpg": "<base64>"}.
     * Never opens a picker: resolves {needsFolder: true} when there is no usable folder.
     */
    @PluginMethod
    public void writeBackupPhotos(PluginCall call) {
        Context ctx = getContext();
        Uri treeUri = getPersistedTreeUri(ctx);
        JSObject ret = new JSObject();
        if (treeUri == null) {
            ret.put("needsFolder", true);
            ret.put("written", 0);
            call.resolve(ret);
            return;
        }
        try {
            ContentResolver cr = ctx.getContentResolver();
            JSONObject photos = new JSONObject(call.getString("photosJson", "{}"));
            String dirId = photosDirId(cr, treeUri, true);
            Map<String, String> existing = listChildIds(cr, treeUri, dirId);
            Uri dirDoc = DocumentsContract.buildDocumentUriUsingTree(treeUri, dirId);
            int written = 0;
            Iterator<String> names = photos.keys();
            while (names.hasNext()) {
                String name = names.next();
                byte[] bytes = Base64.decode(photos.optString(name, ""), Base64.DEFAULT);
                String docId = existing.get(name);
                Uri fileUri = docId != null
                        ? DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
                        : DocumentsContract.createDocument(cr, dirDoc, mimeForImage(name), name);
                if (fileUri == null) continue;
                try (OutputStream os = cr.openOutputStream(fileUri, "wt")) {
                    if (os == null) continue;
                    os.write(bytes);
                    os.flush();
                    written++;
                }
            }
            ret.put("written", written);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Photo backup failed: " + e.getMessage());
        }
    }

    /** Reads photos/<name> from a backup folder as base64. Resolves {found: false} if missing. */
    @PluginMethod
    public void readBackupPhoto(PluginCall call) {
        String name = call.getString("name", "");
        JSObject ret = new JSObject();
        ret.put("found", false);
        Uri treeUri = treeFromCallOrPrefs(call);
        if (treeUri == null || name == null || name.isEmpty() || name.contains("/")) {
            call.resolve(ret);
            return;
        }
        try {
            ContentResolver cr = getContext().getContentResolver();
            String dirId = photosDirId(cr, treeUri, false);
            String docId = dirId == null ? null : listChildIds(cr, treeUri, dirId).get(name);
            if (docId == null) {
                call.resolve(ret);
                return;
            }
            Uri fileUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            try (InputStream is = cr.openInputStream(fileUri)) {
                if (is == null) {
                    call.resolve(ret);
                    return;
                }
                byte[] chunk = new byte[16384];
                int n;
                while ((n = is.read(chunk)) > 0) buf.write(chunk, 0, n);
            }
            ret.put("found", true);
            ret.put("mime", mimeForImage(name));
            ret.put("base64", Base64.encodeToString(buf.toByteArray(), Base64.NO_WRAP));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Could not read photo: " + e.getMessage());
        }
    }

    private String readTextFromUri(ContentResolver cr, Uri uri) {
        StringBuilder sb = new StringBuilder();
        try (InputStream is = cr.openInputStream(uri)) {
            if (is == null) return "";
            try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                String line;
                boolean first = true;
                while ((line = br.readLine()) != null) {
                    if (!first) sb.append('\n');
                    sb.append(line);
                    first = false;
                }
            }
        } catch (Exception ignored) {
        }
        return sb.toString();
    }

    private int writeAllFilesToTree(Context ctx, Uri treeUri, String filesJson) throws Exception {
        ContentResolver cr = ctx.getContentResolver();
        JSONObject filesObj = new JSONObject(filesJson);
        Map<String, Uri> existing = listChildren(cr, treeUri);
        String treeDocId = DocumentsContract.getTreeDocumentId(treeUri);
        Uri parentDocUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, treeDocId);

        int written = 0;
        Iterator<String> keys = filesObj.keys();
        while (keys.hasNext()) {
            String filename = keys.next();
            String content = filesObj.optString(filename, "");
            Uri fileUri = existing.get(filename);
            if (fileUri == null) {
                fileUri = DocumentsContract.createDocument(cr, parentDocUri, mimeForFilename(filename), filename);
            }
            if (fileUri == null) continue;
            try (OutputStream os = cr.openOutputStream(fileUri, "wt")) {
                if (os != null) {
                    os.write(content.getBytes(StandardCharsets.UTF_8));
                    os.flush();
                    written++;
                }
            }
        }
        return written;
    }

    // ---- The copy in Google's own backup ----
    // One file that Android puts in the person's Google backup, about once a day
    // (res/xml/data_extraction_rules.xml), and puts back when Alden is installed again.
    static final String GOOGLE_DIR = "google-backup";
    static final int GOOGLE_LIMIT = 20 * 1024 * 1024; // Google takes 25 MB per app, or nothing

    private static android.util.AtomicFile googleFile(Context ctx) {
        java.io.File dir = new java.io.File(ctx.getFilesDir(), GOOGLE_DIR);
        dir.mkdirs();
        return new android.util.AtomicFile(new java.io.File(dir, "alden.json"));
    }

    /** {json}. An empty object replaces the copy when it is turned off, so Google's is replaced too. */
    @PluginMethod
    public void writeGoogleBackup(PluginCall call) {
        byte[] data = call.getString("json", "{}").getBytes(StandardCharsets.UTF_8);
        if (data.length > GOOGLE_LIMIT) {
            call.reject("too big");
            return;
        }
        android.util.AtomicFile f = googleFile(getContext());
        java.io.FileOutputStream os = null;
        try {
            os = f.startWrite();
            os.write(data);
            f.finishWrite(os);
            call.resolve();
        } catch (java.io.IOException e) {
            if (os != null) f.failWrite(os);
            call.reject("Copy for Google failed: " + e.getMessage());
        }
    }

    /** {supported, screenLock, json}: json is "" when there is no copy. */
    @PluginMethod
    public void readGoogleBackup(PluginCall call) {
        JSObject ret = new JSObject();
        boolean supported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P;
        ret.put("supported", supported);
        android.app.KeyguardManager lock = (android.app.KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE);
        ret.put("screenLock", supported && lock.isDeviceSecure());
        String json = "";
        try {
            json = new String(googleFile(getContext()).readFully(), StandardCharsets.UTF_8);
        } catch (java.io.FileNotFoundException none) {
            // no copy yet
        } catch (java.io.IOException e) {
            call.reject("Google's copy could not be read: " + e.getMessage());
            return;
        }
        ret.put("json", json);
        call.resolve(ret);
    }

    @PluginMethod
    public void getBackupFolder(PluginCall call) {
        Context ctx = getContext();
        Uri treeUri = getPersistedTreeUri(ctx);
        JSObject ret = new JSObject();
        if (treeUri != null) {
            ret.put("uri", treeUri.toString());
            ret.put("name", getFolderDisplayName(ctx, treeUri));
        } else {
            ret.put("uri", "");
            ret.put("name", "");
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void pickBackupFolder(PluginCall call) {
        try {
            startActivityForResult(call, buildFolderPickerIntent(true), "handlePickBackupFolderResult");
        } catch (Exception e) {
            call.reject("Could not open folder picker: " + e.getMessage());
        }
    }

    @ActivityCallback
    private void handlePickBackupFolderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            ret.put("uri", "");
            ret.put("name", "");
            call.resolve(ret);
            return;
        }
        Context ctx = getContext();
        persistTreePermission(ctx, result.getData());
        Uri treeUri = result.getData().getData();
        JSObject ret = new JSObject();
        ret.put("uri", treeUri.toString());
        ret.put("name", getFolderDisplayName(ctx, treeUri));
        call.resolve(ret);
    }

    @PluginMethod
    public void writeBackupFiles(PluginCall call) {
        String filesJson = call.getString("filesJson", "{}");
        boolean forcePick = call.getBoolean("forcePick", false);
        // silent: automatic backups never open a picker; they report needsFolder instead.
        boolean silent = call.getBoolean("silent", false);
        Context ctx = getContext();
        Uri treeUri = forcePick ? null : getPersistedTreeUri(ctx);
        if (treeUri == null && silent) {
            JSObject ret = new JSObject();
            ret.put("needsFolder", true);
            ret.put("written", 0);
            call.resolve(ret);
            return;
        }
        if (treeUri == null) {
            pendingFilesJson = filesJson;
            try {
                startActivityForResult(call, buildFolderPickerIntent(true), "handleWriteBackupFolderResult");
            } catch (Exception e) {
                pendingFilesJson = null;
                call.reject("Could not open folder picker: " + e.getMessage());
            }
            return;
        }
        try {
            int written = writeAllFilesToTree(ctx, treeUri, filesJson);
            JSObject ret = new JSObject();
            ret.put("written", written);
            ret.put("folderName", getFolderDisplayName(ctx, treeUri));
            call.resolve(ret);
        } catch (Exception e) {
            if (silent) {
                call.reject("Backup write failed: " + e.getMessage());
                return;
            }
            // Permission may have been revoked — re-prompt user cleanly
            pendingFilesJson = filesJson;
            try {
                startActivityForResult(call, buildFolderPickerIntent(true), "handleWriteBackupFolderResult");
            } catch (Exception ex) {
                pendingFilesJson = null;
                call.reject("Backup write failed: " + e.getMessage());
            }
        }
    }

    @ActivityCallback
    private void handleWriteBackupFolderResult(PluginCall call, ActivityResult result) {
        String filesJson = pendingFilesJson != null ? pendingFilesJson : "{}";
        pendingFilesJson = null;
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            ret.put("written", 0);
            call.resolve(ret);
            return;
        }
        Context ctx = getContext();
        persistTreePermission(ctx, result.getData());
        Uri treeUri = result.getData().getData();
        try {
            int written = writeAllFilesToTree(ctx, treeUri, filesJson);
            if (written <= 0) {
                call.reject("No backup files were written — check folder permissions");
                return;
            }
            JSObject ret = new JSObject();
            ret.put("written", written);
            ret.put("folderName", getFolderDisplayName(ctx, treeUri));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Backup write failed: " + e.getMessage());
        }
    }

    private JSObject readBackupFromTree(Context ctx, Uri treeUri) {
        ContentResolver cr = ctx.getContentResolver();
        Map<String, Uri> children = listChildren(cr, treeUri);
        String jsonText = "";
        Uri jsonUri = children.get("_alden_backup.json");
        if (jsonUri == null) jsonUri = children.get("_quicklog_backup.json");
        if (jsonUri == null) {
            for (Map.Entry<String, Uri> entry : children.entrySet()) {
                String lower = entry.getKey() != null ? entry.getKey().toLowerCase() : "";
                if (lower.endsWith(".json") && (lower.startsWith("_alden_backup") || lower.startsWith("alden-export"))) {
                    jsonUri = entry.getValue();
                    break;
                }
            }
        }
        if (jsonUri != null) {
            jsonText = readTextFromUri(cr, jsonUri);
        }
        JSONObject mdFiles = new JSONObject();
        for (Map.Entry<String, Uri> entry : children.entrySet()) {
            String name = entry.getKey();
            if (name != null && name.toLowerCase().endsWith(".md")) {
                try {
                    mdFiles.put(name, readTextFromUri(cr, entry.getValue()));
                } catch (Exception ignored) {
                }
            }
        }
        JSObject ret = new JSObject();
        ret.put("jsonText", jsonText);
        ret.put("mdFilesJson", mdFiles.toString());
        ret.put("folderName", getFolderDisplayName(ctx, treeUri));
        ret.put("uri", treeUri.toString());
        return ret;
    }

    @PluginMethod
    public void readBackupFolder(PluginCall call) {
        boolean forcePick = call.getBoolean("forcePick", true);
        Context ctx = getContext();
        Uri treeUri = forcePick ? null : getPersistedTreeUri(ctx);
        if (treeUri == null) {
            try {
                startActivityForResult(call, buildFolderPickerIntent(true), "handleReadBackupFolderResult");
            } catch (Exception e) {
                call.reject("Could not open folder picker: " + e.getMessage());
            }
            return;
        }
        call.resolve(readBackupFromTree(ctx, treeUri));
    }

    @ActivityCallback
    private void handleReadBackupFolderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            ret.put("jsonText", "");
            ret.put("mdFilesJson", "{}");
            call.resolve(ret);
            return;
        }
        Context ctx = getContext();
        Intent data = result.getData();
        // Only persist the folder URI if write permission is granted so Restore never downgrades Backup's writable folder
        if ((data.getFlags() & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) != 0) {
            persistTreePermission(ctx, data);
        }
        Uri treeUri = data.getData();
        call.resolve(readBackupFromTree(ctx, treeUri));
    }

    @PluginMethod
    public void saveFileAs(PluginCall call) {
        String filename = call.getString("filename", "alden-export.txt");
        String mimeType = call.getString("mimeType", mimeForFilename(filename));
        String content = call.getString("content", "");
        pendingSaveFilename = filename;
        pendingSaveContent = content;

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeType);
        intent.putExtra(Intent.EXTRA_TITLE, filename);
        try {
            startActivityForResult(call, intent, "handleSaveFileAsResult");
        } catch (Exception e) {
            pendingSaveFilename = null;
            pendingSaveContent = null;
            call.reject("Could not open Save As picker: " + e.getMessage());
        }
    }

    @ActivityCallback
    private void handleSaveFileAsResult(PluginCall call, ActivityResult result) {
        String filename = pendingSaveFilename != null ? pendingSaveFilename : "alden-export.txt";
        String content = pendingSaveContent != null ? pendingSaveContent : "";
        pendingSaveFilename = null;
        pendingSaveContent = null;
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject ret = new JSObject();
            ret.put("saved", false);
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }
        Uri uri = result.getData().getData();
        try (OutputStream os = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            if (os != null) {
                os.write(content.getBytes(StandardCharsets.UTF_8));
                os.flush();
            }
            JSObject ret = new JSObject();
            ret.put("saved", true);
            ret.put("filename", filename);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to save file: " + e.getMessage());
        }
    }
}
