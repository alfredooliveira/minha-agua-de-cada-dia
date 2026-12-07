package br.minhaagua.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.util.ArrayList;
import java.util.List;

/** Entrega (só para leitura) o arquivo da cópia de segurança ao Google Drive. */
public class ArquivoProvider extends ContentProvider {

    static final String AUTORIDADE = "br.minhaagua.app.arquivos";
    static final String PASTA = "copias";

    @Override
    public boolean onCreate() {
        return true;
    }

    private File arquivo(Uri uri) throws FileNotFoundException {
        String nome = uri.getLastPathSegment();
        if (nome == null || nome.contains("/") || nome.contains("..")) throw new FileNotFoundException();
        File f = new File(new File(getContext().getCacheDir(), PASTA), nome);
        if (!f.isFile()) throw new FileNotFoundException();
        return f;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String modo) throws FileNotFoundException {
        if (!"r".equals(modo)) throw new FileNotFoundException("Só leitura.");
        return ParcelFileDescriptor.open(arquivo(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Cursor query(Uri uri, String[] projecao, String selecao, String[] args, String ordem) {
        File f;
        try { f = arquivo(uri); } catch (FileNotFoundException e) { return null; }
        if (projecao == null) projecao = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        List<String> cols = new ArrayList<>();
        List<Object> vals = new ArrayList<>();
        for (String p : projecao) {
            if (OpenableColumns.DISPLAY_NAME.equals(p)) { cols.add(p); vals.add(f.getName()); }
            else if (OpenableColumns.SIZE.equals(p)) { cols.add(p); vals.add(f.length()); }
        }
        MatrixCursor c = new MatrixCursor(cols.toArray(new String[0]), 1);
        c.addRow(vals.toArray());
        return c;
    }

    @Override
    public String getType(Uri uri) {
        return "application/json";
    }

    @Override
    public Uri insert(Uri uri, ContentValues v) {
        throw new UnsupportedOperationException();
    }

    @Override
    public int delete(Uri uri, String s, String[] a) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues v, String s, String[] a) {
        return 0;
    }
}
