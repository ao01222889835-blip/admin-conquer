package com.adminconquer.app.data

import android.content.Context
import android.content.SharedPreferences

/**
 * Strictly separated session storage for normal users.
 * Never stores or shares tokens with Admin Conquer.
 */
class UserSessionStore(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("user_session_store", Context.MODE_PRIVATE)

    var token: String?
        get() = prefs.getString(KEY_TOKEN, null)
        set(value) {
            prefs.edit().apply {
                if (value.isNullOrBlank()) remove(KEY_TOKEN) else putString(KEY_TOKEN, value)
            }.apply()
        }

    fun clear() {
        prefs.edit().clear().apply()
    }

    private companion object {
        const val KEY_TOKEN = "user_auth_token"
    }
}

/**
 * Strictly separated session storage for Admin Conquer.
 * Never stores passwords, hashes, or normal user tokens.
 */
class AdminSessionStore(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("admin_conquer_session_store", Context.MODE_PRIVATE)

    var token: String?
        get() = prefs.getString(KEY_TOKEN, null)
        set(value) {
            prefs.edit().apply {
                if (value.isNullOrBlank()) remove(KEY_TOKEN) else putString(KEY_TOKEN, value)
            }.apply()
        }

    fun clear() {
        prefs.edit().clear().apply()
    }

    private companion object {
        const val KEY_TOKEN = "admin_conquer_token"
    }
}
