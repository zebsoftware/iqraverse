import 'package:material_ui/material_ui.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../analytics/application/practice_history.dart';
import '../../exams/domain/exam.dart';
import '../../exams/domain/exam_content.dart';
import '../domain/practice_question.dart';

class PracticeScreen extends StatefulWidget {
  const PracticeScreen({super.key, this.exam = Exam.nsct});

  final Exam exam;

  @override
  State<PracticeScreen> createState() => _PracticeScreenState();
}

class _PracticeScreenState extends State<PracticeScreen> {
  int _subject = -1;
  Difficulty? _difficulty;
  late int _count = examQuestions(widget.exam).length.clamp(1, 5).toInt();

  List<PracticeQuestion> get _matching => examQuestions(widget.exam).where((q) => (_subject == -1 || q.area == _subject) && (_difficulty == null || q.difficulty == _difficulty)).toList();

  @override
  Widget build(BuildContext context) {
    final available = _matching.length;
    final subjects = examSubjects(widget.exam);
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text(
          'Customize practice',
          style: Theme.of(context).textTheme.headlineSmall,
        ),
        const SizedBox(height: 8),
        Text('${widget.exam.label} practice · Untimed sample questions'),
        const SizedBox(height: 20),
        Card(child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text('Choose subject', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            DropdownButtonFormField<int>(
              initialValue: _subject,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Subject'),
              items: [
                const DropdownMenuItem(value: -1, child: Text('All subjects')),
                for (var i = 0; i < subjects.length; i++)
                  DropdownMenuItem(value: i, child: Text(subjects[i], overflow: TextOverflow.ellipsis)),
              ],
              onChanged: (value) => setState(() {
                _subject = value ?? -1;
                _count = _matching.isEmpty ? 1 : _count.clamp(1, _matching.length).toInt();
              }),
            ),
            const SizedBox(height: 16),
            DropdownButtonFormField<String>(
              initialValue: _difficulty?.name ?? 'mixed',
              decoration: const InputDecoration(labelText: 'Difficulty'),
              items: [
                const DropdownMenuItem(value: 'mixed', child: Text('Mixed')),
                for (final level in Difficulty.values)
                  DropdownMenuItem(value: level.name, child: Text(level.name)),
              ],
              onChanged: (value) => setState(() {
                _difficulty = value == null || value == 'mixed' ? null : Difficulty.values.byName(value);
                _count = _matching.isEmpty ? 1 : _count.clamp(1, _matching.length).toInt();
              }),
            ),
          ]),
        )),
        const SizedBox(height: 20),
        Text('Requested questions: $_count'),
        Slider(
          value: _count.toDouble(),
          min: 1,
          max: 10,
          divisions: 9,
          label: '$_count',
          onChanged: (value) => setState(() => _count = value.round()),
        ),
        Text('$available matching sample questions available'),
        const SizedBox(height: 12),
        FilledButton(
          onPressed: available < _count
              ? null
              : () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => PracticeSessionScreen(
                      exam: widget.exam,
                      questions: _matching.take(_count).toList(),
                    ),
                  ),
                ),
          child: const Text('Begin practice'),
        ),
        if (available < _count)
          const Text('Choose fewer questions or broaden your filters.'),
      ],
    );
  }
}

class PracticeSessionScreen extends ConsumerStatefulWidget {
  const PracticeSessionScreen({super.key, required this.questions, this.exam = Exam.nsct});

  final Exam exam;

  final List<PracticeQuestion> questions;

  @override
  ConsumerState<PracticeSessionScreen> createState() => _PracticeSessionScreenState();
}

class _PracticeSessionScreenState extends ConsumerState<PracticeSessionScreen> {
  final Map<int, int> _answers = {};
  int _index = 0;
  bool _finished = false;

  @override
  Widget build(BuildContext context) {
    final questions = widget.questions;
    if (questions.isEmpty) {
      return Scaffold(
        appBar: AppBar(title: const Text('Practice')),
        body: const Center(child: Text('No matching questions.')),
      );
    }
    if (_finished) {
      return Scaffold(
        appBar: AppBar(title: const Text('Practice results')),
        body: SafeArea(
          child: ListView(
            padding: const EdgeInsets.all(24),
            children: [
              Text(
                '${practiceScore(questions, _answers)} / ${questions.length}',
                style: Theme.of(context).textTheme.displaySmall,
              ),
              const Text('Practice score'),
              const SizedBox(height: 24),
              for (var i = 0; i < questions.length; i++)
                Card(
                  child: ListTile(
                    title: Text(questions[i].prompt),
                    subtitle: Text(questions[i].explanation),
                    leading: Icon(
                      _answers[i] == questions[i].correctIndex
                          ? Icons.check_circle_outline
                          : Icons.cancel_outlined,
                    ),
                  ),
                ),
              FilledButton(
                onPressed: () => Navigator.of(context).pop(),
                child: const Text('Back to practice'),
              ),
            ],
          ),
        ),
      );
    }
    final question = questions[_index];
    final answer = _answers[_index];
    return Scaffold(
      appBar: AppBar(title: const Text('Practice session')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Text('Question ${_index + 1} of ${questions.length}'),
            const SizedBox(height: 8),
            LinearProgressIndicator(value: (_index + 1) / questions.length),
            const SizedBox(height: 24),
            Text(
              question.prompt,
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const SizedBox(height: 16),
            for (var i = 0; i < question.options.length; i++)
              Card(
                child: ListTile(
                  title: Text(question.options[i]),
                  leading: Icon(
                    answer == i
                        ? Icons.radio_button_checked
                        : Icons.radio_button_unchecked,
                  ),
                  selected: answer == i,
                  onTap: answer != null
                      ? null
                      : () => setState(() => _answers[_index] = i),
                ),
              ),
            if (answer != null) ...[
              const SizedBox(height: 16),
              Text(answer == question.correctIndex ? 'Correct' : 'Incorrect'),
              Text('Correct answer: ${question.options[question.correctIndex]}'),
              Text(question.explanation),
            ],
            const SizedBox(height: 24),
            FilledButton(
              onPressed: answer == null
                  ? null
                  : () => setState(() {
                      if (_index + 1 == questions.length) {
                        final areas = <int, (int, int)>{};
                        for (var i = 0; i < questions.length; i++) {
                          final q = questions[i];
                          final old = areas[q.area] ?? (0, 0);
                          areas[q.area] = (old.$1 + (_answers[i] == q.correctIndex ? 1 : 0), old.$2 + 1);
                        }
                        ref.read(historyProvider.notifier).add(PracticeRecord(widget.exam, practiceScore(questions, _answers), questions.length, Map.unmodifiable(areas), DateTime.now()));
                        _finished = true;
                      } else {
                        _index++;
                      }
                    }),
              child: Text(
                _index + 1 == questions.length ? 'See results' : 'Next question',
              ),
            ),
          ],
        ),
      ),
    );
  }
}
