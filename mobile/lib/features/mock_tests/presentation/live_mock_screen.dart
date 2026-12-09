import '../../../core/widgets/exam_result_panel.dart';
import 'dart:async';
import 'dart:convert';
import 'package:dio/dio.dart';
import 'dart:math';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import '../../../core/widgets/study_panel.dart';
import '../../../core/network/local_backend_session.dart';
import '../data/mock_repository.dart';
import '../domain/mock_clock.dart';
import '../domain/screen_away_tracker.dart';

String _uuid() {
  final random = Random.secure();
  final bytes = List<int>.generate(16, (_) => random.nextInt(256));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  final h = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  return '${h.substring(0,8)}-${h.substring(8,12)}-${h.substring(12,16)}-${h.substring(16,20)}-${h.substring(20)}';
}

/// The server owns the secure attempt's deadline, count, and final result.
class LiveMockScreen extends StatefulWidget {
  const LiveMockScreen({
    super.key,
    required this.session,
    required this.variant,
    this.topicNames = const {},
    this.onPracticeTopics,
  });
  final LocalBackendSession session;
  final Map<String, dynamic> variant;
  final Map<String, String> topicNames;
  final ValueChanged<List<String>>? onPracticeTopics;
  @override
  State<LiveMockScreen> createState() => _LiveMockScreenState();
}

class _LiveMockScreenState extends State<LiveMockScreen> with WidgetsBindingObserver {
  static const _secure = MethodChannel('iqraverse/secure_window');
  late final _repo = MockRepository(widget.session.client);
  String _key = _uuid();
  final _elapsed = Stopwatch()..start();
  final _snapshotClock = Stopwatch();
  final _pending = <String>[];
  final _answers = <String, String>{};
  String? _savingItem, _savingOption;
  ScreenAwayTracker _away = ScreenAwayTracker(grace: const Duration(seconds: 3), newEventId: _uuid);
  Future<void> _storageQueue = Future<void>.value();
  Timer? _timer;
  final _clockSeconds = ValueNotifier<int>(0);
  Map<String, dynamic>? _blueprint, _attempt, _result, _recovery;
  DateTime? _serverTime, _deadline;
  int _index = 0, _violations = 0;
  int _violationLimit = 3;
  Duration _retrySyncAt = Duration.zero;
  bool _foreground = true;
  bool _nativeTracking = false;
  Duration _grace = const Duration(seconds: 3);
  bool _needsSync = false;
  bool _busy = false, _accepted = false, _finalized = false, _protected = false;
  String? _error;
  String? get _id => _attempt?['id'] as String?;
  bool get _active => _id != null && !_finalized;
  bool get _canAnswer => !_busy && _foreground && !_needsSync &&
      _pending.isEmpty && _violations < _violationLimit && _remaining > Duration.zero;
  List get _items => _attempt?['items'] as List? ?? [];
  Duration get _remaining => _serverTime == null || _deadline == null ? Duration.zero :
    remainingMockTime(serverTime: _serverTime!, deadline: _deadline!, elapsed: _snapshotClock.elapsed);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _secure.setMethodCallHandler(_nativeEvent);
    final lifecycle = WidgetsBinding.instance.lifecycleState;
    _foreground = lifecycle == null || lifecycle == AppLifecycleState.resumed;
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted || !_active) return;
      final event = _nativeTracking ? null : _away.check(_elapsed.elapsed);
      if (event != null) _queue(event);
      if (_foreground) {
        _clockSeconds.value = _remaining.inSeconds;
        if (event != null || _remaining == Duration.zero) setState(() {});
      }
      _trySync();
    });
    unawaited(_run(_load));
  }

  Future<void> _run(Future<void> Function() action) async {
    if (_busy || !mounted) return;
    setState(() { _busy = true; _error = null; });
    try { await widget.session.ensureAccess(); await action(); }
    catch (_) {
      _retrySyncAt = _elapsed.elapsed + const Duration(seconds: 4);
      if (mounted) setState(() => _error = 'Request failed. Retry synchronization; no unsaved answer is counted.');
    }
    finally {
      if (mounted) {
        setState(() => _busy = false);
        _trySync();
      }
    }
  }

  void _trySync() {
    if (!mounted || !_active || !_foreground || _busy || _elapsed.elapsed < _retrySyncAt) return;
    if (_needsSync || _pending.isNotEmpty || _remaining == Duration.zero ||
        _violations >= _violationLimit) {
      unawaited(_run(_sync));
    }
  }

  Future<void> _writeMockState(Future<void> Function() write) {
    final operation = _storageQueue.then((_) => write());
    _storageQueue = operation.catchError((Object _) {});
    return operation;
  }

  Future<void> _persist() {
    final state = jsonEncode({'id': _id, 'key': _key, 'pending': _pending});
    return _writeMockState(() => widget.session.writeMockState(state));
  }

  void _queue(String event) {
    _pending.add(event);
    unawaited(_persist().catchError((Object _) {}));
  }

  Future<void> _recover() async {
    final id = _recovery?['attemptId'];
    if (id is! String) return;
    final controller = TextEditingController();
    String? password;
    try {
      password = await showDialog<String>(context: context, builder: (context) => AlertDialog(
        title: const Text('Finalize saved answers?'),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          const Text('This permanently ends the previous attempt. Only answers already saved on the server will count. Enter your password to confirm.'),
          TextField(controller: controller, obscureText: true, enableSuggestions: false, autocorrect: false, decoration: const InputDecoration(labelText: 'Password')),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(context, controller.text), child: const Text('Finalize')),
        ],
      ));
    } finally { controller.dispose(); }
    if (!mounted || password == null || password.isEmpty) return;
    await _run(() async {
      _result = await _repo.recover(id, password!);
      _finalized = true;
      _recovery = null;
      await _writeMockState(widget.session.clearMockState);
      if (_protected) await _setSecure(false);
    });
  }

  Future<void> _load() async {
    final saved = await widget.session.readMockState();
    if (saved != null) {
      final state = jsonDecode(saved) as Map;
      _key = state['key'] as String? ?? _key;
      final id = state['id'] as String?;
      if (id != null) {
        await _setSecure(true);
        _pending..clear()..addAll((state['pending'] as List? ?? []).cast<String>());
        try {
          await _apply(await _repo.resume(id));
          if (_active) await _sync();
          return;
        } on DioException catch (error) {
          if (!LocalBackendSession.production || ![403, 404].contains(error.response?.statusCode)) rethrow;
          _recovery = await _repo.recovery();
          if (_recovery == null) rethrow;
          if (_protected) await _setSecure(false);
          return;
        }
      }
    }
    if (LocalBackendSession.production) {
      final recovery = await _repo.recovery();
      if (recovery?['status'] == 'active') {
        _recovery = recovery;
        return;
      }
    }
    final rows = await _repo.blueprints(widget.variant['id'] as String, widget.variant['activeSyllabusId'] as String);
    for (final b in rows) {
      final sections = b['sections'];
      if (b['isFullLength'] == true && b['durationSeconds'] == 7200 && sections is List &&
          sections.length == 10 && sections.fold<int>(0, (n, s) => n + (s['quota'] as int)) == 100) {
        _blueprint = b; break;
      }
    }
  }

  Future<void> _setSecure(bool value) async {
    final supported = await _secure.invokeMethod<bool>('setSecure', value);
    _nativeTracking = value && supported == true;
    _protected = value;
  }

  Future<void> _nativeEvent(MethodCall call) async {
    if (call.method != 'screenAway' || !_nativeTracking || !_active || !mounted) return;
    final milliseconds = call.arguments;
    if (milliseconds is! int || milliseconds < _grace.inMilliseconds) return;
    _queue(_uuid());
    _needsSync = true;
    _retrySyncAt = Duration.zero;
    setState(() {});
    _trySync();
  }

  Future<void> _start() async {
    if (!_protected) await _setSecure(true);
    await _persist();
    final attempt = await _repo.start(_blueprint!['id'] as String, _key);
    await _apply(attempt);
  }

  Future<void> _apply(Map<String, dynamic> a) async {
    if (_id != a['id']) {
      final policy = (a['integrity'] as Map?)?['policy'] as Map?;
      _violationLimit = max(1, policy?['violationLimit'] as int? ?? 3);
      _grace = Duration(seconds: max(0, policy?['graceSeconds'] as int? ?? 3));
      _away = ScreenAwayTracker(
        grace: _grace,
        newEventId: _uuid,
      );
      if (!_foreground && !_nativeTracking) _away.leave(_elapsed.elapsed);
    }
    _attempt = a;
    _finalized = a['status'] != 'active';
    _serverTime = DateTime.parse(a['serverTime'] as String);
    _deadline = DateTime.parse(a['deadlineAt'] as String);
    _snapshotClock..reset()..start();
    if (mounted) _clockSeconds.value = _remaining.inSeconds;
    _violations = max(_violations, (a['integrity'] as Map?)?['countedViolations'] as int? ?? 0);
    _answers.clear();
    for (final row in a['savedAnswers'] as List? ?? []) {
      _answers[row['itemId'] as String] = row['answer'] as String;
    }
    if (_finalized) { await _fetchResult(); } else { await _persist(); }
  }

  Future<void> _fetchResult() async {
    _finalized = true;
    _result = await _repo.result(_id!);
    await _writeMockState(widget.session.clearMockState);
    if (_protected) await _setSecure(false);
  }

  Future<void> _sync() async {
    if (_id == null) return;
    _needsSync = false;
    try {
      while (_pending.isNotEmpty && !_finalized) {
        await _persist();
        final Map<String, dynamic> reply;
        try {
          reply = await _repo.reportScreenAway(_id!, _pending.first);
        } on DioException catch (error) {
          if (error.response?.statusCode != 409) rethrow;
          final snapshot = await _repo.resume(_id!);
          if (snapshot['status'] == 'active') rethrow;
          await _apply(snapshot);
          return;
        }
        _pending.removeAt(0);
        _violations = max(
          _violations,
          (reply['integrity'] as Map?)?['countedViolations'] as int? ?? _violations,
        );
        if (reply['status'] != 'active') {
          await _fetchResult();
          return;
        }
        await _persist();
      }
      if (!_finalized) {
        await _apply(await _repo.resume(_id!));
        if (_active && (_violations >= _violationLimit || _remaining == Duration.zero)) {
          _retrySyncAt = _elapsed.elapsed + const Duration(seconds: 4);
        }
      } else if (_result == null) {
        await _fetchResult();
      }
    } catch (_) {
      _needsSync = _active;
      rethrow;
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final wasForeground = _foreground;
    _foreground = state == AppLifecycleState.resumed;
    if (!_active) return;
    if (!_foreground) {
      if (!_nativeTracking) _away.leave(_elapsed.elapsed);
    } else if (!wasForeground) {
      final event = _nativeTracking ? null : _away.resume(_elapsed.elapsed);
      if (event != null) _queue(event);
      _needsSync = true;
      _clockSeconds.value = _remaining.inSeconds;
      _retrySyncAt = Duration.zero;
      setState(() {});
      _trySync();
    }
  }

  Future<void> _save(String item, String option) async {
    if (!_active || !_foreground || _needsSync || _pending.isNotEmpty ||
        _violations >= _violationLimit || _remaining == Duration.zero) {
      return;
    }
    _savingItem = item; _savingOption = option;
    if (mounted) setState(() {});
    try {
      await _repo.saveAnswer(_id!, item, option);
      _answers[item] = option;
    } finally {
      _savingItem = null; _savingOption = null;
    }
  }

  Future<void> _submit() async {
    if (!_active || !_foreground || _needsSync || _pending.isNotEmpty ||
        _violations >= _violationLimit || _remaining == Duration.zero) {
      return;
    }
    await _repo.submit(_id!);
    await _fetchResult();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _secure.setMethodCallHandler(null);
    _timer?.cancel();
    _clockSeconds.dispose();
    if (_protected) unawaited(_secure.invokeMethod<bool>('setSecure', false).then<void>((_) {}).catchError((Object _) {}));
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final result = _result;
    if (result != null) {
      return PopScope(
        canPop: !_busy,
        child: ExamResultPanel(
          result: result,
          subjects: (result['subjectBreakdown'] as List? ?? [])
              .whereType<Map>().map((s) => Map<String, dynamic>.from(s)).toList(),
          items: _items.whereType<Map>().toList(),
          topicNames: widget.topicNames,
          appSwitches: _id == null ? null : (counted: _violations, limit: _violationLimit),
          onContinue: () => Navigator.pop(context),
          onPracticeTopics: widget.onPracticeTopics == null ? null : (topics) {
            Navigator.pop(context);
            widget.onPracticeTopics!(topics);
          },
        ),
      );
    }
    final theme = Theme.of(context);
    final item = _items.isEmpty ? null : _items[_index] as Map;
    return PopScope(canPop: !_active && !_busy, child: Scaffold(
      appBar: _active ? null : AppBar(leading: const BackButton(), toolbarHeight: 44),
      body: SafeArea(child: ListView(key: ValueKey(_active ? _index : -1), padding: const EdgeInsets.all(20), children: [
        if (_busy) const Center(child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))),
        if (_error != null) Text(_error!),
        if (_recovery != null) ...[
          const Text('Previous secure attempt', style: TextStyle(fontWeight: FontWeight.bold)),
          const Text('Your previous session is unavailable. You can finalize its saved answers with your password; active sessions cannot be transferred.'),
          FilledButton(onPressed: _busy ? null : _recover, child: const Text('Recover saved result')),
        ] else if (_finalized) ...[
          const Text('Attempt finalized. Retrieve your server result.'),
          FilledButton(onPressed: _busy ? null : () => _run(_fetchResult), child: const Text('Retry result')),
        ] else if (_active && item != null) ...[
          Text('NSCT / SECURE TEST', style: theme.textTheme.labelMedium?.copyWith(color: theme.colorScheme.secondary, fontWeight: FontWeight.w700)),
          const SizedBox(height: 10),
          ValueListenableBuilder<int>(valueListenable: _clockSeconds, builder: (context, seconds, child) => Text('${(seconds ~/ 3600).toString().padLeft(2,'0')}:${(seconds ~/ 60 % 60).toString().padLeft(2,'0')}:${(seconds % 60).toString().padLeft(2,'0')}', style: theme.textTheme.headlineMedium)),
          const SizedBox(height: 8),
          Text('Question ${_index + 1} of ${_items.length} · ${_answers.length} answers saved'),
          const SizedBox(height: 10),
          LinearProgressIndicator(value: (_answers.length / _items.length).clamp(0.0,1.0).toDouble()),
          const SizedBox(height: 16),
          if (_savingItem != null) const Text('Saving answer…'),
          Card(color: theme.colorScheme.secondaryContainer, child: ListTile(
            title: Text('App switches counted: $_violations / $_violationLimit'),
            subtitle: const Text('The server finalizes the test at the limit.'),
          )),
          if (_pending.isNotEmpty) Text('${_pending.length} awaiting confirmation'),
          if (_violations >= _violationLimit) const Text('Finalizing your test…'),
          if (item['contentQuality'] == 'provisional') const Text('Source answer pending verification'),
          const SizedBox(height: 16),
          Text('${item['prompt']}', style: theme.textTheme.titleLarge),
          const SizedBox(height: 16),
          for (final (optionIndex, option) in (item['options'] as List).indexed)
            Card(child: ListTile(title: Text('${option['label']}'), selected: (_savingItem == item['id'] ? _savingOption : _answers[item['id']]) == option['id'],
              leading: Text(String.fromCharCode(65 + optionIndex), style: const TextStyle(fontWeight: FontWeight.w700)),
              onTap: _canAnswer ? () => _run(() => _save(item['id'] as String, option['id'] as String)) : null)),
          const SizedBox(height: 20),
          TextButton(onPressed: !_canAnswer || _index == 0 ? null : () => setState(() => _index--), child: const Text('Previous')),
          const SizedBox(height: 10),
          if (_index < _items.length - 1) FilledButton(onPressed: _canAnswer ? () => setState(() => _index++) : null, child: const StudyActionLabel('Next question')),
          const SizedBox(height: 10),
          if (_error != null || _pending.isNotEmpty) OutlinedButton(onPressed: _busy ? null : () => _run(_sync), child: const Text('Retry synchronization')),
          FilledButton.tonal(onPressed: !_canAnswer ? null : () async {
            final yes = await showDialog<bool>(context: context, builder: (context) => AlertDialog(
              title: const Text('Submit final examination?'), content: Text('${_items.length - _answers.length} unanswered.'),
              actions: [TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
                FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Submit'))]));
            if (yes == true && mounted) await _run(_submit);
          }, child: const StudyActionLabel('Submit Test')),
        ] else ...[
          Text('NSCT / TEST', style: theme.textTheme.labelMedium?.copyWith(color: theme.colorScheme.secondary, fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          Text('Secure mock', style: theme.textTheme.headlineMedium),
          const SizedBox(height: 8),
          const Text('100 questions · 120 minutes'),
          const SizedBox(height: 12),
          const StudyHero(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('PUBLISHED FULL MOCK', style: TextStyle(color: Color(0xFFD1F879), fontSize: 11, fontWeight: FontWeight.w700)), SizedBox(height: 10), Text('Exam instructions', style: TextStyle(fontSize: 21, fontWeight: FontWeight.w700)), SizedBox(height: 8), Text('The server controls timing and scoring.')])),
          const SizedBox(height: 12),
          const Card(child: ListTile(title: Text('Stay in the app'), subtitle: Text('Leaving for three seconds may count as a violation.'))),
          const Card(child: ListTile(title: Text('App-switch limit'), subtitle: Text('The third counted event finalizes the examination.'))),
          const Card(child: ListTile(title: Text('Connection'), subtitle: Text('The deadline continues during interruptions.'))),
          CheckboxListTile(value: _accepted, onChanged: _busy ? null : (v) => setState(() => _accepted = v ?? false), title: const Text('I have read the instructions')),
          if (_blueprint == null && !_busy) const Text('No published full mock available. Refresh to retry.'),
          if (_blueprint == null || _error != null) OutlinedButton(onPressed: _busy ? null : () => _run(_load), child: const Text('Refresh available test')),
          FilledButton(onPressed: _busy || !_accepted || _blueprint == null ? null : () => _run(_start), child: const StudyActionLabel('Start Test')),
        ],
      ])),
    ));
  }
}
