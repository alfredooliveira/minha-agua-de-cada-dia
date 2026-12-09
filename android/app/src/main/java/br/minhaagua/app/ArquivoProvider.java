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

/**
 * Entrega arquivos do app a outros apps, só com permissão dada caso a caso:
 *  - content://br.minhaagua.app.arquivos/copias/NOME  → cópia de segurança (leitura, para o Google Drive)
 *  - content://br.minhaagua.app.arquivos/provas/NOME  → foto/vídeo de prova (leitura, para ver no visualizador);
 *    a câmera pode escrever só nos temporários (nomes "tmp-…").
 */
public class ArquivoProvider extends ContentProvider {

    static final String AUTORIDADE = "br.minhaagua.app.arquivos";
    static final String PASTA = "copias";

    @Override
    public boolean onCreate() {
        return true;
    }

    static Uri uri(String pasta, String nome) {
        return new Uri.Builder().scheme("content").authority(AUTORIDADE).appendPath(pasta).appendPath(nome).build();
    }

    private File arquivo(Uri uri, boolean escrita) throws FileNotFoundException {
        List<String> partes = uri.getPathSegments();
        if (partes.size() != 2) throw new FileNotFoundException();
        String pasta = partes.get(0), nome = partes.get(1);
        if (!Provas.nomeValido(nome)) throw new FileNotFoundException();
        File base;
        if (PASTA.equals(pasta)) {
            if (escrita) throw new FileNotFoundException("Só leitura.");
            base = new File(getContext().getCacheDir(), PASTA);
        } else if (Provas.PASTA.equals(pasta)) {
            if (escrita && !nome.startsWith("tmp-")) throw new FileNotFoundException("Só leitura.");
            base = Provas.pasta(getContext());
        } else {
            throw new FileNotFoundException();
        }
        File f = new File(base, nome);
        if (!escrita && !f.isFile()) throw new FileNotFoundException();
        return f;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String modo) throws FileNotFoundException {
        boolean escrita = !"r".equals(modo);
        File f = arquivo(uri, escrita);
        return ParcelFileDescriptor.open(f, escrita ? ParcelFileDescriptor.parseMode(modo) : ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Cursor query(Uri uri, String[] projecao, String selecao, String[] args, String ordem) {
        File f;
        try { f = arquivo(uri, false); } catch (FileNotFoundException e) { return null; }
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
        String nome = uri.getLastPathSegment();
        return nome == null ? null : Provas.tipoMime(nome);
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
