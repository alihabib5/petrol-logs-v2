package app.vercel.safri;

import android.accounts.Account;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Scope;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;

/** What Safri needs from the phone: Google sign-in, encrypted tokens, and "Save to" for a backup. The web side is mobile/src/native.js. */
@CapacitorPlugin(name = "Safri")
public class SafriPlugin extends Plugin {

    private SecretBox secrets;
    private PluginCall signIn;
    private ActivityResultLauncher<IntentSenderRequest> consent;

    @Override
    public void load() {
        secrets = new SecretBox(getContext());
        consent = bridge.registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), this::consentClosed);
    }

    // Encrypted tokens

    @PluginMethod
    public void loadSecrets(PluginCall call) {
        try {
            call.resolve(new JSObject().put("json", secrets.read()));
        } catch (Exception e) { // the key is gone, for example after a restore to another phone: start empty, the person signs in again
            Logger.error("Saved sign-in could not be read", e);
            secrets.clear();
            call.resolve(new JSObject().put("json", "{}"));
        }
    }

    @PluginMethod
    public void saveSecrets(PluginCall call) {
        String json = call.getString("json");
        if (json == null) {
            call.reject("json is missing");
            return;
        }
        try {
            secrets.write(json);
            call.resolve();
        } catch (Exception e) {
            call.reject("The sign-in could not be stored", e);
        }
    }

    // Google sign-in

    @PluginMethod
    public void googleToken(PluginCall call) {
        List<Scope> scopes = new ArrayList<>();
        try {
            for (Object s : call.getArray("scopes", new JSArray()).toList()) scopes.add(new Scope(String.valueOf(s)));
        } catch (JSONException e) {
            call.reject("scopes are not valid", e);
            return;
        }
        boolean silent = Boolean.TRUE.equals(call.getBoolean("silent", false));
        String account = call.getString("account");
        AuthorizationRequest.Builder request = AuthorizationRequest.builder().setRequestedScopes(scopes);
        if (account != null) request.setAccount(new Account(account, "com.google"));
        Identity.getAuthorizationClient(getActivity())
            .authorize(request.build())
            .addOnSuccessListener((result) -> {
                if (!result.hasResolution()) giveToken(call, result);
                else if (silent) call.reject("Needs a tap", "NEEDS_TAP");
                else if (signIn != null) call.reject("Google sign-in is already open", "BUSY");
                else {
                    signIn = call;
                    consent.launch(new IntentSenderRequest.Builder(result.getPendingIntent().getIntentSender()).build());
                }
            })
            .addOnFailureListener((e) -> refuse(call, e));
    }

    private void consentClosed(ActivityResult result) {
        PluginCall call = signIn;
        signIn = null;
        if (call == null) return; // Android closed the app while Google's screen was open
        if (result.getResultCode() != Activity.RESULT_OK) {
            call.reject("Closed", "CANCELLED");
            return;
        }
        try {
            giveToken(call, Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(result.getData()));
        } catch (ApiException e) {
            refuse(call, e);
        }
    }

    private void giveToken(PluginCall call, AuthorizationResult result) {
        if (result.getAccessToken() == null) call.reject("Google gave no token", "FAILED");
        else call.resolve(new JSObject().put("token", result.getAccessToken()));
    }

    private void refuse(PluginCall call, Exception e) {
        int status = e instanceof ApiException ? ((ApiException) e).getStatusCode() : CommonStatusCodes.ERROR;
        String code = switch (status) {
            case CommonStatusCodes.CANCELED -> "CANCELLED";
            case CommonStatusCodes.NETWORK_ERROR -> "OFFLINE";
            case CommonStatusCodes.DEVELOPER_ERROR, CommonStatusCodes.API_NOT_CONNECTED -> "NOT_SET_UP";
            default -> "FAILED";
        };
        call.reject("Google sign-in failed (" + status + ")", code, e);
    }

    /** Google Play services remembers tokens; one that was revoked must not be handed out again. */
    @PluginMethod
    public void googleForget(PluginCall call) {
        String token = call.getString("token");
        if (token == null) {
            call.reject("token is missing");
            return;
        }
        Identity.getAuthorizationClient(getActivity())
            .clearToken(ClearTokenRequest.builder().setToken(token).build())
            .addOnCompleteListener((done) -> call.resolve());
    }

    // "Save to"

    @PluginMethod
    public void saveDocument(PluginCall call) {
        Intent pick = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("mime", "application/octet-stream"))
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "safri"));
        startActivityForResult(call, pick, "documentPicked");
    }

    @ActivityCallback
    private void documentPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            out.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
            call.resolve(new JSObject().put("saved", true));
        } catch (Exception e) {
            call.reject("The file could not be saved. Try another place.", e);
        }
    }
}
