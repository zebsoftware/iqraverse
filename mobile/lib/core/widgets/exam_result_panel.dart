import 'package:material_ui/material_ui.dart';

/// Presentation only: marks and counts are supplied by the grading service.
class ExamResultPanel extends StatelessWidget {
  const ExamResultPanel({super.key, required this.result, required this.subjects,
    required this.onContinue, this.continueLabel = 'Return to Test', this.sample = false});
  final Map<String, dynamic> result;
  final List<Map<String, dynamic>> subjects;
  final VoidCallback onContinue;
  final String continueLabel;
  final bool sample;

  num? _total(String key) {
    if (result[key] is num) return result[key] as num;
    final rows = subjects.where((s) => s['availableMarks'] is num && (s['availableMarks'] as num) > 0).toList();
    if (rows.isEmpty || rows.any((s) => s[key] is! num)) return null;
    return rows.fold<num>(0, (sum, s) => sum + (s[key] as num));
  }

  double? _ratio(Map<String, dynamic> row) {
    final available = row['availableMarks'];
    final earned = row['earnedMarks'];
    if (available is! num || earned is! num || available <= 0) return null;
    return (earned / available).clamp(0.0, 1.0).toDouble();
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
    final reason = switch (result['completionReason']) {
      'user_submit' => 'Submitted',
      'deadline' => 'Time expired',
      'violation_limit' => 'Violation limit reached',
      _ => sample ? 'Sample completed' : 'Final result',
    };
    final weak = subjects.where((s) => (_ratio(s) ?? 1) < .6).toList()
      ..sort((a,b) => _ratio(a)!.compareTo(_ratio(b)!));
    Widget panel(Widget child) => Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(color: colors.surface, borderRadius: BorderRadius.circular(20),
        border: Border.all(color: colors.outline)),
      child: child,
    );
    final reviews = (result['review'] as List? ?? []).whereType<Map>().toList();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Expanded(child: Text('Results', style: theme.textTheme.headlineMedium)),
        Flexible(child: Chip(label: Text(reason))),
      ]),
      const SizedBox(height: 16),
      if (result['contentQuality'] == 'provisional') panel(const Text('Provisional score · some source answers have not been independently verified.')),
      panel(Column(children: [
        Row(children: [
          SizedBox(width: 94, height: 94, child: Stack(alignment: Alignment.center, children: [
            SizedBox.expand(child: CircularProgressIndicator(value: ratio ?? 0, strokeWidth: 9, color: colors.primary, backgroundColor: colors.outline.withValues(alpha: .25))),
            Text(ratio == null ? '—' : '${(ratio * 100).round()}%', style: theme.textTheme.headlineSmall),
          ])),
          const SizedBox(width: 16),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${result['earnedMarks'] ?? '—'} / ${result['availableMarks'] ?? '—'}', style: theme.textTheme.headlineSmall),
            Text(sample ? 'Offline sample · not server graded' : 'Marks earned · server graded'),
          ])),
        ]),
        const Divider(height: 32),
        Row(children: [
          for (final metric in [('Correct','correct',green),('Incorrect','incorrect',red),('Skipped','unanswered',colors.onSurfaceVariant)])
            Expanded(child: Column(children: [
              Text('${_total(metric.$2) ?? '—'}', style: theme.textTheme.headlineSmall?.copyWith(color: metric.$3)),
              Text(metric.$1, style: theme.textTheme.bodySmall),
            ])),
        ]),
      ])),
      panel(Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text('By competency', style: theme.textTheme.titleLarge),
        const SizedBox(height: 16),
        if (subjects.isEmpty) const Text('Subject breakdown unavailable.'),
        for (final subject in subjects) Padding(padding: const EdgeInsets.only(bottom: 18), child: Builder(builder: (context) {
          final value = _ratio(subject);
          final color = value == null ? colors.outline : value >= .8 ? green : value >= .6 ? amber : red;
          return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              Expanded(child: Text('${subject['subjectName'] ?? 'Subject'}')),
              Text(value == null ? 'Not assessed' : '${(value*100).round()}%', style: theme.textTheme.titleSmall),
            ]),
            const SizedBox(height: 8),
            LinearProgressIndicator(value: value ?? 0, color: color, backgroundColor: colors.outline.withValues(alpha: .20), borderRadius: BorderRadius.circular(8), minHeight: 6),
          ]);
        })),
      ])),
      panel(Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Revise next', style: theme.textTheme.titleLarge),
        const SizedBox(height: 8),
        Text(weak.isEmpty ? 'No assessed competency below 60% in this attempt.' : weak.map((s) => s['subjectName']).join(' · ')),
        const SizedBox(height: 4),
        const Text('Based on this attempt, not long-term mastery.'),
      ])),
      if (reviews.isNotEmpty) OutlinedButton(onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(
        builder: (_) => Scaffold(appBar: AppBar(title: const Text('Review answers')), body: SafeArea(child: ListView(
          padding: const EdgeInsets.all(20), children: [
            for (final row in reviews) Card(child: ListTile(
              title: Text('${row['prompt'] ?? row['gradingStatus'] ?? 'Question'}'),
              subtitle: Text([if (row['gradingStatus'] != null) '${row['gradingStatus']}', if (row['explanation'] != null) '${row['explanation']}'].join('\n')),
            )),
          ],
        ))),
      )), child: const Text('Review answers')),
      const SizedBox(height: 8),
      FilledButton(onPressed: onContinue, child: Text(continueLabel)),
    ]);
  }
}
