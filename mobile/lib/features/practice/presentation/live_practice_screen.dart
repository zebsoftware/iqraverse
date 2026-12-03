import '../../../core/widgets/exam_result_panel.dart';

import 'package:material_ui/material_ui.dart';

import '../../../core/network/local_backend_session.dart';
import '../../../core/widgets/study_panel.dart';
import '../data/live_practice_repository.dart';

class LivePracticeScreen extends StatefulWidget {
  const LivePracticeScreen({
    super.key,
    required this.session,
    required this.variant,
    required this.subjects,
    this.initialTopicIds = const [],
    this.requestVersion = 0,
    this.onGraded,
    this.embedded = false,
  });
  final LocalBackendSession session;
  final Map<String, dynamic> variant;
  final List<Map<String, dynamic>> subjects;
  final bool embedded;
  final List<String> initialTopicIds;
  final int requestVersion;
  final VoidCallback? onGraded;

  @override
  State<LivePracticeScreen> createState() => _LivePracticeScreenState();
}

class _LivePracticeScreenState extends State<LivePracticeScreen> {
  late final _repository = LivePracticeRepository(widget.session);
  final _topics = <String>{};
  String? _subjectId;
  @override
  void initState() {
    super.initState();
    _topics.addAll(widget.initialTopicIds);
    _focusTopicSubject();
  }

  @override
  void didUpdateWidget(covariant LivePracticeScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.requestVersion != oldWidget.requestVersion && !_busy && _attempt == null) {
      _topics..clear()..addAll(widget.initialTopicIds);
      _subjectId = null;
      _focusTopicSubject();
      _key = null;
    }
  }

  void _focusTopicSubject() {
    for (final subject in _subjects) {
      if ((subject['topics'] as List? ?? []).whereType<Map>().any(
        (topic) => _topics.contains(topic['id']),
      )) {
        _subjectId = subject['id'] as String;
        break;
      }
    }
    if (_subjectId == null && _subjects.isNotEmpty) {
      _subjectId = _subjects.first['id'] as String;
    }
  }

  List<Map> get _visibleTopics => _subjects
      .where((s) => s['id'] == _subjectId)
      .expand((s) => (s['topics'] as List? ?? []).whereType<Map>())
      .toList();
  List<Map<String, dynamic>> get _subjects => widget.subjects;
  Map<String, dynamic>? _attempt;
  Map<String, dynamic>? _result;
  final _answers = <String, String>{};
  String? _savingItem, _savingOption;
  String _difficulty = 'mixed';
  int _count = 5;
  int _index = 0;
  bool _busy = false;
  String? _error;
  String? _key;

  String get _variant => widget.variant['id'] as String;
  bool get _nsct => widget.variant['examCode'] == 'NSCT';

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } catch (error) {
      if (mounted) {
        setState(() => _error = LocalBackendSession.safeError(error));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _start() async {
    _key ??= LivePracticeRepository.newKey();
    final attempt = await _repository.create(
      variantId: _variant,
      topicIds: _topics.toList(),
      difficulty: _difficulty,
      count: _count,
      key: _key!,
    );
    final items = attempt['items'];
    if (items is! List || items.isEmpty) {
      throw const FormatException('Missing items');
    }
    _attempt = attempt;
    _result = null;
    _index = 0;
    _answers.clear();
    final saved = attempt['savedAnswers'];
    if (saved is List) {
      for (final answer in saved) {
        if (answer is Map &&
            answer['itemId'] is String &&
            answer['answer'] is String) {
          _answers[answer['itemId'] as String] = answer['answer'] as String;
        }
      }
    }
  }

  Map<String, dynamic> _resultSubject(
    Map<String, dynamic> result,
    Map<String, dynamic> subject,
  ) {
    for (final row
        in (result['subjectBreakdown'] as List? ?? []).whereType<Map>()) {
      if (row['subjectId'] == subject['id'] ||
          row['subjectName'] == subject['name']) {
        return Map<String, dynamic>.from(row);
      }
    }
    return {'subjectName': subject['name']};
  }

  void _selectTopic(String id, bool selected) {
    setState(() {
      if (selected) {
        _topics.add(id);
      } else {
        _topics.remove(id);
      }
      _key = null;
    });
  }

  void _setCount(int count) {
    setState(() {
      _count = count.clamp(1, 100).toInt();
      _key = null;
    });
  }

  Future<void> _editCount() async {
    var value = '$_count';
    final count = await showDialog<int>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Number of questions'),
        content: TextFormField(
          initialValue: value,
          keyboardType: TextInputType.number,
          onChanged: (text) => value = text,
          decoration: const InputDecoration(
            helperText: 'Enter a number from 1 to 100',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () {
              final number = int.tryParse(value);
              if (number != null && number >= 1 && number <= 100) {
                Navigator.pop(context, number);
              }
            },
            child: const Text('Apply'),
          ),
        ],
      ),
    );
    if (mounted && count != null) _setCount(count);
  }

  void _newPractice([List<String>? topics]) {
    setState(() {
      _attempt = null;
      _result = null;
      _key = null;
      if (topics != null) {
        _topics
          ..clear()
          ..addAll(topics);
        _focusTopicSubject();
      }
    });
  }

  Widget _builder(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final visible = _visibleTopics;
    const difficulties = ['easy', 'medium', 'hard', 'mixed'];
    return Scaffold(
      appBar: widget.embedded ? null : AppBar(),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 16),
          children: [
            Text('Build my quiz', style: theme.textTheme.headlineMedium),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(top: 12),
                child: Text(_error!, style: TextStyle(color: colors.error)),
              ),
            if (!_nsct) ...[
              const SizedBox(height: 16),
              const Text(
                'Server practice is currently available for NSCT only.',
              ),
            ] else if (_subjects.isEmpty) ...[
              const SizedBox(height: 16),
              const Text('No published subjects loaded.'),
            ] else ...[
              const SizedBox(height: 16),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    for (final subject in _subjects)
                      Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: ChoiceChip(
                          label: Text('${subject['name']}'),
                          labelStyle: TextStyle(
                            color: _subjectId == subject['id']
                                ? colors.onPrimary
                                : colors.onSurfaceVariant,
                          ),
                          shape: const StadiumBorder(),
                          side: BorderSide(
                            color: _subjectId == subject['id']
                                ? colors.primary
                                : colors.outline,
                          ),
                          showCheckmark: false,
                          selectedColor: colors.primary,
                          selected: _subjectId == subject['id'],
                          onSelected: _busy
                              ? null
                              : (_) => setState(() {
                                  _subjectId = subject['id'] as String;
                                }),
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              if (visible.isEmpty)
                const StudyPanel(
                  child: Text('No topics published for this subject.'),
                )
              else
                StudyPanel(
                  padding: EdgeInsets.zero,
                  child: Column(
                    children: [
                      for (final (index, topic) in visible.indexed) ...[
                        if (index > 0)
                          Divider(height: 1, color: colors.outline),
                        CheckboxListTile(
                          title: Text('${topic['name']}'),
                          value: _topics.contains(topic['id']),
                          onChanged: _busy
                              ? null
                              : (selected) => _selectTopic(
                                  topic['id'] as String,
                                  selected == true,
                                ),
                        ),
                      ],
                      Divider(height: 1, color: colors.outline),
                      TextButton(
                        onPressed: _busy
                            ? null
                            : () {
                                final ids = visible.map(
                                  (topic) => topic['id'] as String,
                                );
                                setState(() {
                                  if (ids.every(_topics.contains)) {
                                    _topics.removeAll(ids);
                                  } else {
                                    _topics.addAll(ids);
                                  }
                                  _key = null;
                                });
                              },
                        child: Text(
                          visible.every(
                                (topic) => _topics.contains(topic['id']),
                              )
                              ? 'Clear this subject'
                              : 'Select all in this subject',
                        ),
                      ),
                    ],
                  ),
                ),
              const SizedBox(height: 20),
              Text('DIFFICULTY', style: theme.textTheme.labelLarge),
              const SizedBox(height: 8),
              StudyPanel(
                padding: const EdgeInsets.all(8),
                child: Wrap(
                  spacing: 6,
                  runSpacing: 4,
                  children: [
                    for (final level in difficulties)
                      ChoiceChip(
                        label: Text(_difficultyName(level)),
                        labelPadding: const EdgeInsets.symmetric(horizontal: 4),
                        labelStyle: TextStyle(
                          color: _difficulty == level
                              ? colors.onPrimary
                              : colors.onSurfaceVariant,
                        ),
                        side: BorderSide.none,
                        showCheckmark: false,
                        selectedColor: colors.primary,
                        selected: _difficulty == level,
                        onSelected: _busy
                            ? null
                            : (_) => setState(() {
                                _difficulty = level;
                                _key = null;
                              }),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              StudyPanel(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 6,
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Questions',
                        style: theme.textTheme.titleMedium,
                      ),
                    ),
                    IconButton(
                      tooltip: 'Fewer questions',
                      onPressed: _busy || _count == 1
                          ? null
                          : () => _setCount(_count - 1),
                      icon: const Icon(Icons.remove),
                    ),
                    TextButton(
                      onPressed: _busy ? null : _editCount,
                      child: Text('$_count', style: theme.textTheme.titleLarge),
                    ),
                    IconButton(
                      tooltip: 'More questions',
                      onPressed: _busy || _count == 100
                          ? null
                          : () => _setCount(_count + 1),
                      icon: const Icon(Icons.add),
                    ),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
      bottomNavigationBar: !_nsct || _subjects.isEmpty
          ? null
          : SafeArea(
              minimum: const EdgeInsets.fromLTRB(20, 8, 20, 12),
              top: false,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    '${_topics.length} ${_topics.length == 1 ? 'topic' : 'topics'} · $_count questions · ${_difficultyName(_difficulty)}',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: colors.onSurfaceVariant),
                  ),
                  const SizedBox(height: 8),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: _busy || _topics.isEmpty
                          ? null
                          : () => _run(_start),
                      child: Text(_busy ? 'Building quiz…' : 'Start practice'),
                    ),
                  ),
                ],
              ),
            ),
    );
  }

  String _difficultyName(String level) =>
      '${level[0].toUpperCase()}${level.substring(1)}';

  @override
  Widget build(BuildContext context) {
    final attempt = _attempt;
    final result = _result;
    if (attempt == null && result == null) return _builder(context);
    final items = attempt?['items'] as List? ?? [];
    if (result != null) {
      return ExamResultPanel(
        result: result,
        subjects: [
          for (final subject in _subjects) _resultSubject(result, subject),
        ],
        items: items.whereType<Map>().toList(),
        topicNames: {
          for (final subject in _subjects)
            for (final topic
                in (subject['topics'] as List? ?? []).whereType<Map>())
              if (topic['id'] is String)
                topic['id'] as String: '${topic['name']}',
        },
        continueLabel: 'New practice',
        onContinue: () => _newPractice(),
        onPracticeTopics: _newPractice,
      );
    }
    final item = items.isEmpty ? null : items[_index] as Map;
    final theme = Theme.of(context);
    final active = attempt != null && item != null;
    final body = SafeArea(
      child: ListView(
        key: ValueKey(active ? _index : -1),
        padding: const EdgeInsets.all(20),
        children: [
          if (!LocalBackendSession.production)
            const Text('Development connection'),
          if (_busy)
            const Padding(
              padding: EdgeInsets.all(8),
              child: Center(
                child: SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
              ),
            ),
          if (_error != null) Text(_error!),
          if (attempt != null && item != null) ...[
            Text(
              'Question ${_index + 1} / ${items.length}',
              style: theme.textTheme.titleLarge,
            ),
            Text('${_answers.length} answers saved'),
            if (_savingItem != null) const Text('Saving answer…'),
            LinearProgressIndicator(value: _answers.length / items.length),
            if (item['contentQuality'] == 'provisional')
              const Text('Source answer pending verification'),
            const SizedBox(height: 16),
            Text(
              '${item['prompt']}',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            for (final option in (item['options'] as List))
              Card(
                child: ListTile(
                  leading: Icon(
                    (_savingItem == item['id'] ? _savingOption : _answers[item['id']]) == option['id']
                        ? Icons.radio_button_checked
                        : Icons.radio_button_unchecked,
                  ),
                  title: Text('${option['label']}'),
                  selected: (_savingItem == item['id'] ? _savingOption : _answers[item['id']]) == option['id'],
                  onTap: _busy
                      ? null
                      : () => _run(() async {
                          _savingItem = item['id'] as String;
                          _savingOption = option['id'] as String;
                          if (mounted) setState(() {});
                          try {
                            await _repository.save(
                              attempt['id'] as String,
                              item['id'] as String,
                              option['id'] as String,
                            );
                            _answers[item['id'] as String] = option['id'] as String;
                          } finally {
                            _savingItem = null;
                            _savingOption = null;
                          }
                        }),
                ),
              ),
            const SizedBox(height: 20),
            OutlinedButton(
              onPressed: _busy || _index == 0
                  ? null
                  : () => setState(() => _index--),
              child: const Text('Previous'),
            ),
            const SizedBox(height: 10),
            if (_index + 1 < items.length)
              FilledButton(
                onPressed: _busy ? null : () => setState(() => _index++),
                child: const Text('Next question'),
              ),
            const SizedBox(height: 10),
            FilledButton(
              onPressed: _busy
                  ? null
                  : () async {
                      final yes = await showDialog<bool>(
                        context: context,
                        builder: (context) => AlertDialog(
                          title: const Text('Submit practice?'),
                          content: Text(
                            '${items.length - _answers.length} unanswered.',
                          ),
                          actions: [
                            TextButton(
                              onPressed: () => Navigator.pop(context, false),
                              child: const Text('Cancel'),
                            ),
                            FilledButton(
                              onPressed: () => Navigator.pop(context, true),
                              child: const Text('Submit'),
                            ),
                          ],
                        ),
                      );
                      if (yes == true && mounted) {
                        await _run(() async {
                          _result = await _repository.submit(
                            attempt['id'] as String,
                          );
                          widget.onGraded?.call();
                        });
                      }
                    },
              child: const Text('Submit for grading'),
            ),
          ],
        ],
      ),
    );
    if (widget.embedded && !active) return body;
    return Scaffold(
      appBar: widget.embedded ? null : AppBar(title: const Text('Practice')),
      body: body,
    );
  }
}
