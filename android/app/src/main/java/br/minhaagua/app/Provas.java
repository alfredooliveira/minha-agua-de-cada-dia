package br.minhaagua.app;

import android.content.ContentValues;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.webkit.MimeTypeMap;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Set;

/**
 * Fotos e vídeos anexados aos registros como prova. Ficam na pasta interna do app
 * (files/provas), entram na cópia de segurança (.zip) e somem junto com o registro.
 */
public final class Provas {

    static final String PASTA = "provas";
    /** Vídeos maiores que isto não são aceitos (para não lotar o celular nem a cópia). */
    static final long VIDEO_MAXIMO = 150L * 1024 * 1024;
    /** Lado maior das fotos guardadas, em pixels. */
    static final int FOTO_LADO = 1600;
    /** Duração máxima pedida à câmera ao gravar vídeo, em segundos. */
    static final int VIDEO_SEGUNDOS = 30;

    private Provas() { }

    static File pasta(Context c) {
        File p = new File(c.getFilesDir(), PASTA);
        if (!p.isDirectory()) p.mkdirs();
        return p;
    }

    static boolean nomeValido(String nome) {
        return nome != null && nome.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,80}") && !nome.contains("..");
    }

    static File arquivo(Context c, String nome) {
        if (!nomeValido(nome)) throw new IllegalArgumentException("Nome de arquivo inválido.");
        return new File(pasta(c), nome);
    }

    static void apagarArquivo(Context c, String nome) {
        try { arquivo(c, nome).delete(); } catch (Exception e) { }
    }

    static String tipoMime(String nome) {
        int p = nome.lastIndexOf('.');
        String ext = p < 0 ? "" : nome.substring(p + 1).toLowerCase(java.util.Locale.US);
        if (ext.equals("json")) return "application/json";
        if (ext.equals("zip")) return "application/zip";
        String m = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        return m == null ? "application/octet-stream" : m;
    }

    /** Arquivo temporário onde a câmera grava (o nome começa com "tmp-"). */
    static File novoTemporario(Context c, String tipo) {
        return new File(pasta(c), "tmp-" + System.currentTimeMillis() + ("video".equals(tipo) ? ".mp4" : ".jpg"));
    }

    /** Nome definitivo: f123.jpg para foto, v123.mp4 para vídeo. */
    static String novoNome(String tipo, String extensao) {
        return ("video".equals(tipo) ? "v" : "f") + System.currentTimeMillis() + "." + extensao;
    }

    /**
     * Reduz a foto (lado maior 1600 px), corrige o giro (EXIF) e grava em JPEG.
     * Devolve o nome do arquivo final.
     */
    static String guardarFoto(Context c, File origem) throws Exception {
        BitmapFactory.Options limites = new BitmapFactory.Options();
        limites.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(origem.getAbsolutePath(), limites);
        if (limites.outWidth <= 0 || limites.outHeight <= 0) throw new Exception("Não consegui ler a foto.");

        int amostra = 1;
        while (Math.max(limites.outWidth, limites.outHeight) / (amostra * 2) >= FOTO_LADO) amostra *= 2;
        BitmapFactory.Options op = new BitmapFactory.Options();
        op.inSampleSize = amostra;
        Bitmap b = BitmapFactory.decodeFile(origem.getAbsolutePath(), op);
        if (b == null) throw new Exception("Não consegui ler a foto.");

        Matrix m = new Matrix();
        int maior = Math.max(b.getWidth(), b.getHeight());
        if (maior > FOTO_LADO) {
            float f = FOTO_LADO / (float) maior;
            m.postScale(f, f);
        }
        try {
            int o = new ExifInterface(origem.getAbsolutePath()).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
            if (o == ExifInterface.ORIENTATION_ROTATE_90) m.postRotate(90);
            else if (o == ExifInterface.ORIENTATION_ROTATE_180) m.postRotate(180);
            else if (o == ExifInterface.ORIENTATION_ROTATE_270) m.postRotate(270);
        } catch (Exception e) { /* sem EXIF: fica como está */ }

        Bitmap pronta = m.isIdentity() ? b : Bitmap.createBitmap(b, 0, 0, b.getWidth(), b.getHeight(), m, true);
        String nome = novoNome("foto", "jpg");
        File destino = arquivo(c, nome);
        try (OutputStream out = new FileOutputStream(destino)) {
            if (!pronta.compress(Bitmap.CompressFormat.JPEG, 82, out)) throw new Exception("Não consegui guardar a foto.");
        } finally {
            if (pronta != b) pronta.recycle();
            b.recycle();
        }
        return nome;
    }

    /** Copia um conteúdo (galeria ou câmera) para um arquivo, com limite de tamanho. */
    static void copiar(InputStream in, File destino, long limite) throws Exception {
        long total = 0;
        try (OutputStream out = new FileOutputStream(destino)) {
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > limite) throw new Exception("O vídeo é grande demais (máximo " + (limite / (1024 * 1024)) + " MB). Grave um mais curto.");
                out.write(buf, 0, n);
            }
        } catch (Exception e) {
            destino.delete();
            throw e;
        }
        if (total == 0) {
            destino.delete();
            throw new Exception("O arquivo veio vazio.");
        }
    }

    /** Extensão de vídeo a partir do tipo (video/mp4 → mp4); mp4 se não souber. */
    static String extensaoVideo(String mime) {
        String e = mime == null ? null : MimeTypeMap.getSingleton().getExtensionFromMimeType(mime);
        return e == null || !e.matches("[a-z0-9]{2,5}") ? "mp4" : e;
    }

    /** Quantos arquivos de prova e quantos bytes ocupam. */
    static long[] uso(Context c) {
        long n = 0, bytes = 0;
        File[] fs = pasta(c).listFiles();
        if (fs != null) for (File f : fs) {
            if (f.getName().startsWith("tmp-")) continue;
            n++;
            bytes += f.length();
        }
        return new long[]{n, bytes};
    }

    /**
     * Apaga temporários e arquivos que nenhum registro usa (prova tirada e depois descartada),
     * desde que tenham mais de um dia.
     */
    static void limpar(Context c) {
        try {
            Set<String> emUso = Banco.de(c).provasEmUso();
            long limite = System.currentTimeMillis() - 24L * 60 * 60 * 1000;
            File[] fs = pasta(c).listFiles();
            if (fs == null) return;
            for (File f : fs) {
                if (f.lastModified() > limite) continue;
                if (f.getName().startsWith("tmp-") || !emUso.contains(f.getName())) f.delete();
            }
        } catch (Exception e) { }
    }

    /** Depois de restaurar uma cópia sem fotos (formato antigo .json), tira as referências a arquivos que não existem. */
    static void esquecerAusentes(Context c) {
        Banco b = Banco.de(c);
        for (String nome : b.provasEmUso()) {
            boolean existe;
            try { existe = arquivo(c, nome).isFile(); } catch (Exception e) { existe = false; }
            if (existe) continue;
            ContentValues v = new ContentValues();
            v.put("prova", "");
            v.put("prova_tipo", "");
            v.put("prova_origem", "");
            b.getWritableDatabase().update("registros", v, "prova=?", new String[]{nome});
            b.getWritableDatabase().update("crises", v, "prova=?", new String[]{nome});
        }
    }
}
