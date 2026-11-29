import 'package:material_ui/material_ui.dart';

import '../../../core/widgets/learning_state.dart';
import '../../exams/domain/exam.dart';
import '../../exams/domain/exam_content.dart';
import 'lesson_screen.dart';

/// Independent curriculum, separate from enrolled courses.
class StudyScreen extends StatefulWidget {
  const StudyScreen({super.key, required this.exam});
  final Exam exam;

  @override
  State<StudyScreen> createState() => _StudyScreenState();
}

class _StudyScreenState extends State<StudyScreen> {
  String _query = '';


  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final subjects = examSubjects(widget.exam);
    final filtered = subjects.where((s) => s.toLowerCase().contains(_query.toLowerCase())).toList();
    return ListView(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
      children: [
        Text('Learn the concepts', style: theme.textTheme.headlineMedium),
        const SizedBox(height: 6),
        Text('${widget.exam.label} · ${subjects.length} subjects'),
        const SizedBox(height: 20),
        TextField(
          onChanged: (value) => setState(() => _query = value.trim()),
          decoration: const InputDecoration(
            hintText: 'Find a subject',
            prefixIcon: Icon(Icons.search),
          ),
        ),
        const SizedBox(height: 24),
        Text('Your subjects', style: theme.textTheme.titleLarge),
        const SizedBox(height: 12),
        if (filtered.isEmpty)
          const LearningState(icon: Icons.search, title: 'No matching subjects', message: 'Try a different search.'),
        for (final subject in filtered)
          Card(child: ListTile(
            contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            leading: Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: theme.colorScheme.secondary.withValues(alpha: .12),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(Icons.menu_book_outlined, color: theme.colorScheme.secondary),
            ),
            title: Text(subject, style: theme.textTheme.titleMedium),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
              builder: (_) => StudyGuideScreen(subject: subject),
            )),
          )),
      ],
    );
  }
}

