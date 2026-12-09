import 'package:material_ui/material_ui.dart';

import 'app_colors.dart';

abstract final class AppTheme {
  static ThemeData get dark => _build(true);
  static ThemeData get light => _build(false);

  static ThemeData _build(bool dark) {
    final colors = dark
        ? const ColorScheme.dark(
            primary: AppColors.primary,
            onPrimary: Color(0xFF123F31),
            secondary: AppColors.secondary,
            secondaryContainer: Color(0xFF294637),
            onSecondaryContainer: Color(0xFFE5F4E7),
            surface: AppColors.darkSurface,
            onSurface: AppColors.darkText,
            onSurfaceVariant: AppColors.darkTextSecondary,
            surfaceContainerHighest: AppColors.darkElevated,
            outline: AppColors.darkBorder,
            outlineVariant: AppColors.darkBorder,
            error: AppColors.error,
            onError: AppColors.darkBackground,
          )
        : const ColorScheme.light(
            primary: AppColors.lightPrimary,
            onPrimary: Colors.white,
            secondary: Color(0xFF286A4E),
            secondaryContainer: Color(0xFFE4F0E3),
            onSecondaryContainer: Color(0xFF123F31),
            surface: AppColors.lightSurface,
            onSurface: AppColors.lightText,
            onSurfaceVariant: AppColors.lightTextSecondary,
            surfaceContainerHighest: Color(0xFFE4F0E3),
            outline: AppColors.lightBorder,
            outlineVariant: AppColors.lightBorder,
            error: Color(0xFFB91C1C),
          );
    final background = dark ? AppColors.darkBackground : AppColors.lightBackground;
    final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(14));
    final fieldBorder = OutlineInputBorder(
      borderRadius: BorderRadius.circular(14),
      borderSide: BorderSide.none,
    );
    return ThemeData(
      useMaterial3: true,
      brightness: dark ? Brightness.dark : Brightness.light,
      scaffoldBackgroundColor: background,
      colorScheme: colors,
      appBarTheme: AppBarTheme(
        backgroundColor: background,
        foregroundColor: colors.onSurface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        centerTitle: false,
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          minimumSize: const Size(0, 48),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
          shape: shape,
          textStyle: const TextStyle(fontWeight: FontWeight.w700),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(0, 48),
          shape: shape,
          side: BorderSide(color: colors.outline),
        ),
      ),
      cardTheme: CardThemeData(
        elevation: 0,
        color: colors.surface,
        surfaceTintColor: Colors.transparent,
        margin: const EdgeInsets.only(bottom: 8),
        shape: shape,
        clipBehavior: Clip.antiAlias,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: colors.surface,
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
        border: fieldBorder,
        enabledBorder: fieldBorder,
        focusedBorder: fieldBorder.copyWith(borderSide: BorderSide(color: colors.primary, width: 1.5)),
      ),
      listTileTheme: ListTileThemeData(
        selectedColor: const Color(0xFF123F31),
        selectedTileColor: const Color(0xFFD1F879),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
        shape: shape,
      ),
      navigationBarTheme: NavigationBarThemeData(
        height: 64,
        elevation: 0,
        backgroundColor: colors.surface,
        indicatorColor: colors.secondaryContainer,
        labelTextStyle: WidgetStateProperty.resolveWith((states) => TextStyle(
          fontSize: 11,
          fontWeight: states.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w400,
          color: states.contains(WidgetState.selected) ? colors.onSecondaryContainer : colors.onSurfaceVariant,
        )),
      ),
      progressIndicatorTheme: ProgressIndicatorThemeData(
        color: colors.primary,
        linearTrackColor: colors.outlineVariant,
        borderRadius: BorderRadius.circular(8),
        linearMinHeight: 6,
      ),
      textTheme: const TextTheme(
        headlineMedium: TextStyle(fontWeight: FontWeight.w800, letterSpacing: -0.9),
        headlineSmall: TextStyle(fontWeight: FontWeight.w800, letterSpacing: -0.6),
        titleLarge: TextStyle(fontWeight: FontWeight.w700),
        titleMedium: TextStyle(fontWeight: FontWeight.w700),
        bodyMedium: TextStyle(height: 1.4),
      ),
    );
  }
}
