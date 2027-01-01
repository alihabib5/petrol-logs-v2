package app.vercel.safri;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Keeps one text encrypted on the phone. The key is made in the Android Keystore and never leaves it. */
final class SecretBox {

    private static final String STORE = "AndroidKeyStore", ALIAS = "safri-secrets", CIPHER = "AES/GCM/NoPadding", FIELD = "box";
    private static final int TAG_BITS = 128, IV_BYTES = 12;
    private final SharedPreferences prefs;

    SecretBox(Context context) {
        prefs = context.getSharedPreferences("safri_secrets", Context.MODE_PRIVATE);
    }

    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance(STORE);
        store.load(null);
        SecretKey saved = (SecretKey) store.getKey(ALIAS, null);
        if (saved != null) return saved;
        KeyGenerator maker = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        maker.init(
            new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        );
        return maker.generateKey();
    }

    /** The saved text, or "{}" when there is none. */
    String read() throws Exception {
        String saved = prefs.getString(FIELD, null);
        if (saved == null) return "{}";
        byte[] box = Base64.decode(saved, Base64.NO_WRAP);
        if (box.length <= IV_BYTES) throw new GeneralSecurityException("The saved text is damaged");
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(TAG_BITS, box, 0, IV_BYTES));
        return new String(cipher.doFinal(box, IV_BYTES, box.length - IV_BYTES), StandardCharsets.UTF_8);
    }

    void write(String text) throws Exception {
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.ENCRYPT_MODE, key());
        byte[] iv = cipher.getIV(), data = cipher.doFinal(text.getBytes(StandardCharsets.UTF_8));
        byte[] box = new byte[iv.length + data.length];
        System.arraycopy(iv, 0, box, 0, iv.length);
        System.arraycopy(data, 0, box, iv.length, data.length);
        if (!prefs.edit().putString(FIELD, Base64.encodeToString(box, Base64.NO_WRAP)).commit()) throw new GeneralSecurityException("The phone did not save it");
    }

    void clear() {
        prefs.edit().clear().apply();
    }
}
