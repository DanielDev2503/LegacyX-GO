package com.legacyx.go;

import android.app.Activity;
import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.games.PlayGames;
import com.google.android.gms.games.PlayGamesSdk;

@CapacitorPlugin(name = "PlayGames")
public class PlayGamesPlugin extends Plugin {
    private static final int RC_ACHIEVEMENT_UI = 9003;
    private static final int RC_LEADERBOARD_UI = 9004;

    @Override
    public void load() {
        try {
            PlayGamesSdk.initialize(getContext());
        } catch (Throwable ignored) {
            // Keep app running on devices without Google Play Services
        }
    }

    @PluginMethod
    public void isSignedIn(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            JSObject ret = new JSObject();
            ret.put("signedIn", false);
            call.resolve(ret);
            return;
        }
        try {
            PlayGames.getGamesSignInClient(activity)
                .isAuthenticated()
                .addOnCompleteListener(task -> {
                    boolean signedIn = task.isSuccessful()
                        && task.getResult() != null
                        && task.getResult().isAuthenticated();
                    JSObject ret = new JSObject();
                    ret.put("signedIn", signedIn);
                    call.resolve(ret);
                })
                .addOnFailureListener(err -> {
                    JSObject ret = new JSObject();
                    ret.put("signedIn", false);
                    call.resolve(ret);
                });
        } catch (Throwable ignored) {
            JSObject ret = new JSObject();
            ret.put("signedIn", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            JSObject ret = new JSObject();
            ret.put("signedIn", false);
            call.resolve(ret);
            return;
        }
        try {
            PlayGames.getGamesSignInClient(activity)
                .signIn()
                .addOnCompleteListener(task -> {
                    boolean signedIn = task.isSuccessful()
                        && task.getResult() != null
                        && task.getResult().isAuthenticated();
                    JSObject ret = new JSObject();
                    ret.put("signedIn", signedIn);
                    call.resolve(ret);
                })
                .addOnFailureListener(err -> {
                    JSObject ret = new JSObject();
                    ret.put("signedIn", false);
                    call.resolve(ret);
                });
        } catch (Throwable ignored) {
            JSObject ret = new JSObject();
            ret.put("signedIn", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void unlockAchievement(PluginCall call) {
        String id = call.getString("id", "");
        Activity activity = getActivity();
        if (activity == null || id == null || id.isEmpty()) {
            call.resolve();
            return;
        }
        try {
            PlayGames.getAchievementsClient(activity).unlock(id);
        } catch (Throwable ignored) {
            // Non-fatal on unsupported devices
        }
        call.resolve();
    }

    @PluginMethod
    public void incrementAchievement(PluginCall call) {
        String id = call.getString("id", "");
        int steps = Math.max(1, call.getInt("steps", 1));
        Activity activity = getActivity();
        if (activity == null || id == null || id.isEmpty()) {
            call.resolve();
            return;
        }
        try {
            PlayGames.getAchievementsClient(activity).increment(id, steps);
        } catch (Throwable ignored) {
            // Non-fatal on unsupported devices
        }
        call.resolve();
    }

    @PluginMethod
    public void submitScore(PluginCall call) {
        String leaderboardId = call.getString("leaderboardId", "");
        Long scoreVal = call.getLong("score");
        Activity activity = getActivity();
        if (activity == null || leaderboardId == null || leaderboardId.isEmpty() || scoreVal == null) {
            call.resolve();
            return;
        }
        try {
            PlayGames.getLeaderboardsClient(activity).submitScore(leaderboardId, scoreVal);
        } catch (Throwable ignored) {
            // Non-fatal on unsupported devices
        }
        call.resolve();
    }

    @PluginMethod
    public void showAchievements(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        try {
            PlayGames.getAchievementsClient(activity)
                .getAchievementsIntent()
                .addOnSuccessListener(intent -> {
                    launchPlayOverlay(activity, intent, RC_ACHIEVEMENT_UI);
                    call.resolve();
                })
                .addOnFailureListener(err -> call.resolve());
        } catch (Throwable ignored) {
            call.resolve();
        }
    }

    @PluginMethod
    public void showLeaderboards(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        try {
            PlayGames.getLeaderboardsClient(activity)
                .getAllLeaderboardsIntent()
                .addOnSuccessListener(intent -> {
                    launchPlayOverlay(activity, intent, RC_LEADERBOARD_UI);
                    call.resolve();
                })
                .addOnFailureListener(err -> call.resolve());
        } catch (Throwable ignored) {
            call.resolve();
        }
    }

    @SuppressWarnings("deprecation")
    private void launchPlayOverlay(Activity activity, Intent intent, int requestCode) {
        if (intent == null) return;
        activity.runOnUiThread(() -> {
            try {
                activity.startActivityForResult(intent, requestCode);
            } catch (Throwable ignored) {
                // Ignore if Play Games app is unavailable
            }
        });
    }
}
