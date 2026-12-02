import 'dart:async';
import 'dart:convert';
import 'package:dio/dio.dart';
import 'dart:math';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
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

/// Review integration only. Not enabled against the health-only Railway service.
class LiveMockScreen extends StatefulWidget {
  const LiveMockScreen({super.key, required this.session, required this.variant});
  final LocalBackendSession session;
  final Map<String, dynamic> variant;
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
  late final _away = ScreenAwayTracker(grace: const Duration(seconds: 3), newEventId: _uuid);
  Timer? _timer;
  Map<String, dynamic>? _blueprint, _attempt, _result, _recovery;
  DateTime? _serverTime, _deadline;
  int _index = 0, _violations = 0;
  bool _busy = false, _accepted = false, _finalized = false, _protected = false;
  String? _error;
  String? get _id => _attempt?['id'] as String?;
  bool get _active => _id != null && !_finalized;
  List get _items => _attempt?['items'] as List? ?? [];
  Duration get _remaining => _serverTime == null || _deadline == null ? Duration.zero :
    remainingMockTime(serverTime: _serverTime!, deadline: _deadline!, elapsed: _snapshotClock.elapsed);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted || !_active) return;
      final event = _away.check(_elapsed.elapsed);
      if (event != null) _pending.add(event);
      setState(() {});
      if (!_busy && (_pending.isNotEmpty || _remaining == Duration.zero)) {
        unawaited(_run(_sync));
      }
    });
    unawaited(_run(_load));
  }

  Future<void> _run(Future<void> Function() action) async {
    if (_busy || !mounted) return;
    setState(() { _busy = true; _error = null; });
    try { await widget.session.ensureAccess(); await action(); }
    catch (_) { if (mounted) setState(() => _error = 'Request failed. Retry synchronization; no unsaved answer is counted.'); }
    finally { if (mounted) setState(() => _busy = false); }
  }

  Future<void> _persist() async {
    await widget.session.writeMockState(jsonEncode({'id': _id, 'key': _key, 'pending': _pending}));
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
      await widget.session.clearMockState();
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
    await _secure.invokeMethod<void>('setSecure', value);
    _protected = value;
  }

  Future<void> _start() async {
    if (!_protected) await _setSecure(true);
    await _persist();
    final attempt = await _repo.start(_blueprint!['id'] as String, _key);
    await _apply(attempt);
  }

  Future<void> _apply(Map<String, dynamic> a) async {
    _attempt = a;
    _finalized = a['status'] != 'active';
    _serverTime = DateTime.parse(a['serverTime'] as String);
    _deadline = DateTime.parse(a['deadlineAt'] as String);
    _snapshotClock..reset()..start();
    _violations = (a['integrity'] as Map?)?['countedViolations'] as int? ?? 0;
    _answers.clear();
    for (final row in a['savedAnswers'] as List? ?? []) {
      _answers[row['itemId'] as String] = row['answer'] as String;
    }
    if (_finalized) { await _fetchResult(); } else { await _persist(); }
  }

  Future<void> _fetchResult() async {
    _finalized = true;
    _result = await _repo.result(_id!);
    await widget.session.clearMockState();
    if (_protected) await _setSecure(false);
  }

  Future<void> _sync() async {
    if (_id == null) return;
    while (_pending.isNotEmpty && !_finalized) {
      await _persist();
      final reply = await _repo.reportScreenAway(_id!, _pending.first);
      _pending.removeAt(0);
      await _persist();
      _violations = (reply['integrity'] as Map?)?['countedViolations'] as int? ?? _violations;
      if (reply['status'] != 'active') { await _fetchResult(); return; }
    }
    if (!_finalized) {
      await _apply(await _repo.resume(_id!));
    } else if (_result == null) {
      await _fetchResult();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!_active) return;
    if (state == AppLifecycleState.paused || state == AppLifecycleState.hidden) {
      _away.leave(_elapsed.elapsed);
    } else if (state == AppLifecycleState.resumed) {
      final event = _away.resume(_elapsed.elapsed);
      if (event != null) _pending.add(event);
      unawaited(_run(_sync));
    }
  }

  Future<void> _save(String item, String option) async {
    if (_pending.isNotEmpty) await _sync();
    if (!_active || _remaining == Duration.zero) return;
    await _repo.saveAnswer(_id!, item, option);
    _answers[item] = option;
  }

  Future<void> _submit() async {
    if (_pending.isNotEmpty) await _sync();
    if (!_active) return;
    await _repo.submit(_id!);
    await _fetchResult();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    if (_protected) unawaited(_secure.invokeMethod<void>('setSecure', false).catchError((Object _) {}));
    super.dispose();
  }

  final Set<String> _marked = {};

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final seconds = _remaining.inSeconds;
    final time = '${(seconds ~/ 3600).toString().padLeft(2,'0')}:${(seconds ~/ 60 % 60).toString().padLeft(2,'0')}:${(seconds % 60).toString().padLeft(2,'0')}';
    final item = _items.isEmpty ? null : _items[_index] as Map;
    return PopScope(canPop: !_active && !_busy, child: Scaffold(
      appBar: AppBar(
        title: _active ? Text('NSCT Mock · Q${_index + 1} of ${_items.length}', style: theme.textTheme.titleMedium) : Text(_result != null ? 'Results' : 'NSCT Test'),
        automaticallyImplyLeading: !_active,
        actions: [if (_active) Padding(padding: const EdgeInsets.only(right: 12), child: Chip(avatar: const Icon(Icons.timer_outlined, size: 18), label: Text(time)))],
      ),
      body: SafeArea(child: ListView(key: ValueKey(_active ? _index : -1), padding: const EdgeInsets.all(20), children: [
        if (_busy) const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Center(child: SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2)))),
        if (_error != null) Text(_error!),
        if (_result != null) ...[
          Text('Server-graded result', style: theme.textTheme.titleMedium),
          if (_result!['contentQuality'] == 'provisional') const Card(child: ListTile(leading: Icon(Icons.info_outline), title: Text('Provisional score'), subtitle: Text('Some source answers have not been independently verified.'))),
          Builder(builder: (context) {
            final earned = (_result!['earnedMarks'] as num?) ?? 0;
            final available = (_result!['availableMarks'] as num?) ?? 0;
            final fraction = available > 0 ? (earned / available).clamp(0.0, 1.0).toDouble() : 0.0;
            final review = (_result!['review'] as List? ?? []).whereType<Map>();
            return Card(child: Padding(padding: const EdgeInsets.all(20), child: Column(children: [
              Row(children: [
                SizedBox(width: 92, height: 92, child: Stack(alignment: Alignment.center, children: [
                  SizedBox.expand(child: CircularProgressIndicator(value: fraction, strokeWidth: 9)),
                  Text('${(fraction * 100).round()}%', style: theme.textTheme.titleLarge),
                ])),
                const SizedBox(width: 20),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('$earned / $available', style: theme.textTheme.headlineMedium),
                  const Text('Marks earned'),
                ])),
              ]),
              const Divider(height: 32),
              Row(children: [
                for (final entry in [('Correct', 'correct'), ('Incorrect', 'incorrect'), ('Skipped', 'unanswered')])
                  Expanded(child: Column(children: [
                    Text('${review.where((r) => r['gradingStatus'] == entry.$2).length}', style: theme.textTheme.titleLarge),
                    Text(entry.$1),
                  ])),
              ]),
            ])));
          }),
          Text('Completion: ${_result!['completionReason'] ?? 'submitted'}'),
          Text('Subject-wise performance', style: theme.textTheme.titleLarge),
          for (final subject in _result!['subjectBreakdown'] as List? ?? [])
            Builder(builder: (context) {
              final earned = (subject['earnedMarks'] as num).toDouble();
              final available = (subject['availableMarks'] as num).toDouble();
              final fraction = available > 0 ? (earned / available).clamp(0.0, 1.0).toDouble() : 0.0;
              return Card(child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text('${subject['subjectName']}'),
                Text('${subject['earnedMarks']} / ${subject['availableMarks']} marks · ${(fraction * 100).round()}%'),
                LinearProgressIndicator(value: fraction),
                Text('Correct: ${subject['correct']} · Incorrect: ${subject['incorrect']} · Skipped: ${subject['unanswered']}'),
              ])));
            }),
          for (final row in _result!['review'] as List? ?? [])
            Card(child: ListTile(title: Text('${row['gradingStatus']}'), subtitle: Text('${row['explanation'] ?? ''}'))),
          FilledButton(onPressed: _busy ? null : () => Navigator.pop(context), child: const Text('Return to Test')),
        ] else if (_recovery != null) ...[
          const Text('Previous secure attempt', style: TextStyle(fontWeight: FontWeight.bold)),
          const Text('Your previous session is unavailable. You can finalize its saved answers with your password; active sessions cannot be transferred.'),
          FilledButton(onPressed: _busy ? null : _recover, child: const Text('Recover saved result')),
        ] else if (_finalized) ...[
          const Text('Attempt finalized. Retrieve your server result.'),
          FilledButton(onPressed: _busy ? null : () => _run(_fetchResult), child: const Text('Retry result')),
        ] else if (_active && item != null) ...[
          LinearProgressIndicator(value: (_index + 1) / _items.length, borderRadius: BorderRadius.circular(8)),
          const SizedBox(height: 16),
          Card(shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: theme.colorScheme.secondary)), child: Padding(
            padding: const EdgeInsets.all(16),
            child: Text('Screen-away count: $_violations of 3. Stay in the app during the exam. A third counted exit submits your saved answers.'),
          )),
          if (item['contentQuality'] == 'provisional') const Text('Source answer pending verification'),
          const SizedBox(height: 14),
          Text('${item['prompt']}', style: theme.textTheme.headlineSmall),
          const SizedBox(height: 18),
          for (final (index, option) in (item['options'] as List).indexed)
            Card(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(
                color: _answers[item['id']] == option['id'] ? theme.colorScheme.primary : theme.colorScheme.outline,
                width: _answers[item['id']] == option['id'] ? 2 : 1,
              )),
              child: ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                leading: CircleAvatar(
                  backgroundColor: _answers[item['id']] == option['id'] ? theme.colorScheme.primary : theme.colorScheme.surface,
                  foregroundColor: _answers[item['id']] == option['id'] ? theme.colorScheme.onPrimary : theme.colorScheme.onSurface,
                  child: Text(String.fromCharCode(65 + index)),
                ),
                title: Text('${option['label']}'),
                onTap: _busy || seconds == 0 || _pending.isNotEmpty ? null : () => _run(() => _save(item['id'] as String, option['id'] as String)),
              ),
            ),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: Text(_busy ? 'Synchronizing…' : _answers.containsKey(item['id']) ? '✓ Answer saved' : 'Not answered')),
            Text('${_answers.length} answered · ${_items.length - _answers.length} left'),
          ]),
          const SizedBox(height: 12),
          SizedBox(height: 48, child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: _items.length,
            separatorBuilder: (_, _) => const SizedBox(width: 6),
            itemBuilder: (context, index) {
              final id = (_items[index] as Map)['id'] as String;
              return ChoiceChip(
                label: Text('${index + 1}${_marked.contains(id) ? ' ★' : ''}'),
                selected: index == _index,
                avatar: _answers.containsKey(id) ? const Icon(Icons.check, size: 14) : null,
                onSelected: _busy ? null : (_) => setState(() => _index = index),
              );
            },
          )),
          const SizedBox(height: 20),
          Wrap(spacing: 8, runSpacing: 8, children: [
            OutlinedButton(onPressed: _busy || _index == 0 ? null : () => setState(() => _index--), child: const Text('Previous')),
            OutlinedButton(onPressed: _busy ? null : () => setState(() {
              final id = item['id'] as String;
              if (!_marked.add(id)) _marked.remove(id);
            }), child: Text(_marked.contains(item['id']) ? 'Unmark' : 'Mark')),
            FilledButton(onPressed: _busy || _index >= _items.length - 1 ? null : () => setState(() => _index++), child: const Text('Next')),
          ]),
          if (_error != null || _pending.isNotEmpty) OutlinedButton(onPressed: _busy ? null : () => _run(_sync), child: const Text('Retry synchronization')),
          FilledButton(onPressed: _busy ? null : () async {
            final yes = await showDialog<bool>(context: context, builder: (context) => AlertDialog(
              title: const Text('Submit final examination?'), content: Text('${_items.length - _answers.length} unanswered.'),
              actions: [TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
                FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Submit'))]));
            if (yes == true && mounted) await _run(_submit);
          }, child: const Text('Submit Test')),
        ] else ...[
          Text('100 MCQs · 120 minutes', style: theme.textTheme.headlineSmall),
          const Text('The server controls the deadline and marks. Leaving the app for three seconds may count as a violation. The third counted event finalizes the examination.'),
          CheckboxListTile(value: _accepted, onChanged: _busy ? null : (v) => setState(() => _accepted = v ?? false), title: const Text('I have read the instructions')),
          if (_blueprint == null && !_busy) const Text('No published full mock available. Refresh to retry.'),
          OutlinedButton(onPressed: _busy ? null : () => _run(_load), child: const Text('Refresh available test')),
          FilledButton(onPressed: _busy || !_accepted || _blueprint == null ? null : () => _run(_start), child: const Text('Start Test')),
        ],
      ])),
    ));
  }
}
