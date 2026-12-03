import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/theme_provider.dart';
import 'package:material_ui/material_ui.dart';

class LessonScreen extends ConsumerStatefulWidget {
  const LessonScreen({super.key, required this.title, required this.sections});
  final String title;
  final List<String> sections;

  @override
  ConsumerState<LessonScreen> createState() => _LessonScreenState();
}

class _LessonScreenState extends ConsumerState<LessonScreen> {
  int _index = 0;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final readingStyle = theme.textTheme.bodyLarge?.apply(
      fontSizeFactor: ref.watch(readingSizeProvider).multiplier,
    );
    final finished = _index + 1 == widget.sections.length;
    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: SafeArea(child: ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Text('Section ${_index + 1} of ${widget.sections.length}', style: theme.textTheme.labelLarge),
          const SizedBox(height: 12),
          LinearProgressIndicator(value: (_index + 1) / widget.sections.length),
          const SizedBox(height: 24),
          Card(child: Padding(
            padding: const EdgeInsets.all(24),
            child: Text(widget.sections[_index], style: readingStyle),
          )),
          const SizedBox(height: 16),
          Row(children: [
            Expanded(child: OutlinedButton(
              onPressed: _index == 0 ? null : () => setState(() => _index--),
              child: const Text('Previous'),
            )),
            const SizedBox(width: 12),
            Expanded(child: FilledButton(
              onPressed: finished ? () => Navigator.pop(context) : () => setState(() => _index++),
              child: Text(finished ? 'Finish' : 'Next'),
            )),
          ]),
        ],
      )),
    );
  }
}

class StudyGuideScreen extends StatelessWidget {
  const StudyGuideScreen({super.key, required this.subject});
  final String subject;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final guides = <(String, List<String>)>[
      ('Study plan', [
        'Start by listing the concepts you already understand and the ones you need to revise in $subject.',
        'Set a focused study period. Read one concept, close your notes, and explain it in your own words.',
        'Complete a practice session. Review incorrect answers and plan another revision session.',
      ]),
      ('Revision checklist', [
        'Identify key terms and write short definitions from your approved study material.',
        'Work through examples without looking at the solution first.',
        'Review errors and revisit difficult topics after a break.',
      ]),
    ];
    return Scaffold(
      appBar: AppBar(title: Text(subject)),
      body: SafeArea(child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text('Study resources', style: theme.textTheme.headlineSmall),
          const SizedBox(height: 8),
          const Text('Independent learning guides'),
          const SizedBox(height: 20),
          for (final guide in guides)
            Card(child: ListTile(
              contentPadding: const EdgeInsets.all(18),
              leading: Icon(Icons.article_outlined, color: theme.colorScheme.primary),
              title: Text(guide.$1),
              subtitle: Text('${guide.$2.length} sections · Reading guide'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
                builder: (_) => LessonScreen(title: guide.$1, sections: guide.$2),
              )),
            )),
          const SizedBox(height: 16),
          const Text('Subject lessons will appear as they are published.'),
        ],
      )),
    );
  }
}
