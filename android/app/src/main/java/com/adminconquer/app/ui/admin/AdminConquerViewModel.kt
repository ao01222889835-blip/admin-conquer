package com.adminconquer.app.ui.admin

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.adminconquer.app.data.AdminChangePasswordRequest
import com.adminconquer.app.data.AdminInfo
import com.adminconquer.app.data.AdminLoginRequest
import com.adminconquer.app.data.AdminSessionStore
import com.adminconquer.app.data.AdminUserStats
import com.adminconquer.app.data.ApiClient
import com.adminconquer.app.data.UserProfile
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AdminConquerUiState(
    val isLoading: Boolean = false,
    val isAuthenticated: Boolean = false,
    val adminInfo: AdminInfo? = null,
    val stats: AdminUserStats = AdminUserStats(0, 0, 0),
    val users: List<UserProfile> = emptyList(),
    val error: String? = null,
    val passwordMessage: String? = null,
    val passwordError: String? = null,
    val isUpdatingPassword: Boolean = false
)

class AdminConquerViewModel(application: Application) : AndroidViewModel(application) {
    private val sessionStore = AdminSessionStore(application)
    private val api = ApiClient.adminApi

    private val _uiState = MutableStateFlow(AdminConquerUiState())
    val uiState: StateFlow<AdminConquerUiState> = _uiState.asStateFlow()

    init {
        restoreSession()
    }

    private fun restoreSession() {
        val token = sessionStore.token ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            try {
                val me = api.me("Bearer $token")
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        isAuthenticated = true,
                        adminInfo = me.admin
                    )
                }
                refreshUsers()
            } catch (_: Exception) {
                sessionStore.clear()
                _uiState.update { it.copy(isLoading = false, isAuthenticated = false, adminInfo = null) }
            }
        }
    }

    // Direct password-only login for Admin Conquer.
    // No activation code, no username/email, no hardcoded fallback password in the APK.
    fun loginWithPassword(password: String, onSuccess: () -> Unit) {
        if (password.isEmpty()) {
            _uiState.update { it.copy(error = "Enter the administrator password.") }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null, passwordError = null, passwordMessage = null) }
            try {
                val res = api.login(AdminLoginRequest(password = password))
                sessionStore.token = res.token
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        isAuthenticated = true,
                        adminInfo = res.admin,
                        error = null
                    )
                }
                refreshUsers()
                onSuccess()
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        isAuthenticated = false,
                        error = ApiClient.extractErrorMessage(e, "Invalid administrator password.")
                    )
                }
            }
        }
    }

    fun refreshUsers(search: String? = null) {
        val token = sessionStore.token ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            try {
                val query = search?.trim()?.ifEmpty { null }
                val res = api.getUsers("Bearer $token", search = query)
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        stats = res.stats,
                        users = res.users
                    )
                }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        error = ApiClient.extractErrorMessage(e, "Failed to load users.")
                    )
                }
            }
        }
    }

    fun updateAdminPassword(currentPassword: String, newPassword: String) {
        val token = sessionStore.token ?: return
        if (currentPassword.isEmpty() || newPassword.length < 6) {
            _uiState.update {
                it.copy(
                    passwordError = "Enter your current password and a new password (min 6 characters).",
                    passwordMessage = null
                )
            }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isUpdatingPassword = true, passwordError = null, passwordMessage = null) }
            try {
                val res = api.changePassword(
                    bearer = "Bearer $token",
                    request = AdminChangePasswordRequest(
                        currentPassword = currentPassword,
                        newPassword = newPassword
                    )
                )
                sessionStore.token = res.token
                _uiState.update {
                    it.copy(
                        isUpdatingPassword = false,
                        passwordMessage = res.message,
                        passwordError = null,
                        adminInfo = it.adminInfo?.copy(passwordSource = res.passwordSource, envManaged = false)
                    )
                }
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isUpdatingPassword = false,
                        passwordError = ApiClient.extractErrorMessage(e, "Unable to update administrator password."),
                        passwordMessage = null
                    )
                }
            }
        }
    }

    fun logout(onDone: () -> Unit) {
        val token = sessionStore.token
        viewModelScope.launch {
            if (!token.isNullOrBlank()) {
                try {
                    api.logout("Bearer $token")
                } catch (_: Exception) {
                    // Always clear local session.
                }
            }
            sessionStore.clear()
            _uiState.update { AdminConquerUiState() }
            onDone()
        }
    }

    fun clearMessages() {
        _uiState.update { it.copy(error = null, passwordError = null, passwordMessage = null) }
    }
}
