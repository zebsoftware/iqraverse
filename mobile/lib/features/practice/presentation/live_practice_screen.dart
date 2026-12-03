import 'package:material_ui/material_ui.dart';

import '../../../core/network/local_backend_session.dart';
import '../../curriculum/data/catalog_repository.dart';
import '../data/live_practice_repository.dart';

class LivePracticeScreen extends StatefulWidget {
  const LivePracticeScreen({super.key, required this.session, required this.variant, this.embedded = false});
  final LocalBackendSession session;
  final Map<String, dynamic> variant;
  final bool embedded;

  @override
  State<LivePracticeScreen> createState() => _LivePracticeScreenState();
}

class _LivePracticeScreenState extends State<LivePracticeScreen> {
  late final _repository = LivePracticeRepository(widget.session);
  final _topics = <String>{};
  String? _subjectId;
  String? _topicId;
  List<Map> get _visibleTopics => _subjects.where((s) => s['id'] == _subjectId).expand((s) => (s['topics'] as List? ?? []).whereType<Map>()).toList();
  List<Map<String, dynamic>> _subjects = [];
  Map<String, dynamic>? _attempt;
  Map<String, dynamic>? _result;
  final _answers = <String, String>{};
  String _difficulty = 'mixed';
  int _count = 5;
  int _index = 0;
  bool _busy = false;
  String? _error;
  String? _key;

  String get _variant => widget.variant['id'] as String;
  String get _syllabus => widget.variant['activeSyllabusId'] as String;
  bool get _nsct => widget.variant['examCode'] == 'NSCT';

  @override
  void initState() {
    super.initState();
    _run(() async {
      await widget.session.ensureAccess();
      _subjects = await CatalogRepository(widget.session.client).subjects(
        _variant, syllabusVersionId: _syllabus,
      );
    });
  }

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() { _busy = true; _error = null; });
    try {
      await action();
    } catch (error) {
      if (mounted) setState(() => _error = LocalBackendSession.safeError(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _start() async {
    _key ??= LivePracticeRepository.newKey();
    final attempt = await _repository.create(variantId: _variant,
      topicIds: _topics.toList(), difficulty: _difficulty, count: _count, key: _key!);
    final items = attempt['items'];
    if (items is! List || items.isEmpty) throw const FormatException('Missing items');
    _attempt = attempt;
    _result = null;
    _index = 0;
    _answers.clear();
    final saved = attempt['savedAnswers'];
    if (saved is List) {
      for (final answer in saved) {
        if (answer is Map && answer['itemId'] is String && answer['answer'] is String) {
          _answers[answer['itemId'] as String] = answer['answer'] as String;
        }
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final attempt = _attempt;
    final result = _result;
    final items = attempt?['items'] as List? ?? [];
    final item = items.isEmpty ? null : items[_index] as Map;
    final theme = Theme.of(context);
    final active = attempt != null && result == null && item != null;
    final body = SafeArea(child: ListView(key: ValueKey(active ? _index : -1),
        padding: const EdgeInsets.all(20),
        children: [
          if (!LocalBackendSession.production) const Text('Development connection'),
          if (_busy) const Padding(padding: EdgeInsets.all(8), child: Center(child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)))),
          if (_error != null) Text(_error!),
          if (result != null) ...[
            Text('${result['earnedMarks']} / ${result['availableMarks']}',
              style: Theme.of(context).textTheme.displaySmall),
            const Text('Server-graded practice result'),
            if (result['contentQuality'] == 'provisional') const Card(child: ListTile(leading: Icon(Icons.info_outline), title: Text('Provisional score'), subtitle: Text('Some source answers have not been independently verified.'))),
            for (final review in (result['review'] as List? ?? []))
              Card(child: ListTile(title: Text('${review['gradingStatus']}'),
                subtitle: Text('${review['explanation'] ?? ''}'))),
            FilledButton(onPressed: _busy ? null : () => setState(() {
              _attempt = null; _result = null; _key = null;
            }), child: const Text('New practice')),
          ] else if (attempt != null && item != null) ...[
            Text('Question ${_index + 1} / ${items.length}', style: theme.textTheme.titleLarge),
            Text('${_answers.length} answers saved'),
            LinearProgressIndicator(value: _answers.length / items.length),
            if (item['contentQuality'] == 'provisional') const Text('Source answer pending verification'),
            const SizedBox(height: 16),
            Text('${item['prompt']}', style: Theme.of(context).textTheme.titleLarge),
            for (final option in (item['options'] as List))
              Card(child: ListTile(
                leading: Icon(_answers[item['id']] == option['id'] ? Icons.radio_button_checked : Icons.radio_button_unchecked),
                title: Text('${option['label']}'),
                selected: _answers[item['id']] == option['id'],
                onTap: _busy ? null : () => _run(() async {
                  await _repository.save(attempt['id'] as String, item['id'] as String, option['id'] as String);
                  _answers[item['id'] as String] = option['id'] as String;
                }),
              )),
            const SizedBox(height: 20),
            OutlinedButton(onPressed: _busy || _index == 0 ? null : () => setState(() => _index--), child: const Text('Previous')),
            const SizedBox(height: 10),
            if (_index + 1 < items.length) FilledButton(onPressed: _busy ? null : () => setState(() => _index++), child: const Text('Next question')),
            const SizedBox(height: 10),
            FilledButton(onPressed: _busy ? null : () async {
              final yes = await showDialog<bool>(context: context, builder: (context) => AlertDialog(
                title: const Text('Submit practice?'),
                content: Text('${items.length - _answers.length} unanswered.'),
                actions: [
                  TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
                  FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Submit')),
                ],
              ));
              if (yes == true && mounted) {
                await _run(() async {
                  _result = await _repository.submit(attempt['id'] as String);
                });
              }
            }, child: const Text('Submit for grading')),
          ] else ...[
            Text('Build your quiz', style: theme.textTheme.headlineMedium),
            const SizedBox(height: 6),
            const Text('Choose what you want to practice.'),
            const SizedBox(height: 24),
            Text('01 · Select subject and topic', style: theme.textTheme.titleLarge),
            const SizedBox(height: 12),
            if (_subjects.isEmpty && !_busy) const Text('No published subjects loaded.'),
            DropdownButtonFormField<String>(
              initialValue: _subjectId,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Subject'),
              items: [for (final subject in _subjects)
                DropdownMenuItem(value: subject['id'] as String, child: Text('${subject['name']}', overflow: TextOverflow.ellipsis))],
              onChanged: !_nsct || _busy ? null : (id) => setState(() {
                _subjectId = id; _topicId = null; _topics.clear(); _key = null;
                _topics.addAll(_visibleTopics.map((t) => t['id'] as String));
              }),
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              key: ValueKey(_subjectId),
              initialValue: _topicId,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Topic'),
              hint: const Text('All topics in subject'),
              items: [
                const DropdownMenuItem(value: '', child: Text('All topics in subject')),
                for (final topic in _visibleTopics)
                  DropdownMenuItem(value: topic['id'] as String, child: Text('${topic['name']}', overflow: TextOverflow.ellipsis)),
              ],
              onChanged: !_nsct || _busy || _subjectId == null ? null : (id) => setState(() {
                _topicId = id; _key = null; _topics.clear();
                if (id == null || id.isEmpty) {
                  _topics.addAll(_visibleTopics.map((t) => t['id'] as String));
                } else { _topics.add(id); }
              }),
            ),
            if (_nsct) ...[
              const SizedBox(height: 24),
              Text('02 · Difficulty', style: theme.textTheme.titleLarge),
              const SizedBox(height: 8),
              Wrap(spacing: 8, children: [
                for (final level in ['mixed', 'easy', 'medium', 'hard'])
                  ChoiceChip(label: Text(level[0].toUpperCase() + level.substring(1)), selected: _difficulty == level,
                    onSelected: _busy ? null : (_) => setState(() { _difficulty = level; _key = null; })),
              ]),
              const SizedBox(height: 24),
              Text('03 · Number of questions', style: theme.textTheme.titleLarge),
              const SizedBox(height: 8),
              Wrap(spacing: 8, runSpacing: 8, children: [for (final n in [5, 10, 20, 30, 50, 100]) ChoiceChip(label: Text('$n'), selected: _count == n, onSelected: _busy ? null : (_) => setState(() { _count = n; _key = null; }))]),
              Text('$_count questions selected'),
              Slider(value: _count.toDouble(), min: 1, max: 100, divisions: 99,
                onChanged: _busy ? null : (value) => setState(() { _count = value.round(); _key = null; })),
              const SizedBox(height: 16),
              FilledButton(onPressed: _busy || _topics.isEmpty ? null : () => _run(_start), child: const Text('Start practice')),
            ] else const Text('Server practice is currently available for NSCT only.'),
          ],
        ],
      ));
    if (widget.embedded && !active) return body;
    return Scaffold(appBar: widget.embedded ? null : AppBar(title: const Text('Practice')), body: body);
  }
}
