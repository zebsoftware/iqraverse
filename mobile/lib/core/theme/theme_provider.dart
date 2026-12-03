import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

final themeModeProvider = NotifierProvider<ThemePreference, ThemeMode>(
  ThemePreference.new,
);

class ThemePreference extends Notifier<ThemeMode> {
  @override
  ThemeMode build() => ThemeMode.dark;

  void select(ThemeMode mode) => state = mode;
}

enum ReadingSize {
  small('Small', .9),
  medium('Medium', 1),
  large('Large', 1.2);

  const ReadingSize(this.label, this.multiplier);
  final String label;
  final double multiplier;
}

final readingSizeProvider = NotifierProvider<ReadingSizePreference, ReadingSize>(
  ReadingSizePreference.new,
);

class ReadingSizePreference extends Notifier<ReadingSize> {
  @override
  ReadingSize build() => ReadingSize.medium;

  void select(ReadingSize size) => state = size;
}
