package com.adminconquer.app.ui.user

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.adminconquer.app.data.ApiClient
import com.adminconquer.app.data.UserLoginRequest
import com.adminconquer.app.data.UserProfile
import com.adminconquer.app.data.UserRegisterRequest
import com.adminconquer.app.data.UserSessionStore
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class UserAuthUiState(
    val isLoading: Boolean = false,
    val user: UserProfile? = null,
    val error: String? = null,
    val notice: String? = null
)

class UserAuthViewModel(application: Application) : AndroidViewModel(application) {
    private val sessionStore = UserSessionStore(application)
    private val api = ApiClient.userApi

    private val _uiState = MutableStateFlow(UserAuthUiState())
    val uiState: StateFlow<UserAuthUiState> = _uiState.asStateFlow()

    init {
        restoreSession()
    }

    private fun restoreSession() {
        val token = sessionStore.token ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            try {
                val res = api.me("Bearer $token")
                _uiState.update { it.copy(isLoading = false, user = res.user) }
            } catch (_: Exception) {
                sessionStore.clear()
                _uiState.update { it.copy(isLoading = false, user = null) }
            }
        }
    }

    fun login(identifier: String, password: String, onSuccess: () -> Unit) {
        val trimmed = identifier.trim()
        if (trimmed.isEmpty() || password.isEmpty()) {
            _uiState.update { it.copy(error = "Enter your username or email and password.") }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null, notice = null) }
            try {
                val res = api.login(UserLoginRequest(identifier = trimmed, password = password))
                sessionStore.token = res.token
                _uiState.update { it.copy(isLoading = false, user = res.user, error = null) }
                onSuccess()
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        error = ApiClient.extractErrorMessage(e, "Unable to sign in.")
                    )
                }
            }
        }
    }

    fun register(username: String, email: String, password: String, onSuccess: () -> Unit) {
        val cleanUser = username.trim()
        val cleanEmail = email.trim().lowercase()
        if (cleanUser.length < 3) {
            _uiState.update { it.copy(error = "Username must be at least 3 characters.") }
            return
        }
        if (!cleanEmail.contains("@") || !cleanEmail.contains(".")) {
            _uiState.update { it.copy(error = "Enter a valid email address.") }
            return
        }
        if (password.length < 6) {
            _uiState.update { it.copy(error = "Password must be at least 6 characters.") }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null, notice = null) }
            try {
                val res = api.register(
                    UserRegisterRequest(
                        username = cleanUser,
                        email = cleanEmail,
                        password = password
                    )
                )
                sessionStore.token = res.token
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        user = res.user,
                        notice = res.message ?: "Welcome! Your FREE account is active immediately."
                    )
                }
                onSuccess()
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        error = ApiClient.extractErrorMessage(e, "Unable to create account.")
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
                    // Always clear local session even if server is temporarily unreachable.
                }
            }
            sessionStore.clear()
            _uiState.update { UserAuthUiState() }
            onDone()
        }
    }

    fun clearMessages() {
        _uiState.update { it.copy(error = null, notice = null) }
    }
}
