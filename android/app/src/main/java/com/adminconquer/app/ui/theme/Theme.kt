package com.adminconquer.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val UserPrimary = Color(0xFF0F766E)
val UserSecondary = Color(0xFF0369A1)
val UserBackground = Color(0xFFF6F9FC)
val UserSurface = Color(0xFFFFFFFF)

val AdminPrimary = Color(0xFF818CF8)
val AdminSecondary = Color(0xFFF59E0B)
val AdminBackground = Color(0xFF0F172A)
val AdminSurface = Color(0xFF1E293B)

private val UserColorScheme = lightColorScheme(
    primary = UserPrimary,
    onPrimary = Color.White,
    secondary = UserSecondary,
    onSecondary = Color.White,
    background = UserBackground,
    onBackground = Color(0xFF0F172A),
    surface = UserSurface,
    onSurface = Color(0xFF0F172A),
    error = Color(0xFFDC2626),
    onError = Color.White
)

private val AdminColorScheme = darkColorScheme(
    primary = AdminPrimary,
    onPrimary = Color(0xFF0F172A),
    secondary = AdminSecondary,
    onSecondary = Color(0xFF0F172A),
    background = AdminBackground,
    onBackground = Color(0xFFF8FAFC),
    surface = AdminSurface,
    onSurface = Color(0xFFF1F5F9),
    surfaceVariant = Color(0xFF334155),
    onSurfaceVariant = Color(0xFFCBD5E1),
    error = Color(0xFFF87171),
    onError = Color(0xFF450A0A)
)

@Composable
fun UserAppTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = UserColorScheme,
        typography = Typography(),
        content = content
    )
}

@Composable
fun AdminConquerTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = AdminColorScheme,
        typography = Typography(),
        content = content
    )
}
