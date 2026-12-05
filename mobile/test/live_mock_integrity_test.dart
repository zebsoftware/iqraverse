import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:iqraverse/core/network/local_backend_session.dart';
import 'package:iqraverse/features/mock_tests/presentation/live_mock_screen.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  testWidgets('three distinct app switches finalize through server integrity', (
    tester,
  ) async {
    final session = _MockSession();
    const channel = MethodChannel('iqraverse/secure_window');
    final messenger = tester.binding.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(channel, (_) async => null);
    addTearDown(() {
      messenger.setMockMethodCallHandler(channel, null);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      session.client.close(force: true);
    });

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpWidget(
      MaterialApp(
        home: LiveMockScreen(
          session: session,
          variant: const {'id': 'exam', 'activeSyllabusId': 'syllabus'},
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('App switches counted: 0 / 3'), findsOneWidget);
    final save = Completer<void>();
    session.adapter.answerSave = save;
    final option = find.widgetWithText(ListTile, 'First option');
    expect(tester.widget<ListTile>(option).onTap, isNotNull);
    await tester.tap(option);
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));
    expect(
      session.adapter.requests,
      contains('PUT attempts/attempt/answers/a'),
    );

    for (var count = 1; count <= 3; count++) {
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      if (count == 2) {
        tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
        tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
        tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
        tester.binding.handleAppLifecycleStateChanged(
          AppLifecycleState.inactive,
        );
      }
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      if (count == 1) {
        await tester.pump();
        expect(session.adapter.events, isEmpty);
        save.complete();
      }
      await tester.pumpAndSettle();

      expect(
        session.adapter.events.length,
        count,
        reason: session.adapter.requests.join(', '),
      );
      if (count < 3) {
        expect(find.text('App switches counted: $count / 3'), findsOneWidget);
        expect(find.text('Submit Test'), findsOneWidget);
      }
    }

    expect(session.adapter.events.toSet(), hasLength(3));
    expect(session.adapter.eventTypes, everyElement('screen_away'));
    expect(session.adapter.manualSubmissions, 0);
    expect(find.text('Auto-submitted'), findsOneWidget);
    expect(find.text('App switches counted: 3 / 3'), findsOneWidget);
    expect(find.text('1 / 2'), findsOneWidget);
    expect(session.saved, isNull);
    await tester.pumpWidget(const SizedBox());
  });
  testWidgets('Android native excursions honor grace and finalize after three', (tester) async {
    final session = _MockSession();
    session.adapter.graceSeconds = 3;
    const channel = MethodChannel('iqraverse/secure_window');
    final messenger = tester.binding.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(channel, (_) async => true);
    addTearDown(() {
      messenger.setMockMethodCallHandler(channel, null);
      session.client.close(force: true);
    });
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpWidget(MaterialApp(home: LiveMockScreen(
      session: session, variant: const {'id': 'exam', 'activeSyllabusId': 'syllabus'},
    )));
    await tester.pumpAndSettle();
    Future<void> excursion(int milliseconds) async {
      await messenger.handlePlatformMessage(channel.name,
        const StandardMethodCodec().encodeMethodCall(MethodCall('screenAway', milliseconds)), (_) {});
      await tester.pumpAndSettle();
    }
    await excursion(1200);
    expect(session.adapter.events, isEmpty);
    for (var count = 1; count <= 3; count++) {
      await excursion(3100);
      expect(session.adapter.events.length, count);
    }
    expect(session.adapter.manualSubmissions, 0);
    expect(find.text('Auto-submitted'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
}

class _MockSession extends LocalBackendSession {
  _MockSession() {
    client.httpClientAdapter = adapter;
  }

  final adapter = _MockAdapter();
  String? saved = '{"id":"attempt","key":"existing","pending":[]}';

  @override
  Future<void> ensureAccess() async {}

  @override
  Future<String?> readMockState() async => saved;

  @override
  Future<void> writeMockState(String value) async => saved = value;

  @override
  Future<void> clearMockState() async => saved = null;
}

class _MockAdapter implements HttpClientAdapter {
  final events = <String>[];
  final eventTypes = <String>[];
  final requests = <String>[];
  Completer<void>? answerSave;
  int manualSubmissions = 0;
  int graceSeconds = 0;

  Map<String, Object> get integrity => {
    'countedViolations': events.length,
    // The tracker unit tests cover the normal three-second grace period.
    'policy': {'graceSeconds': graceSeconds, 'violationLimit': 3},
  };

  bool get submitted => events.length >= 3;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add('${options.method} ${options.path}');
    final Object data;
    switch (options.path) {
      case 'attempts/attempt':
        data = {
          'id': 'attempt',
          'status': submitted ? 'submitted' : 'active',
          'serverTime': '2026-12-03T12:00:00Z',
          'deadlineAt': '2026-12-03T14:00:00Z',
          'integrity': integrity,
          'items': [
            {
              'id': 'a',
              'prompt': 'Practice question',
              'options': [
                {'id': 'a1', 'label': 'First option'},
              ],
            },
          ],
          'savedAnswers': [],
        };
      case 'attempts/attempt/integrity-events':
        final payload = options.data;
        final event =
            (payload is String ? jsonDecode(payload) : payload) as Map;
        eventTypes.add(event['type'] as String);
        events.add(event['eventId'] as String);
        data = {
          'status': submitted ? 'submitted' : 'active',
          'integrity': integrity,
        };
      case 'attempts/attempt/result':
        if (!submitted) throw StateError('No finalized result yet');
        data = {
          'earnedMarks': 1,
          'availableMarks': 2,
          'completionReason': 'violation_limit',
        };
      case 'attempts/attempt/submit':
        manualSubmissions++;
        data = {};
      case 'attempts/attempt/answers/a':
        await answerSave?.future;
        data = {};
      default:
        throw StateError(
          'Unexpected request: ${options.method} ${options.path}',
        );
    }
    return ResponseBody.fromString(
      jsonEncode(data),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}
