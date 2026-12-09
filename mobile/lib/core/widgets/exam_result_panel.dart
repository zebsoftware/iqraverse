import 'package:material_ui/material_ui.dart';

import 'study_panel.dart';

/// Shows scoring data returned for a finalized attempt.
class ExamResultPanel extends StatelessWidget {
  const ExamResultPanel({
    super.key,
    required this.result,
    required this.subjects,
    required this.onContinue,
    this.items = const [],
    this.topicNames = const {},
    this.onPracticeTopics,
    this.appSwitches,
    this.continueLabel = 'Return to Test',
    this.sample = false,
  });

  final Map<String, dynamic> result;
  final List<Map<String, dynamic>> subjects;
  final List<Map> items;
  final Map<String, String> topicNames;
  final ValueChanged<List<String>>? onPracticeTopics;
  final ({int counted, int limit})? appSwitches;
  final VoidCallback onContinue;
  final String continueLabel;
  final bool sample;

  num? _total(String key) {
    if (result[key] is num) return result[key] as num;
    final rows = subjects.where((s) => (s['availableMarks'] as num? ?? 0) > 0);
    if (rows.isEmpty || rows.any((s) => s[key] is! num)) return null;
    return rows.fold<num>(0, (sum, s) => sum + (s[key] as num));
  }

  double? _ratio(Map row) {
    final available = row['availableMarks'];
    final earned = row['earnedMarks'];
    if (available is! num || earned is! num || available <= 0) return null;
    return (earned / available).clamp(0.0, 1.0).toDouble();
  }

  String? _answerLabel(Object? answer, Map? item) {
    if (answer is! String) return null;
    for (final option in (item?['options'] as List? ?? []).whereType<Map>()) {
      if (option['id'] == answer) return option['label'] as String? ?? answer;
    }
    return answer;
  }

  void _review(
    BuildContext context,
    List<Map> reviews,
    Map<Object?, Map> itemsById,
  ) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => Scaffold(
          appBar: AppBar(title: const Text('Review answers')),
          body: SafeArea(
            child: ListView.separated(
              padding: const EdgeInsets.all(20),
              itemCount: reviews.length,
              separatorBuilder: (_, _) => const SizedBox(height: 12),
              itemBuilder: (context, index) {
                final row = reviews[index];
                final item = itemsById[row['itemId']];
                final submitted = _answerLabel(row['submittedAnswer'], item);
                final correct = _answerLabel(row['correctAnswer'], item);
                final status = switch (row['gradingStatus']) {
                  'correct' => 'Correct',
                  'incorrect' => 'Incorrect',
                  'unanswered' => 'Skipped',
                  'pending_review' => 'Pending review',
                  _ => null,
                };
                return StudyPanel(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${row['prompt'] ?? item?['prompt'] ?? 'Question ${index + 1}'}',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      if (status != null) Text(status),
                      if (submitted != null) Text('Your answer: $submitted'),
                      if (correct != null) Text('Correct answer: $correct'),
                      if (row['explanation'] is String)
                        Text(row['explanation'] as String),
                    ],
                  ),
                );
              },
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final dark = theme.brightness == Brightness.dark;
    final green = Color(dark ? 0xFF34D399 : 0xFF007C5E);
    final amber = Color(dark ? 0xFFFBBF24 : 0xFFAA4D08);
    final red = Color(dark ? 0xFFFB7185 : 0xFFBE123C);
    final ratio = _ratio(result);
    final integrity = result['integrity'] as Map?;
    final counted = integrity?['countedViolations'] ?? appSwitches?.counted;
    final limit =
        (integrity?['policy'] as Map?)?['violationLimit'] ?? appSwitches?.limit;
    final reason = switch (result['completionReason']) {
      'user_submit' => sample ? 'Sample completed' : 'Completed',
      'deadline' => 'Time expired',
      'violation_limit' => 'Auto-submitted',
      _ => sample ? 'Sample completed' : 'Final result',
    };
    final reasonColor = switch (result['completionReason']) {
      'violation_limit' => red,
      'deadline' => amber,
      _ => green,
    };
    final rows = subjects.where((row) => _ratio(row) != null).toList();
    final weak = rows.where((s) => _ratio(s)! < .6).toList()
      ..sort((a, b) => _ratio(a)!.compareTo(_ratio(b)!));
    final reviews = (result['review'] as List? ?? []).whereType<Map>().toList();
    final itemsById = {for (final item in items) item['id']: item};
    final reviseTopics = <String>{};
    for (final row in reviews) {
      final id = row['topicId'] ?? itemsById[row['itemId']]?['topicId'];
      if ((row['gradingStatus'] == 'incorrect' ||
              row['gradingStatus'] == 'unanswered') &&
          id is String &&
          topicNames.containsKey(id)) {
        reviseTopics.add(id);
      }
    }
    final correct = _total('correct') ?? result['objectiveCorrect'] as num?;
    final answered = result['objectiveAnswered'] as num?;
    final incorrect =
        _total('incorrect') ??
        (correct != null && answered != null && answered >= correct
            ? answered - correct
            : null);
    final skipped =
        _total('unanswered') ??
        (items.isNotEmpty && answered != null && items.length >= answered
            ? items.length - answered
            : null);

    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 24, 20, 20),
          children: [
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              runSpacing: 8,
              spacing: 12,
              children: [
                Text('Your result', style: theme.textTheme.headlineMedium),
                Chip(
                  shape: const StadiumBorder(),
                  label: Text(reason, style: TextStyle(color: reasonColor)),
                  side: BorderSide(color: reasonColor),
                  backgroundColor: Colors.transparent,
                ),
              ],
            ),
            const SizedBox(height: 16),
            if (result['completionReason'] == 'violation_limit' &&
                counted is int &&
                limit is int) ...[
              Text(
                'App switches counted: $counted / $limit',
                style: TextStyle(color: colors.onSurfaceVariant),
              ),
              const SizedBox(height: 12),
            ],
            StudyPanel(
              child: Column(
                children: [
                  StudyHero(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const Text('SCORE', style: TextStyle(color: Color(0xFFD1F879), fontWeight: FontWeight.w700, fontSize: 11)),
                    const SizedBox(height: 8),
                    Text('${result['earnedMarks'] ?? '—'} / ${result['availableMarks'] ?? '—'}', style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800)),
                    const SizedBox(height: 6),
                    Text(ratio == null ? 'Marks earned' : '${(ratio * 100).round()}% · Marks earned'),
                    if (result['contentQuality'] == 'provisional') const Text('Provisional', style: TextStyle(fontSize: 12, color: Color(0xFFD3E8DA))),
                  ])),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      SizedBox.square(
                        dimension: 92,
                        child: Stack(
                          alignment: Alignment.center,
                          children: [
                            SizedBox.expand(
                              child: CircularProgressIndicator(
                                value: ratio ?? 0,
                                strokeWidth: 9,
                                strokeCap: StrokeCap.round,
                                color: colors.primary,
                                backgroundColor: colors.outline.withValues(
                                  alpha: .28,
                                ),
                              ),
                            ),
                            Padding(
                              padding: const EdgeInsets.all(12),
                              child: FittedBox(
                                child: Text(
                                  ratio == null
                                      ? '—'
                                      : '${(ratio * 100).round()}%',
                                  style: theme.textTheme.headlineSmall,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 16),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '${result['earnedMarks'] ?? '—'} / ${result['availableMarks'] ?? '—'}',
                              style: theme.textTheme.headlineSmall,
                            ),
                            Text(
                              sample ? 'Marks earned · Sample' : 'Marks earned',
                              style: TextStyle(color: colors.onSurfaceVariant),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  Divider(height: 30, color: colors.outline),
                  Row(
                    children: [
                      for (final (label, count, tint) in [
                        ('Correct', correct, green),
                        ('Incorrect', incorrect, red),
                        ('Skipped', skipped, colors.onSurfaceVariant),
                      ])
                        Expanded(
                          child: Column(
                            children: [
                              Text(
                                '${count ?? '—'}',
                                style: theme.textTheme.headlineSmall?.copyWith(
                                  color: tint,
                                ),
                              ),
                              Text(
                                label,
                                textAlign: TextAlign.center,
                                style: theme.textTheme.bodySmall,
                              ),
                            ],
                          ),
                        ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            StudyPanel(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('By competency', style: theme.textTheme.titleLarge),
                  const SizedBox(height: 12),
                  if (rows.isEmpty)
                    const Text('Competency breakdown unavailable.'),
                  for (final row in rows)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 12),
                      child: Column(
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  '${row['subjectName'] ?? 'Subject'}',
                                ),
                              ),
                              Text(
                                '${(_ratio(row)! * 100).round()}%',
                                style: theme.textTheme.titleSmall?.copyWith(color: _ratio(row)! >= .8 ? green : _ratio(row)! >= .6 ? amber : red, fontWeight: FontWeight.w700),
                              ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          LinearProgressIndicator(
                            value: _ratio(row),
                            color: _ratio(row)! >= .8
                                ? green
                                : _ratio(row)! >= .6
                                ? amber
                                : red,
                            backgroundColor: (_ratio(row)! >= .8 ? green : _ratio(row)! >= .6 ? amber : red).withValues(alpha: .16),
                            borderRadius: BorderRadius.circular(8),
                            minHeight: 6,
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            StudyPanel(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Revise next', style: theme.textTheme.titleLarge),
                  const SizedBox(height: 6),
                  Text(
                    reviseTopics.isNotEmpty
                        ? reviseTopics
                              .take(3)
                              .map((id) => topicNames[id]!)
                              .join(' · ')
                        : weak.isNotEmpty
                        ? weak
                              .take(3)
                              .map((row) => row['subjectName'])
                              .join(' · ')
                        : rows.isEmpty
                        ? 'Open answer review for available explanations.'
                        : 'No assessed competency scored below 60%.',
                    style: TextStyle(color: colors.onSurfaceVariant),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: SafeArea(
        top: false,
        minimum: const EdgeInsets.fromLTRB(20, 8, 20, 16),
        child: LayoutBuilder(
          builder: (context, constraints) {
            final review = reviews.isEmpty
                ? null
                : OutlinedButton(
                    onPressed: () => _review(context, reviews, itemsById),
                    child: const Text(
                      'Review answers',
                      textAlign: TextAlign.center,
                    ),
                  );
            final canPractice =
                reviseTopics.isNotEmpty && onPracticeTopics != null;
            final next = FilledButton(
              onPressed: canPractice
                  ? () => onPracticeTopics!(reviseTopics.toList())
                  : onContinue,
              child: Text(
                canPractice ? 'Practice weak topics' : continueLabel,
                textAlign: TextAlign.center,
              ),
            );
            if (review == null) return next;
            if (constraints.maxWidth < 340 ||
                MediaQuery.textScalerOf(context).scale(14) > 19) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                children: [review, const SizedBox(height: 8), next],
              );
            }
            return Row(
              children: [
                Expanded(child: review),
                const SizedBox(width: 8),
                Expanded(child: next),
              ],
            );
          },
        ),
      ),
    );
  }
}
