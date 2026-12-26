package com.adminconquer.app.data

// --- Normal user DTOs (/api/auth/*) ---

data class UserRegisterRequest(
    val username: String,
    val email: String,
    val password: String
)

data class UserLoginRequest(
    val identifier: String,
    val password: String
)

data class UserProfile(
    val id: Int,
    val username: String,
    val email: String,
    val accountTier: String,
    val status: String,
    val createdAt: String,
    val updatedAt: String
)

data class UserAuthResponse(
    val message: String? = null,
    val user: UserProfile,
    val token: String,
    val expiresAt: Long
)

data class UserMeResponse(
    val user: UserProfile
)

// --- Admin Conquer DTOs (/api/admin/*) ---
// Separate from normal user accounts. Password-only login (NO activation code).

data class AdminLoginRequest(
    val password: String
)

data class AdminInfo(
    val role: String,
    val app: String,
    val passwordSource: String,
    val envManaged: Boolean,
    val expiresAt: Long? = null
)

data class AdminLoginResponse(
    val token: String,
    val expiresAt: Long,
    val admin: AdminInfo
)

data class AdminMeResponse(
    val admin: AdminInfo
)

data class AdminChangePasswordRequest(
    val currentPassword: String,
    val newPassword: String
)

data class AdminChangePasswordResponse(
    val message: String,
    val token: String,
    val expiresAt: Long,
    val passwordSource: String
)

data class AdminUserStats(
    val totalUsers: Int,
    val activeUsers: Int,
    val freeUsers: Int
)

data class AdminUsersResponse(
    val stats: AdminUserStats,
    val users: List<UserProfile>
)

data class ApiErrorResponse(
    val error: String? = null
)
