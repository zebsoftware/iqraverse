import 'dart:async';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

final themeModeProvider = NotifierProvider<ThemePreference, ThemeMode>(
  ThemePreference.new,
);

class ThemePreference extends Notifier<ThemeMode> {
  int _revision = 0;
  Future<void> _writes = Future<void>.value();
  @override
  ThemeMode build() {
    var alive = true;
    ref.onDispose(() => alive = false);
    final revision = _revision;
    unawaited(() async {
      try {
        final value = await const FlutterSecureStorage().read(key: 'iqraverse.preference.theme');
        if (alive && revision == _revision && value != null) {
          state = value == 'light' ? ThemeMode.light : ThemeMode.dark;
        }
      } catch (_) { /* Keep the default when storage is unavailable. */ }
    }());
    return ThemeMode.dark;
  }

  void select(ThemeMode mode) {
    _revision++;
    state = mode;
    _writes = _writes.then((_) async {
      try {
        await const FlutterSecureStorage().write(key: 'iqraverse.preference.theme', value: mode.name);
      } catch (_) { /* The current session remains usable. */ }
    });
  }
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
  ReadingSize build() {
    var alive = true;
    ref.onDispose(() => alive = false);
    final revision = _revision;
    unawaited(() async {
      try {
        final value = await const FlutterSecureStorage().read(key: 'iqraverse.preference.reading');
        if (alive && revision == _revision && value != null) {
          state = ReadingSize.values.firstWhere((size) => size.name == value, orElse: () => ReadingSize.medium);
        }
      } catch (_) { /* Keep the default. */ }
    }());
    return ReadingSize.medium;
  }

  int _revision = 0;
  Future<void> _writes = Future<void>.value();
  void select(ReadingSize size) {
    _revision++;
    state = size;
    _writes = _writes.then((_) async {
      try {
        await const FlutterSecureStorage().write(key: 'iqraverse.preference.reading', value: size.name);
      } catch (_) { /* Keep the in-memory preference. */ }
    });
  }
}
