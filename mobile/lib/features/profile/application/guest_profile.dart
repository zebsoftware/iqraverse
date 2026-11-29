import 'package:flutter_riverpod/flutter_riverpod.dart';

final guestNameProvider = NotifierProvider<GuestName, String>(GuestName.new);

class GuestName extends Notifier<String> {
  @override
  String build() => 'Guest student';

  void rename(String value) {
    final name = value.trim();
    if (name.isNotEmpty) state = name;
  }
}
