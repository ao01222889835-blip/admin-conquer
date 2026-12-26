package com.adminconquer.app.ui.navigation

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.navigation
import androidx.navigation.compose.rememberNavController
import com.adminconquer.app.ui.admin.AdminConquerDashboardScreen
import com.adminconquer.app.ui.admin.AdminConquerLoginScreen
import com.adminconquer.app.ui.admin.AdminConquerViewModel
import com.adminconquer.app.ui.theme.AdminConquerTheme
import com.adminconquer.app.ui.theme.UserAppTheme
import com.adminconquer.app.ui.user.UserAuthViewModel
import com.adminconquer.app.ui.user.UserHomeScreen
import com.adminconquer.app.ui.user.UserLoginScreen
import com.adminconquer.app.ui.user.UserRegisterScreen

object AppRoutes {
    const val USER_GRAPH = "user_graph"
    const val USER_LOGIN = "user/login"
    const val USER_REGISTER = "user/register"
    const val USER_HOME = "user/home"

    const val ADMIN_GRAPH = "admin_conquer_graph"
    const val ADMIN_LOGIN = "admin-conquer/login"
    const val ADMIN_DASHBOARD = "admin-conquer/dashboard"
}

@Composable
fun AppNavHost(
    userViewModel: UserAuthViewModel = viewModel(),
    adminViewModel: AdminConquerViewModel = viewModel()
) {
    val navController = rememberNavController()
    val userState by userViewModel.uiState.collectAsState()
    val adminState by adminViewModel.uiState.collectAsState()

    NavHost(
        navController = navController,
        startDestination = AppRoutes.USER_GRAPH
    ) {
        // Normal user authentication & account graph (open FREE self-registration).
        navigation(
            startDestination = AppRoutes.USER_LOGIN,
            route = AppRoutes.USER_GRAPH
        ) {
            composable(AppRoutes.USER_LOGIN) {
                LaunchedEffect(userState.user) {
                    if (userState.user != null) {
                        navController.navigate(AppRoutes.USER_HOME) {
                            popUpTo(AppRoutes.USER_LOGIN) { inclusive = true }
                        }
                    }
                }
                UserAppTheme {
                    UserLoginScreen(
                        uiState = userState,
                        onLogin = { identifier, password ->
                            userViewModel.login(identifier, password) {
                                navController.navigate(AppRoutes.USER_HOME) {
                                    popUpTo(AppRoutes.USER_LOGIN) { inclusive = true }
                                }
                            }
                        },
                        onNavigateToRegister = {
                            userViewModel.clearMessages()
                            navController.navigate(AppRoutes.USER_REGISTER)
                        },
                        onOpenAdminConquer = {
                            adminViewModel.clearMessages()
                            navController.navigate(AppRoutes.ADMIN_GRAPH)
                        }
                    )
                }
            }

            composable(AppRoutes.USER_REGISTER) {
                UserAppTheme {
                    UserRegisterScreen(
                        uiState = userState,
                        onRegister = { username, email, password ->
                            userViewModel.register(username, email, password) {
                                navController.navigate(AppRoutes.USER_HOME) {
                                    popUpTo(AppRoutes.USER_LOGIN) { inclusive = true }
                                }
                            }
                        },
                        onNavigateBack = {
                            userViewModel.clearMessages()
                            navController.popBackStack()
                        }
                    )
                }
            }

            composable(AppRoutes.USER_HOME) {
                UserAppTheme {
                    UserHomeScreen(
                        uiState = userState,
                        onLogout = {
                            userViewModel.logout {
                                navController.navigate(AppRoutes.USER_LOGIN) {
                                    popUpTo(AppRoutes.USER_GRAPH) { inclusive = true }
                                }
                            }
                        }
                    )
                }
            }
        }

        // Completely separate Admin Conquer navigation graph (password-only, no activation code).
        navigation(
            startDestination = AppRoutes.ADMIN_LOGIN,
            route = AppRoutes.ADMIN_GRAPH
        ) {
            composable(AppRoutes.ADMIN_LOGIN) {
                LaunchedEffect(adminState.isAuthenticated) {
                    if (adminState.isAuthenticated) {
                        navController.navigate(AppRoutes.ADMIN_DASHBOARD) {
                            popUpTo(AppRoutes.ADMIN_LOGIN) { inclusive = true }
                        }
                    }
                }
                AdminConquerTheme {
                    AdminConquerLoginScreen(
                        uiState = adminState,
                        onLogin = { password ->
                            adminViewModel.loginWithPassword(password) {
                                navController.navigate(AppRoutes.ADMIN_DASHBOARD) {
                                    popUpTo(AppRoutes.ADMIN_LOGIN) { inclusive = true }
                                }
                            }
                        },
                        onBackToUserApp = {
                            adminViewModel.clearMessages()
                            navController.popBackStack(AppRoutes.USER_GRAPH, inclusive = false)
                        }
                    )
                }
            }

            composable(AppRoutes.ADMIN_DASHBOARD) {
                AdminConquerTheme {
                    AdminConquerDashboardScreen(
                        uiState = adminState,
                        onRefresh = { adminViewModel.refreshUsers() },
                        onUpdatePassword = { current, next ->
                            adminViewModel.updateAdminPassword(current, next)
                        },
                        onLogout = {
                            adminViewModel.logout {
                                navController.navigate(AppRoutes.ADMIN_LOGIN) {
                                    popUpTo(AppRoutes.ADMIN_GRAPH) { inclusive = true }
                                }
                            }
                        }
                    )
                }
            }
        }
    }
}
