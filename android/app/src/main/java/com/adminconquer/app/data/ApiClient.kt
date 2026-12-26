package com.adminconquer.app.data

import com.adminconquer.app.BuildConfig
import com.google.gson.Gson
import okhttp3.OkHttpClient
import retrofit2.HttpException
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Query
import java.io.IOException
import java.util.concurrent.TimeUnit

interface UserApiService {
    @POST("api/auth/register")
    suspend fun register(@Body request: UserRegisterRequest): UserAuthResponse

    @POST("api/auth/login")
    suspend fun login(@Body request: UserLoginRequest): UserAuthResponse

    @GET("api/auth/me")
    suspend fun me(@Header("Authorization") bearer: String): UserMeResponse

    @POST("api/auth/logout")
    suspend fun logout(@Header("Authorization") bearer: String): Map<String, String>
}

interface AdminApiService {
    @POST("api/admin/auth/login")
    suspend fun login(@Body request: AdminLoginRequest): AdminLoginResponse

    @GET("api/admin/auth/me")
    suspend fun me(@Header("Authorization") bearer: String): AdminMeResponse

    @POST("api/admin/auth/logout")
    suspend fun logout(@Header("Authorization") bearer: String): Map<String, String>

    @PUT("api/admin/auth/password")
    suspend fun changePassword(
        @Header("Authorization") bearer: String,
        @Body request: AdminChangePasswordRequest
    ): AdminChangePasswordResponse

    @GET("api/admin/users")
    suspend fun getUsers(
        @Header("Authorization") bearer: String,
        @Query("search") search: String? = null
    ): AdminUsersResponse
}

object ApiClient {
    private val gson = Gson()

    private val okHttpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .writeTimeout(20, TimeUnit.SECONDS)
        .build()

    private val retrofit: Retrofit = Retrofit.Builder()
        .baseUrl(BuildConfig.API_BASE_URL)
        .client(okHttpClient)
        .addConverterFactory(GsonConverterFactory.create(gson))
        .build()

    val userApi: UserApiService = retrofit.create(UserApiService::class.java)
    val adminApi: AdminApiService = retrofit.create(AdminApiService::class.java)

    fun extractErrorMessage(error: Throwable, fallback: String = "Request failed. Please try again."): String {
        return when (error) {
            is HttpException -> {
                val raw = error.response()?.errorBody()?.string()
                if (!raw.isNullOrBlank()) {
                    try {
                        gson.fromJson(raw, ApiErrorResponse::class.java)?.error ?: fallback
                    } catch (_: Exception) {
                        fallback
                    }
                } else {
                    fallback
                }
            }
            is IOException -> "Cannot reach backend server (${BuildConfig.API_BASE_URL}). Check network and server status."
            else -> error.message ?: fallback
        }
    }
}
