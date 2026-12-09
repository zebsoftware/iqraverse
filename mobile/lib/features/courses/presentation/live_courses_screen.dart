import 'package:material_ui/material_ui.dart';
import '../../../core/network/local_backend_session.dart';
import 'topic_learning_screen.dart';

class LiveCoursesScreen extends StatefulWidget {
  const LiveCoursesScreen({super.key, required this.session, required this.subjects, required this.learningEnabled});
  final LocalBackendSession session;
  final List<Map<String, dynamic>> subjects;
  final bool learningEnabled;
  @override
  State<LiveCoursesScreen> createState() => _LiveCoursesScreenState();
}

class _LiveCoursesScreenState extends State<LiveCoursesScreen> {
  bool _mine = false;
  String _query = '';
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final subjects = widget.subjects.where((s) => '${s['name']}'.toLowerCase().contains(_query.toLowerCase())).toList();
    return ListView(padding: const EdgeInsets.all(20), children: [
      Text('Courses', style: theme.textTheme.headlineMedium),
      const SizedBox(height: 8),
      const Text('Browse published syllabus materials.'),
      const SizedBox(height: 20),
      Container(padding: const EdgeInsets.all(6), decoration: BoxDecoration(color: theme.colorScheme.secondaryContainer, borderRadius: BorderRadius.circular(12)), child: Row(children: [
        Expanded(child: ChoiceChip(label: const Text('Browse'), selected: !_mine, onSelected: (_) => setState(() => _mine = false))),
        const SizedBox(width: 12),
        Expanded(child: ChoiceChip(label: const Text('My Courses'), selected: _mine, onSelected: (_) => setState(() => _mine = true))),
      ])),
      const SizedBox(height: 16),
      if (_mine) ...[
        Card(child: Padding(padding: const EdgeInsets.all(24), child: Column(children: [
          Icon(Icons.bookmark_border, size: 48, color: theme.colorScheme.primary),
          const SizedBox(height: 16),
          Text('Your enrolled courses', style: theme.textTheme.titleLarge),
          const SizedBox(height: 8),
          const Text('Instructor course enrollment is not available yet. You can study the existing syllabus in Browse.', textAlign: TextAlign.center),
          const SizedBox(height: 16),
          FilledButton(onPressed: () => setState(() => _mine = false), child: const Text('Browse learning materials')),
        ]))),
      ] else ...[
        TextField(onChanged: (v) => setState(() => _query = v.trim()), decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Search subjects')),
        const SizedBox(height: 20),

        if (!widget.learningEnabled) const Text('Learning is temporarily unavailable.'),
        if (subjects.isEmpty) const Text('No matching subjects.'),
        for (final subject in subjects) Card(child: ListTile(
          leading: Icon(Icons.auto_stories_outlined, color: theme.colorScheme.primary),
          title: Text('${subject['name']}'),
          subtitle: Text('${(subject['topics'] as List? ?? []).length} syllabus topics · Open study materials'),
          trailing: const Icon(Icons.chevron_right),
          onTap: !widget.learningEnabled ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => Scaffold(
            appBar: AppBar(title: Text('${subject['name']}')),
            body: SafeArea(child: ListView(padding: const EdgeInsets.all(20), children: [
              for (final topic in (subject['topics'] as List? ?? []).whereType<Map>())
                Card(child: ListTile(title: Text('${topic['name']}'), subtitle: Text('${topic['chapterName'] ?? ''}'), trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => TopicLearningScreen(session: widget.session, topicId: topic['id'] as String, title: '${topic['name']}'))))),
            ])),
          ))),
        )),
        const SizedBox(height: 20),
        Container(padding: const EdgeInsets.all(16), decoration: BoxDecoration(color: theme.colorScheme.secondaryContainer, borderRadius: BorderRadius.circular(12)), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Instructor courses', style: theme.textTheme.titleMedium),
          const SizedBox(height: 6),
          const Text('Published instructor courses will appear when the course service is enabled.'),
        ])),
      ],
    ]);
  }
}
